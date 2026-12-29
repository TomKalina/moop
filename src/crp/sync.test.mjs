// Run: node --test src/crp/sync.test.mjs
// A whole sync against the pretend band (crp/sim.ts), folded into the data as the app does it.
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Band } from './band.ts';
import { cmd, decodeAll } from './extra.ts';
import { frame, fromHex, toDeviceSeconds, toHex } from './protocol.ts';
import { SimBand } from './sim.ts';
import { syncBand } from './sync.ts';
import { dayKey, emptyData, fold, sleepDay } from '../data/model.ts';

const NOW = new Date('2026-12-10T14:20:00+01:00');

async function connect(opts = {}) {
  const band = new Band();
  band.gapMs = 0;
  band.now = () => NOW;
  const sim = new SimBand(band.handlers, { now: () => NOW, delayMs: 0, ...opts });
  band.transport = sim;
  let data = emptyData();
  band.subscribe((events) => { data = fold(data, events, NOW.getTime()); });
  const ctx = { data: () => data, put: (fn) => { data = fn(data); }, progress: () => {}, stopped: () => false, now: () => NOW, optionalMs: 150 };
  return { band, sim, ctx, get data() { return data; } };
}

test('a full sync reads a week: days, sleep, workouts, settings', async () => {
  const c = await connect();
  await syncBand(c.band, c.ctx, 'full');
  const d = c.data;
  assert.equal(d.band.firmware, 'MOY-I7W3-1.3.1');
  assert.equal(d.band.battery, 71);
  assert.equal(Object.keys(d.days).filter((k) => d.days[k].syncedAt).length, 7);
  const today = d.days[dayKey(NOW.getTime())];
  assert.ok(today.hr.filter(Boolean).length > 150, 'heart rate every 5 minutes until now');
  assert.equal(today.hr.slice(173).filter(Boolean).length, 0, 'nothing after 14:20');
  assert.ok(today.hrv.some(Boolean) && today.spo2.some(Boolean) && today.stress.some(Boolean) && today.strength.some(Boolean));
  assert.ok(today.temp.some((v) => v > 33 && v < 36), 'skin temperature, which Da Halo hides for the Vital');
  assert.ok(today.steps.some(Boolean) && today.kcal.some(Boolean) && today.totals.steps > 0);
  assert.equal(today.restingHr >= 52, true);
  const nights = d.sleep.filter((s) => !s.nap);
  assert.equal(nights.length, 7);
  assert.equal(sleepDay(nights.at(-1)), dayKey(NOW.getTime()));
  assert.ok(nights.at(-1).bandScore >= 78);
  assert.equal(d.sleep.filter((s) => s.nap).length, 1);
  assert.equal(d.workouts.length, 2);
  assert.equal(d.workouts.find((w) => !w.detected).hr.length, 270);
  assert.equal(d.workouts.find((w) => w.detected).hr.length, 20);
  assert.deepEqual(d.band.timing, { hr: 6, hrv: 6, spo2: 12, stress: 12 });
  assert.equal(d.band.alarms.length, 1);
  assert.deepEqual({ ...d.band.alarms[0] }, { id: 0, on: true, mode: 2, hour: 6, minute: 30, days: 62 });
  assert.equal(d.spots.length, 5);
  assert.ok(d.band.lastSync > 0);
  assert.equal(d.live.steps > 0, true);
});

test('only the clock is written until the owner saves a profile; then user info and goals too', async () => {
  const c = await connect();
  await syncBand(c.band, c.ctx, 'full');
  const writes = (sim) => sim.sent.filter((f) => f[4] === 1 || f[4] === 3 && [0, 1, 14].includes(f[5]) || f[4] === 7 && f[5] === 11).map((f) => `${f[4]}/${f[5]}`);
  assert.deepEqual(writes(c.sim), ['1/1']);
  const m = await connect();
  m.ctx.put((d) => ({ ...d, managed: true }));
  await syncBand(m.band, m.ctx, 'full');
  assert.deepEqual(writes(m.sim), ['1/1', '1/0', '1/2']);
  // a man of 35, 175 cm, 75 kg, stride 75 cm: Da Halo's byte for a man is 0
  assert.equal(toHex(m.sim.sent.find((f) => f[4] === 1 && f[5] === 0)), 'fdda100b0100af4b23004b');
});

