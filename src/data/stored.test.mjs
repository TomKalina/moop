// Run: node --test src/data/stored.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addMoves, emptyData, emptyDay, onlyListed, putSleep, SCHEMA, withoutCopies } from './model.ts';
import { fromStored, storedChanges } from './stored.ts';

const NOW = Date.parse('2026-12-22T10:00:00+01:00');
/** The storage after a save, as the next start reads it. */
const write = (items, { puts, deletes }) => {
  const next = new Map(items);
  for (const [k, v] of puts) next.set(k, JSON.parse(v));
  for (const k of deletes) next.delete(k);
  return next;
};
const dayWith = (key, change) => { const d = emptyDay(key); change(d); return d; };

test('the version of the layout is stored, so a day is brought up to date once and stays read', () => {
  const day = dayWith('2026-12-15', (d) => { d.totals = { steps: 9000, kcal: 410, seconds: 0, distance: 6300 }; d.syncedAt = NOW; });
  // up to 0.5.52 no version was stored
  const items = new Map([['day:2026-12-15', day], ['band', { firmware: 'MOY-I7W3-1.3.2', timing: {}, silent: {} }]]);
  const { saved, data } = fromStored(items, NOW);
  assert.deepEqual(data.days['2026-12-15'].totals, day.totals, 'scaled totals stay');
  assert.equal(data.days['2026-12-15'].syncedAt, NOW);
  const changes = storedChanges(saved, data);
  assert.deepEqual(changes.puts, [['schema', String(SCHEMA)]]);
  const again = fromStored(write(items, changes), NOW);
  assert.deepEqual(storedChanges(again.saved, again.data), { puts: [], deletes: [] });
});

test('unscaled totals of the first layout go for good, and so does a day past its keeping', () => {
  const items = new Map([
    ['day:2026-12-09', dayWith('2026-12-09', (d) => { d.totals = { steps: 3476, kcal: 1_900_000, seconds: 0, distance: 232_892 }; d.syncedAt = 1; })],
    ['day:2025-01-01', emptyDay('2025-01-01')],
  ]);
  const { saved, data } = fromStored(items, NOW);
  const next = write(items, storedChanges(saved, data));
  assert.equal(next.get('day:2026-12-09').totals, undefined);
  assert.equal(next.has('day:2025-01-01'), false);
});

test('a first start stores the version with the first save', () => {
  const { saved, data } = fromStored(new Map(), NOW);
  assert.equal(data.schema, SCHEMA);
  assert.deepEqual(storedChanges(saved, data).puts, [['schema', String(SCHEMA)]]);
});

test('the official firmware\'s HRV fillers go; what MOOP firmware measured stays', () => {
  const days = () => [['day:2026-12-17', dayWith('2026-12-17', (d) => { d.hrv[1] = 27; d.hrv[2] = 44; })], ['day:2026-12-21', dayWith('2026-12-21', (d) => { d.hrv[1] = 27; d.hrv[2] = 51; })]];
  const load = (firmware) => fromStored(new Map([...days(), ['band', { firmware, timing: {}, silent: {} }], ['schema', 2]]), NOW).data.days;
  const moop = load('MOOP-I7W3-0.7.6');
  assert.deepEqual(moop['2026-12-17'].hrv.slice(0, 3), [0, 0, 44]);
  assert.deepEqual(moop['2026-12-21'].hrv.slice(0, 3), [0, 27, 51]);
  assert.deepEqual(load('MOY-I7W3-1.3.2')['2026-12-21'].hrv.slice(0, 3), [0, 0, 51]);
  assert.equal(emptyData().schema, SCHEMA);
});

test('sleep the band reports with another start replaces what it covers, never a longer night it holds only the end of', () => {
  const at = (iso) => Date.parse(`${iso}:00+01:00`);
  const s = (from, to, nap = false) => ({ start: at(from), end: at(to), stages: '', nap });
  const evening = s('2026-12-21T20:07', '2026-12-22T06:30');
  const night = s('2026-12-21T23:10', '2026-12-22T06:30');
  assert.deepEqual(putSleep([evening], night), [night], 'a night that began with a quiet evening');
  assert.deepEqual(putSleep([night], s('2026-12-22T05:50', '2026-12-22T06:30', true)), [night], 'the end of the night is no nap');
  const nap = s('2026-12-21T14:00', '2026-12-21T14:40', true);
  assert.deepEqual(putSleep([night], nap), [nap, night]);
  const longer = s('2026-12-21T23:10', '2026-12-22T07:05');
  assert.deepEqual(putSleep([nap, night], longer), [nap, longer], 'the same start: a night still growing');
  const dozed = s('2026-12-21T20:07', '2026-12-21T23:15', true);
  assert.deepEqual(putSleep([nap, dozed], night), [nap, night], 'an evening nap that reaches a little into the night');
  // stored that way before
  const stored = fromStored(new Map([['sleep', [nap, dozed, night]], ['schema', 4]]), NOW).data;
  assert.deepEqual(stored.sleep, [nap, night]);
});

