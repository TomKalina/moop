// Run: node --test src/data/migraine.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { migraineLinks, setMigraineLevel } from './migraine.ts';
import { addDays, emptyData } from './model.ts';

const TODAY = '2026-12-17';

test('setting, changing and removing a day\'s migraine', () => {
  let d = setMigraineLevel(emptyData(), '2026-12-16', 2);
  assert.deepEqual(d.migraine, { '2026-12-16': 2 });
  d = setMigraineLevel(d, '2026-12-16', 5);
  assert.equal(d.migraine['2026-12-16'], 3, 'at most severe');
  d = setMigraineLevel(d, '2026-12-16', 0);
  assert.deepEqual(d.migraine, { '2026-12-16': 0 }, 'an explicit "no migraine" stays');
  d = setMigraineLevel(d, '2026-12-16', -1);
  assert.deepEqual(d.migraine, {}, 'below 0 removes the entry');
  assert.equal(d.tags['2026-12-16'], undefined, 'the habit journal stays untouched');
});

test('counts, average, last, and the habits of the day before', () => {
  const d = emptyData();
  for (let i = 1; i <= 20; i++) d.days[addDays(TODAY, -i)] = { date: addDays(TODAY, -i), hr: [], hrv: [], spo2: [], stress: [], temp: [], strength: [], steps: [], kcal: [], active: [], totals: { steps: 0, kcal: 0, distanceM: 0 } };
  // journal every day; alcohol the day before each migraine, rarely otherwise
  for (let i = 1; i <= 21; i++) d.tags[addDays(TODAY, -i)] = { mood: 0, tags: [], note: '' };
  d.migraine = { [addDays(TODAY, -2)]: 3, [addDays(TODAY, -7)]: 1, [addDays(TODAY, -12)]: 2 };
  for (const k of Object.keys(d.migraine)) d.tags[addDays(k, -1)].tags.push('alcohol');
  d.tags[addDays(TODAY, -15)].tags.push('alcohol');
  const l = migraineLinks(d, TODAY);
  assert.equal(l.days, 3);
  assert.equal(l.average, 2);
  assert.equal(l.last, addDays(TODAY, -2));
  assert.equal(l.habits[0].habit, 'alcohol');
  assert.equal(l.habits[0].withPct, 100);
  assert.ok(l.habits[0].withoutPct < 20);
});

test('with fewer than three migraine days nothing is linked', () => {
  const d = emptyData();
  d.migraine = { [addDays(TODAY, -1)]: 2 };
  const l = migraineLinks(d, TODAY);
  assert.equal(l.days, 1);
  assert.deepEqual(l.habits, []);
  assert.equal(l.sleep, null);
});