test('a second sync skips the past days; a silent command is not asked again', async () => {
  const c = await connect({ silent: ['2/47', '7/14'] });
  await syncBand(c.band, c.ctx, 'full');
  assert.ok('2/47' in c.data.band.silent && '7/14' in c.data.band.silent);
  const first = c.sim.sent.length;
  // the next day at noon: yesterday (read before its end) is read again, the older days are done
  const later = new Date('2026-12-11T12:00:00+01:00');
  c.ctx.now = () => later;
  c.sim.now = () => later;
  await syncBand(c.band, c.ctx, 'full');
  const second = c.sim.sent.slice(first);
  const hrDays = second.filter((f) => f[4] === 2 && f[5] === 15 && f[7] === 0).map((f) => f[6]);
  assert.deepEqual(hrDays, [0, 1]);
  assert.equal(second.some((f) => f[4] === 2 && f[5] === 47), false);
  assert.ok(second.length < first / 2);
});

test('a recognised activity whose kind the band changed is changed here too, one the owner named is not', async () => {
  const c = await connect();
  await syncBand(c.band, c.ctx, 'full');
  const i = c.data.workouts.findIndex((w) => w.detected);
  const kept = c.data.workouts[i];
  assert.equal(kept.type, 252, 'the band says walking');
  const again = async (type) => {
    c.ctx.put((d) => ({ ...d, workouts: d.workouts.map((w) => (w.start === kept.start ? { ...w, type } : w)) }));
    await syncBand(c.band, c.ctx, 'full');
    return c.data.workouts.filter((w) => w.start === kept.start);
  };
  assert.deepEqual(await again(251), [kept]);
  assert.deepEqual(await again(8), [{ ...kept, type: 8 }]);
});

test('a link that dies in the middle of a read: nothing is taken for unknown, the read is not counted as done', async () => {
  for (const from of [5, 20, 40, 60]) {
    const c = await connect();
    const write = c.band.transport.write.bind(c.band.transport);
    let n = 0;
    c.band.transport.write = async (f) => { if (n++ < from) await write(f); };
    c.ctx.optionalMs = 40;
    const ask = c.band.ask.bind(c.band);
    c.band.ask = (f, o = {}) => ask(f, { ...o, timeoutMs: 40 });
    await syncBand(c.band, c.ctx, 'full');
    assert.deepEqual(c.data.band.silent, {});
    assert.equal(c.data.band.lastSync, undefined);
    assert.ok(n < from + 12, `${n - from} questions into the void`);
  }
});

test('one lost question is asked again and hides nothing', async () => {
  const c = await connect();
  const write = c.band.transport.write.bind(c.band.transport);
  let lost = 0;
  c.band.transport.write = async (f) => { if (f[4] === 2 && f[5] === 56 && !lost) lost++; else await write(f); };
  await syncBand(c.band, c.ctx, 'full');
  assert.equal(lost, 1);
  assert.equal('2/56' in c.data.band.silent, false);
  assert.ok(c.data.band.lastSync);
});

test('a band without sleep sessions is asked for the nightly records', async () => {
  const c = await connect({ silent: ['7/0', '7/4', '7/10', '7/7'] });
  await syncBand(c.band, c.ctx, 'full');
  assert.ok(c.sim.sent.some((f) => f[4] === 2 && f[5] === 14));
});

test('settings frames', () => {
  assert.equal(toHex(cmd.setAlarm({ id: 1, on: true, mode: 2, hour: 7, minute: 5, days: 0b0111110 })), 'fdda100f09010001010207050000be');
  assert.equal(toHex(cmd.setAlarm({ id: 2, on: true, mode: 0, hour: 7, minute: 5, days: 0, date: { year: 2026, month: 12, day: 24 } })), 'fdda100f0901000201000705bc1880');
  assert.equal(toHex(cmd.measure('hr', true)), 'fdda1007010901');
  assert.equal(toHex(cmd.training(0xff)), 'fdda100c010cffff00000000');
  assert.equal(toHex(cmd.find(true)), 'fdda1007090201');
  assert.deepEqual(decodeAll(frame(3, 6, [71, 0x6e, 0x0f])), [{ type: 'battery', percent: 71, mv: 3950 }]);
  // the Vital's own reply (survey of 10. 12. 2026): kcal × 10 000, distance in centimetres
  assert.deepEqual(decodeAll(fromHex('fdda1017020d00940d0000e0fd1c0000000000bc8d0300')), [{ type: 'dayTotals', day: 0, steps: 3476, kcal: 190, seconds: 0, distance: 2329 }]);
});