test('sleep the band no longer reports goes only when the band recorded its minutes', () => {
  const at = (iso) => Date.parse(`${iso}:00+01:00`);
  const s = (from, to, nap = false) => ({ start: at(from), end: at(to), stages: '', nap });
  const night = s('2026-12-22T22:00', '2026-12-23T06:00');
  const gone = s('2026-12-22T19:00', '2026-12-22T19:40', true);
  const unrecorded = s('2026-12-22T14:00', '2026-12-22T14:40', true);
  const before = s('2026-12-20T14:00', '2026-12-20T14:40', true);
  const moves = { from: at('2026-12-22T12:00'), marks: '.'.repeat(120) + '_'.repeat(60) + '.'.repeat(15 * 60) };
  const sleep = [before, unrecorded, gone, night];
  assert.deepEqual(onlyListed(sleep, [night], moves), [before, unrecorded, night]);
  assert.equal(onlyListed(sleep, [night], undefined), sleep);
});

test('a day the official firmware gave again under a later one: its heart rate goes, what was measured stays', () => {
  const wave = (i) => 60 + ((i * 13) % 17);
  const old = dayWith('2026-12-21', (d) => { for (let i = 60; i < 146; i++) d.hr[i] = wave(i); for (let i = 11; i < 24; i++) d.steps[i] = 100 + i; d.spo2[100] = 97; d.spo2[200] = 98; });
  const day = dayWith('2026-12-24', (d) => {
    for (let i = 0; i < 146; i++) d.hr[i] = i < 68 || (i > 78 && i < 98) || i === 110 || i === 120 ? 52 + (i % 3) : wave(i);
    d.steps[15] = 115; d.steps[20] = 640; d.steps[40] = 77;
    d.spo2[100] = 97; d.spo2[200] = 98;
  });
  const days = { '2026-12-21': old, '2026-12-24': day };
  const clean = withoutCopies(days, '2026-12-24');
  assert.deepEqual(clean.hr.flatMap((v, i) => (v ? [i] : [])), day.hr.flatMap((v, i) => (v && (i < 68 || (i > 78 && i < 98) || i === 110 || i === 120) ? [i] : [])));
  assert.deepEqual(clean.steps.flatMap((v, i) => (v ? [[i, v]] : [])), [[20, 640], [40, 77]], 'also in the hours the heart rate was measured');
  assert.equal(clean.spo2[100], 0);
  assert.equal(clean.spo2[200], 98, 'outside the copied hours');
  assert.equal(withoutCopies(days, '2026-12-21'), null);
  assert.equal(withoutCopies({ ...days, '2026-12-24': clean }, '2026-12-24'), null, 'once is enough');
  assert.equal(day.steps[15], 115, 'the stored day itself is not touched');
});

test('two still nights with many equal readings are no copy', () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (let n = 0; n < 200; n++) {
    const make = (key) => dayWith(key, (d) => { for (let i = 0; i < 288; i++) d.hr[i] = 50 + Math.floor(random() * 4); });
    assert.equal(withoutCopies({ '2026-12-23': make('2026-12-23'), '2026-12-24': make('2026-12-24') }, '2026-12-24'), null);
  }
});

test('an HRV day the official firmware gave again under the next one goes, what the band measured on that day stays', () => {
  const night = Array.from({ length: 18 }, (_, i) => [4 + 6 * i, 40 + ((i * 7) % 30)]);
  const old = dayWith('2026-12-21', (d) => { for (const [i, v] of night) d.hrv[i] = v; d.hrv[248] = 61; });
  const copy = dayWith('2026-12-22', (d) => { for (const [i, v] of night) d.hrv[i] = v; d.hrv[173] = 55; d.hrv[179] = 48; });
  const own = dayWith('2026-12-23', (d) => { for (const [i, v] of night) d.hrv[i] = i === 10 || i === 16 ? v : v + 3; });
  const load = (schema) => fromStored(new Map([old, copy, own].map((d, i) => [`day:2026-12-2${i + 1}`, d]).concat([['band', { firmware: 'MOOP-I7W3-0.7.8', timing: {}, silent: {} }], ['schema', schema]])), Date.parse('2026-12-23T08:00:00+01:00')).data.days;
  const days = load(3);
  assert.deepEqual(days['2026-12-21'].hrv, old.hrv);
  assert.deepEqual(days['2026-12-22'].hrv.flatMap((v, i) => (v ? [[i, v]] : [])), [[173, 55], [179, 48]]);
  assert.deepEqual(days['2026-12-23'].hrv, own.hrv, 'two equal readings are chance');
});

test('the recorded minutes: a gap, the end of what is kept, a minute twice', () => {
  const T = Date.parse('2026-12-23T01:00:00+01:00');
  const m = (i, o = {}) => ({ at: T + i * 60_000, steps: 0, angle: 0, worn: true, charging: false, ...o });
  const a = addMoves(undefined, [m(0), m(1, { angle: 5 }), m(2, { angle: 6 }), m(3, { angle: 95 }), m(4, { steps: 3, angle: 40 }), m(6, { charging: true, worn: false }), m(7, { worn: false })]);
  assert.deepEqual(a, { from: T, marks: '..19+_c_' });
  assert.deepEqual(addMoves(a, [m(7), m(8)]), { from: T, marks: '..19+_c_.' });
  const later = addMoves(a, [m(48 * 60 + 2)]);
  assert.equal(later.marks.length, 48 * 60);
  assert.equal(later.from, T + 3 * 60_000);
  assert.deepEqual(addMoves(a, [m(9 * 24 * 60)]), { from: T + 9 * 24 * 60 * 60_000, marks: '.' });
  assert.equal(addMoves(undefined, []), undefined);
});
