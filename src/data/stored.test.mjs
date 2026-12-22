// Run: node --test src/data/stored.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyData, emptyDay, putSleep, SCHEMA } from './model.ts';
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
});
