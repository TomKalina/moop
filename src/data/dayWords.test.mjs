// Run: node --test src/data/dayWords.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayWords } from './dayWords.ts';
import { addDays, emptyData, emptyDay } from './model.ts';
import { cs } from '../ui/cs.ts';

const TODAY = '2026-12-12';
const night = (key, minutes) => {
  const start = new Date(`${addDays(key, -1)}T23:00:00+01:00`).getTime();
  return { start, end: start + minutes * 60_000, stages: 'l'.repeat(minutes), nap: false };
};
const day = (key, resting, steps) => { const d = emptyDay(key); d.restingHr = resting; d.steps[20] = steps; d.hr[150] = 70; return d; };
/** Five usual days of 7 h sleep and 55 bpm, then today's own. */
const data = (minutes, resting, steps) => {
  const d = emptyData();
  for (let i = 5; i >= 1; i--) { const k = addDays(TODAY, -i); d.sleep.push(night(k, 420)); d.days[k] = day(k, 55, 6000); }
  if (minutes) d.sleep.push(night(TODAY, minutes));
  d.days[TODAY] = day(TODAY, resting, steps);
  return d;
};
const byId = (xs) => Object.fromEntries(xs.map((x) => [x.id, x]));

test('a short night with a raised heart rate', () => {
  const w = byId(dayWords(data(330, 60, 5000), TODAY, TODAY));
  assert.match(w.sleep.text, /shorter than usual/);
  assert.equal(w.sleep.vars.t, '5 h 30 min');
  assert.equal(w.sleep.vars.d, '1 h 30 min');
  assert.match(w.heart.text, /above your usual/);
  assert.equal(w.heart.vars.d, 5);
  assert.deepEqual(w.steps.vars, { n: 5000, m: 3000 });
  assert.ok(w.tonight);
});

test('a usual morning says nothing of the steps; a reached goal does', () => {
  const w = byId(dayWords(data(425, 55, 300), TODAY, TODAY));
  assert.match(w.sleep.text, /about as long/);
  assert.match(w.heart.text, /as usual/);
  assert.equal(w.steps, undefined);
  assert.match(byId(dayWords(data(425, 55, 9000), TODAY, TODAY)).steps.text, /goal reached/);
});

test('a past day is in the past, without tonight', () => {
  const w = byId(dayWords(data(425, 55, 300), addDays(TODAY, -1), TODAY));
  assert.equal(w.tonight, undefined);
  assert.deepEqual(w.steps.vars, { n: 6000, p: 75 });
  if (w.strain) assert.match(w.strain.text, /was/);
});

test('feeling ill: no word of strain', () => {
  const d = data(425, 55, 9000);
  d.workouts.push({ start: new Date(`${TODAY}T10:00:00+01:00`).getTime(), end: new Date(`${TODAY}T11:00:00+01:00`).getTime(), type: 1, seconds: 3600, kcal: 500, steps: 0, distanceM: 0, hr: new Array(60).fill(150) });
  assert.ok(byId(dayWords(d, TODAY, TODAY)).strain);
  assert.equal(byId(dayWords(d, TODAY, TODAY)).workouts.vars.t, '1 h 0 min');
  d.tags[TODAY] = { tags: ['sick'] };
  assert.equal(byId(dayWords(d, TODAY, TODAY)).strain, undefined);
});

test('under an hour goes without the zero hours', () => assert.equal(byId(dayWords(data(382, 55, 300), TODAY, TODAY)).sleep.vars.d, '38 min'));

test('nothing measured, nothing said', () => assert.deepEqual(dayWords(emptyData(), TODAY, TODAY), []));

test('every sentence is translated', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./dayWords.ts', import.meta.url), 'utf8');
  const keys = [...source.matchAll(/'([A-Z][^']+\.)'/g)].map((m) => m[1]);
  assert.ok(keys.length >= 15, String(keys.length));
  assert.deepEqual(keys.filter((k) => !(k in cs)), []);
});