test('the clock is set once a day, not at every connect; an open night is closed only in the morning', async () => {
  const c = await connect({ asleep: true });
  // the app in front: a morning read may close the night (a background read never does, tested below)
  c.ctx.endSleep = true;
  await syncBand(c.band, c.ctx, 'full');
  const sent = () => c.sim.sent.map((f) => `${f[4]}/${f[5]}`);
  assert.equal(sent().filter((x) => x === '1/1').length, 1);
  assert.equal(sent().filter((x) => x === '7/11').length, 0, '14:20 is not the morning');
  // two hours later: no clock; the next morning at 7: the clock again and the night closed
  const later = new Date(NOW.getTime() + 2 * 3_600_000);
  c.ctx.now = () => later; c.sim.now = () => later;
  await syncBand(c.band, c.ctx, 'light');
  assert.equal(sent().filter((x) => x === '1/1').length, 1);
  // the clock was set more than a day before the next morning
  c.ctx.put((d) => ({ ...d, band: { ...d.band, clockSetAt: NOW.getTime() - 12 * 3_600_000 } }));
  const morning = new Date('2026-12-11T07:00:00+01:00');
  c.ctx.now = () => morning; c.sim.now = () => morning;
  await syncBand(c.band, c.ctx, 'full');
  assert.equal(sent().filter((x) => x === '1/1').length, 2);
  assert.equal(sent().filter((x) => x === '7/11').length, 1);
});

test('no HRV for today yet (the band files it after the day) neither stops the past days nor silences HRV', async () => {
  const c = await connect({ silentToday: ['2/16'] });
  // a band once wrongly marked HRV as unknown (0.5.24 and before)
  c.ctx.put((d) => ({ ...d, band: { ...d.band, timing: { ...d.band.timing, hrv: 6 }, silent: { '2/16': NOW.getTime() - 3_600_000 } } }));
  await syncBand(c.band, c.ctx, 'full');
  assert.equal('2/16' in c.data.band.silent, false);
  const yesterday = dayKey(NOW.getTime() - 86_400_000);
  assert.ok(c.data.days[yesterday].hrv.some(Boolean), 'yesterday has its HRV');
  assert.equal(c.data.days[dayKey(NOW.getTime())].hrv.some(Boolean), false, 'today has none yet');
  // the next sync asks HRV again, today included
  const before = c.sim.sent.length;
  await syncBand(c.band, c.ctx, 'full');
  assert.ok(c.sim.sent.slice(before).some((f) => f[4] === 2 && f[5] === 16 && f[6] === 0));
});

test('a morning read closes a sleep the band holds open only in front, never in a background read', async () => {
  const MORNING = new Date('2026-12-10T07:30:00+01:00');
  const run = async (endSleep) => {
    const band = new Band();
    band.gapMs = 0;
    band.now = () => MORNING;
    const sim = new SimBand(band.handlers, { now: () => MORNING, delayMs: 0, asleep: true });
    band.transport = sim;
    let data = emptyData();
    band.subscribe((events) => { data = fold(data, events, MORNING.getTime()); });
    await syncBand(band, { data: () => data, put: (fn) => { data = fn(data); }, progress: () => {}, stopped: () => false, now: () => MORNING, optionalMs: 150, endSleep }, 'full');
    return sim.sent.some((f) => f[4] === 7 && f[5] === 11);
  };
  assert.equal(await run(true), true, 'the app in front closes it, as the vendor app does');
  assert.equal(await run(false), false, 'a background read leaves the night alone');
  assert.equal(await run(undefined), false);
});

test('while an update goes through the official firmware only its version is read, and nothing counts as a read', async () => {
  const c = await connect();
  await syncBand(c.band, c.ctx, 'version');
  assert.equal(c.data.band.firmware, 'MOY-I7W3-1.3.1');
  assert.equal(c.data.band.battery, 71);
  assert.equal(c.data.band.lastSync, emptyData().band.lastSync);
  assert.deepEqual(c.data.days, {});
  assert.deepEqual(c.data.sleep, []);
  assert.deepEqual(c.sim.sent.map((f) => `${f[4]}/${f[5]}`), ['1/1', '3/3', '3/6']);
});

test('the battery readings of a week are kept: each new percent, else one in half an hour', () => {
  const t0 = NOW.getTime();
  const read = (d, min, percent) => fold(d, [{ type: 'battery', percent, mv: 3900 }], t0 + min * 60_000);
  let d = emptyData();
  for (const [min, percent] of [[0, 60], [10, 60], [20, 59], [45, 59], [50, 59], [60, 59], [90, 58]]) d = read(d, min, percent);
  assert.deepEqual(d.band.batteryLog.map((r) => [(r.at - t0) / 60_000, r.percent]), [[0, 60], [20, 59], [50, 59], [90, 58]]);
  assert.deepEqual(read(d, 7 * 1440 + 30, 90).band.batteryLog.map((r) => r.percent), [59, 58, 90], 'older than a week goes');
  assert.deepEqual(read(d, 55, 70).band.batteryLog.map((r) => r.percent), [60, 59, 59, 70], 'a clock put back');
});

