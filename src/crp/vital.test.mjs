// Run: node --test src/crp/vital.test.mjs
// The WOWME Vital (Alza), read in Prague: the frames are from the owner's log of 8. 12. 2026, so the dates are read in Europe/Prague.
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CRP, CrpSync, decodeFrame, decodeSteps, frame, fromDeviceSeconds, fromHex, querySleepDetails, sessionSleep, toHex } from './protocol.ts';

// ── The WOWME Vital itself (firmware MOY-I7W3-1.3.1), log of 8. 12. 2026 08:41 in Prague: the clock below is that morning in UTC ──

const vitalNow = new Date('2026-12-08T07:41:54Z');
const vitalHr =
  'fdda1098020f00003c372e3331353b39393a3a3a3b3c3d3e3e40413e373635393d00003b003d3b3a323131343837383d3f3c363635363733313337363536373940403833333132313131303439454153534c3e3b3e414c4a4e55686b7262625e6d65595244414045423f3f46415c716000000000000000000000000000000000000000000000000000000000000000000000000000000000';

test('the Vital: firmware, SpO2 sensor, steps push', () => {
  assert.deepEqual(decodeFrame(fromHex('fdda101403034d4f592d493757332d312e332e31')), [{ type: 'firmware', version: 'MOY-I7W3-1.3.1' }]);
  assert.deepEqual(decodeFrame(fromHex('fdda1007022501')), [{ type: 'spo2Support', supported: true }]);
  assert.deepEqual(decodeSteps(fromHex('131700750f00e60000')), [{ type: 'activity', steps: 5907, distanceM: 3957, kcal: 230 }]);
});

test('the Vital: a heart-rate part of the night, every 5 minutes from midnight (here 23:00 UTC)', () => {
  const samples = decodeFrame(fromHex(vitalHr), vitalNow).filter((e) => e.type === 'sample');
  assert.equal(samples[0].at, Date.parse('2026-12-07T23:00:00Z'));
  assert.deepEqual(samples.slice(0, 3).map((x) => x.value), [60, 55, 46]);
  assert.ok(samples.some((x) => x.value === 114 && x.at === Date.parse('2026-12-08T06:00:00Z')));
  assert.equal(samples.length, 101);
});

test('steps per 30 minutes and the time of the band', () => {
  const p = [0, ...[0, 0, 0x2c, 0x01, 0x10, 0x00], ...new Array(90).fill(0)];
  const s = decodeFrame(frame(2, CRP.STEPS, p), vitalNow).filter((e) => e.type === 'sample');
  assert.deepEqual(s.map((x) => [x.at, x.value]), [[Date.parse('2026-12-07T23:30:00Z'), 300], [Date.parse('2026-12-08T00:00:00Z'), 16]]);
  // the band counts seconds of its wall clock as if GMT+8: 08:41:54 on its clock is 08:41:54 here
  assert.equal(fromDeviceSeconds(Date.UTC(2026, 11, 8, 8, 41, 54) / 1000 - 8 * 3600), Date.parse('2026-12-08T07:41:54Z'));
});

test('sleep sessions of group 7: the list, one session, its stages dated from the start', () => {
  const dev = (iso) => { const d = new Date(iso); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) / 1000 - 8 * 3600; };
  const le = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  const list = decodeFrame(frame(7, CRP.SLEEP_SESSIONS, [...le(dev('2026-12-07T22:10:00Z')), ...le(0), ...le(dev('2026-12-06T22:30:00Z'))]));
  assert.deepEqual(list, [{ type: 'sleepSessions', ids: [0, 2] }]);
  const score = new Uint8Array(new Float32Array([82]).buffer);
  const det = decodeFrame(frame(7, CRP.SLEEP_DETAILS, [0, 1, ...le(dev('2026-12-07T22:10:00Z')), ...le(dev('2026-12-08T05:40:00Z')), 0, 0, 0, 0, 0, 0, 0, 0, ...score]));
  assert.deepEqual(det, [{ type: 'sleepDetails', id: 0, nap: false, start: Date.parse('2026-12-07T22:10:00Z'), end: Date.parse('2026-12-08T05:40:00Z'), score: 82 }]);
  // local Prague clock 23:10 light, 02:00 deep, 05:00 REM, 06:40 awake
  const [night] = sessionSleep([[1, 23, 10], [2, 2, 0], [3, 5, 0], [0, 6, 40]], Date.parse('2026-12-07T22:10:00Z'));
  assert.equal(night.start, Date.parse('2026-12-07T22:10:00Z'));
  assert.equal(night.stages.length, 450);
  assert.equal(night.stages.filter((x) => x === 'deep').length, 180);
});