test('readings of an earlier day that the official firmware gave as today\'s are gone after a read', async () => {
  const c = await connect();
  await syncBand(c.band, c.ctx, 'full');
  const key = dayKey(NOW.getTime());
  const today = c.data.days[key];
  // as if the band had measured the same two days ago
  c.ctx.put((d) => { const old = dayKey(NOW.getTime() - 2 * 86_400_000); return { ...d, days: { ...d.days, [old]: { ...d.days[old], hr: today.hr } } }; });
  await syncBand(c.band, c.ctx, 'light');
  assert.equal(c.data.days[key].hr.filter(Boolean).length, 0);
});

test('another version of MOOP firmware: the stored nights are read again once', async () => {
  const c = await connect();
  c.sim.firmware = 'MOOP-I7W3-0.7.11';
  await syncBand(c.band, c.ctx, 'full');
  const nights = c.data.sleep;
  const old = () => c.ctx.put((d) => ({ ...d, sleep: d.sleep.map((s) => (s.nap ? s : { ...s, stages: 'a'.repeat(s.stages.length) })) }));
  old();
  await syncBand(c.band, c.ctx, 'light');
  assert.ok(/^a+$/.test(c.data.sleep.find((s) => !s.nap).stages), 'the same version: an older night is done');
  c.sim.firmware = 'MOOP-I7W3-0.7.12';
  await syncBand(c.band, c.ctx, 'light');
  assert.deepEqual(c.data.sleep, nights);
  assert.equal(c.data.band.sleepFirmware, 'MOOP-I7W3-0.7.12');
  old();
  await syncBand(c.band, c.ctx, 'light');
  assert.ok(/^a+$/.test(c.data.sleep.find((s) => !s.nap).stages), 'only once');
});

test('the recorded minutes of MOOP firmware: read on from the last one, the last two days kept, out of the log', async () => {
  const c = await connect();
  const last = Math.floor(toDeviceSeconds(NOW) / 60) - 1;
  const asked = [];
  const write = c.sim.write.bind(c.sim);
  c.sim.write = async (f) => {
    if (f[4] !== 0x20 || f[5] !== 1) return write(f);
    const after = f[6] + f[7] * 256 + f[8] * 65536 + f[9] * 2 ** 24;
    asked.push(after);
    const n = Math.min(24, Math.max(0, last - after));
    const items = Array.from({ length: n }, (_, i) => { const m = after + 1 + i; return [m & 255, (m >> 8) & 255, (m >> 16) & 255, m >>> 24, m % 60 === 0 ? 12 : 0, 60, m % 2 ? 2 : 34, 0, 1, 0, 0]; });
    setTimeout(() => c.band.handlers.reply(frame(0x20, 1, [n, ...items.flat()])), 0);
  };
  const lines = [];
  c.band.log = (l) => lines.push(l.text);
  await syncBand(c.band, c.ctx, 'full');
  assert.deepEqual(asked, [], 'the official firmware is not asked');
  c.sim.firmware = 'MOOP-I7W3-0.7.9';
  await syncBand(c.band, c.ctx, 'full');
  assert.equal(asked.length, 91);
  const { from, marks } = c.data.moves;
  assert.equal(marks.length, 36 * 60 - 1);
  assert.equal(new Date(from + (marks.length - 1) * 60_000).getHours(), 14);
  assert.match(marks, /^[.3+]+$/);
  assert.equal(marks.split('+').length - 1, 36);
  assert.ok(!lines.some((l) => l.startsWith('32/1 ')));
  asked.length = 0;
  await syncBand(c.band, c.ctx, 'full');
  assert.deepEqual(asked, [last], 'nothing new');
  asked.length = 0;
  c.ctx.put((d) => ({ ...d, moves: { from, marks: marks.slice(0, -30) } }));
  await syncBand(c.band, c.ctx, 'light');
  assert.deepEqual(asked, [last - 30, last - 6, last], 'a light read goes on to now');
  assert.equal(c.data.moves.marks.length, marks.length);
  c.ctx.put((d) => ({ ...d, moves: { from: NOW.getTime() + 3_600_000, marks: '.' } }));
  await syncBand(c.band, c.ctx, 'full');
  assert.deepEqual(c.data.moves, { from, marks }, 'minutes past now are read anew');
});