test('a night without a closing record runs to the session end; a list cut at 64 records ends as light sleep', () => {
  const end = Date.parse('2026-12-08T05:40:00Z');
  // the band writes no record at the end: the REM from 05:00 lasts until the session ends at 06:40 local
  const [night] = sessionSleep([[1, 23, 10], [2, 2, 0], [3, 5, 0]], Date.parse('2026-12-07T22:10:00Z'), end);
  assert.equal(night.stages.length, 450);
  assert.equal(night.stages.filter((x) => x === 'rem').length, 100);
  // 64 records two minutes apart from 23:10, the last at 01:16: the rest of the night is not lost
  const many = Array.from({ length: 64 }, (_, i) => [i % 2 ? 2 : 1, 23 + Math.floor((10 + 2 * i) / 60), (10 + 2 * i) % 60]).map(([s, h, m]) => [s, h % 24, m]);
  const [cut] = sessionSleep(many, Date.parse('2026-12-07T22:10:00Z'), end);
  assert.equal(cut.stages.length, 450);
  assert.equal(cut.stages.slice(126).every((x) => x === 'light'), true);
});

test('a sync asks one question at a time, never changes the band read-only, and follows each reply', () => {
  const sync = new CrpSync({ now: vitalNow, days: 1 });
  const route = () => { const s = sync.current(); return s && `${s.group}/${s.cmd}`; };
  assert.equal(route(), '3/3', 'no clock, no PIN: the first question is the firmware');
  const all = [];
  for (let s = sync.current(); s; s = sync.current()) {
    all.push(`${s.group}/${s.cmd}${s.match ? ':' + s.match.join(',') : ''}`);
    if (s.group === 2 && s.cmd === CRP.HISTORY_HR && s.match[0] === 0 && s.match[1] === 0) {
      const f = fromHex(vitalHr);
      assert.ok(!sync.onReply(frame(2, CRP.HISTORY_HR, [1, 0]), []).advanced, 'a reply for another day does not answer it');
      const r = sync.onReply(f, decodeFrame(f, vitalNow));
      assert.ok(r.advanced);
      assert.equal(route(), '2/15', 'the next part of the same day comes right after');
      assert.deepEqual(sync.current().match, [0, 1]);
      continue;
    }
    if (s.group === 7 && s.cmd === CRP.SLEEP_SESSIONS) { sync.onTimeout(); sync.onTimeout(); continue; }
    sync.onTimeout(); sync.onTimeout();
  }
  assert.ok(!all.some((r) => r.startsWith('1/')), 'nothing is set on the band');
  assert.ok(all.includes('2/18:0') && all.includes('2/47:1,0') && all.includes('7/4'));
  assert.ok(all.includes('2/14:0') && all.includes('2/14:1'), 'no sleep sessions: the nightly records are asked');
  const configured = new CrpSync({ now: vitalNow, days: 0, configure: true });
  assert.equal(toHex(configured.current().frame).slice(0, 12), 'fdda100b0101', 'with configure the clock is set first');
});

test('a session list leads to its details and stages, a nap has no stages', () => {
  const sync = new CrpSync({ now: vitalNow, days: 0 });
  while (sync.current() && sync.current().group !== 7) { sync.onTimeout(); sync.onTimeout(); }
  sync.onReply(frame(7, CRP.SLEEP_SESSIONS, [1, 2, 3, 4, 5, 6, 7, 8]), [{ type: 'sleepSessions', ids: [0, 1] }]);
  assert.deepEqual(sync.current().frame, querySleepDetails(0));
  const start = Date.parse('2026-12-07T22:10:00Z');
  sync.onReply(frame(7, 5, [0]), [{ type: 'sleepDetails', id: 0, nap: false, start, end: start + 7 * 3_600_000, score: 80 }]);
  assert.equal(`${sync.current().group}/${sync.current().cmd}:${sync.current().match}`, '7/6:0');
  const r = sync.onReply(frame(7, 6, [0]), [{ type: 'sleepStages', id: 0, records: [[1, 23, 10], [0, 6, 40]] }]);
  assert.equal(r.extra[0].type, 'sleep');
  assert.equal(r.extra[0].stages.length, 450);
  sync.onReply(frame(7, 5, [1]), [{ type: 'sleepDetails', id: 1, nap: true, start, end: start + 3_600_000, score: null }]);
  assert.equal(sync.current(), null);
});