test('the recordings of MOOP firmware: read in parts, oldest first, only the new ones, out of the log', async () => {
  const c = await connect();
  const now = toDeviceSeconds(NOW);
  // three the band holds: 500, 224 (one whole part) and 10 bytes
  let held = [[now - 3000, 500], [now - 2400, 224], [now - 600, 10]].map(([end, n], k) => ({ end, bytes: Array.from({ length: n }, (_, i) => (i * 7 + k) & 255) }));
  const asked = [];
  const write = c.sim.write.bind(c.sim);
  c.sim.write = async (f) => {
    if (f[4] !== 0x20 || f[5] !== 4) return write(f);
    const after = f[6] + f[7] * 256 + f[8] * 65536 + f[9] * 2 ** 24;
    const from = f[10] + f[11] * 256;
    asked.push([after, from]);
    const r = held.find((x) => x.end > after);
    const at = r?.end ?? 0;
    const total = r?.bytes.length ?? 0;
    setTimeout(() => c.band.handlers.reply(frame(0x20, 4, [at & 255, (at >> 8) & 255, (at >> 16) & 255, at >>> 24, total & 255, total >> 8, from & 255, from >> 8, ...(r?.bytes.slice(from, from + 224) ?? [])])), 0);
  };
  const lines = [];
  c.band.log = (l) => lines.push(l.text);
  await syncBand(c.band, c.ctx, 'light');
  assert.deepEqual(asked, [], 'the official firmware is not asked');
  c.sim.firmware = 'MOOP-I7W3-0.7.14';
  await syncBand(c.band, c.ctx, 'light');
  assert.deepEqual(asked, [[0, 0], [0, 224], [0, 448], [now - 3000, 0], [now - 2400, 0], [now - 600, 0]]);
  const bytesOf = (r) => [...Buffer.from(r.data, 'base64')];
  assert.deepEqual(c.data.recordings.map((r) => [toDeviceSeconds(new Date(r.at)), bytesOf(r)]), held.map((r) => [r.end, r.bytes]));
  assert.ok(!lines.some((l) => l.startsWith('32/4 ')));
  // a new one, and only that
  held = [...held.slice(1), { end: now - 60, bytes: [1, 2, 3] }];
  asked.length = 0;
  await syncBand(c.band, c.ctx, 'light');
  assert.deepEqual(asked, [[now - 600, 0], [now - 60, 0]]);
  assert.equal(c.data.recordings.length, 4);
  // one after now (the band's clock was wrong): all are read again and it goes
  c.ctx.put((d) => ({ ...d, recordings: [{ at: NOW.getTime() + 3_600_000, data: 'AA==' }] }));
  await syncBand(c.band, c.ctx, 'light');
  assert.deepEqual(c.data.recordings.map((r) => toDeviceSeconds(new Date(r.at))), held.map((r) => r.end));
});

test('the starts of MOOP firmware: each kept once with its notes, and a new version is asked what the old one did not know', async () => {
  const c = await connect();
  let up = 3600;
  let notes = false;
  const write = c.sim.write.bind(c.sim);
  c.sim.write = async (f) => {
    if (f[4] !== 4 || ![0x13, 0x15].includes(f[5])) return write(f);
    if (f[5] === 0x13) return void setTimeout(() => c.band.handlers.reply(frame(4, 0x13, [2, 1, 0x34, 0x12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, up & 255, up >> 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), 0);
    if (notes) setTimeout(() => c.band.handlers.reply(frame(4, 0x15, [f[6], ...Array(16).fill(f[6] + 1)])), 0);
  };
  c.sim.firmware = 'MOOP-I7W3-0.7.13';
  await syncBand(c.band, c.ctx, 'light');
  assert.ok('4/21' in c.data.band.silent);
  up += 20;
  await syncBand(c.band, c.ctx, 'light');
  const first = { at: NOW.getTime() - 3_620_000, firmware: 'MOOP-I7W3-0.7.13', reason: 2, pc: 0x1234 };
  assert.deepEqual(c.data.band.restarts, [first]);
  c.sim.firmware = 'MOOP-I7W3-0.7.14';
  notes = true;
  up = 60;
  await syncBand(c.band, c.ctx, 'light');
  assert.ok(!('4/21' in c.data.band.silent));
  assert.deepEqual(c.data.band.restarts, [first, { at: NOW.getTime() - 60_000, firmware: 'MOOP-I7W3-0.7.14', reason: 2, pc: 0x1234, notes: ['01'.repeat(16), '02'.repeat(16)] }]);
});
