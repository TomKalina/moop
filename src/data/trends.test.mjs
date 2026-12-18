// Run: node --test src/data/trends.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, dayEnd, emptyData } from './model.ts';
import { compare, insights, series } from './trends.ts';

const END = '2026-12-12';
const slots = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** 28 days; `f(daysAgo)` gives { hrv, rest, steps, temp, sleepMin } for each. */
function data(f) {
  const d = emptyData();
  for (let ago = 27; ago >= 0; ago--) {
    const key = addDays(END, -ago);
    const v = f(ago);
    d.days[key] = {
      // read after the day was over, so every day counts as complete
      date: key, syncedAt: dayEnd(key) + 7_200_000, restingHr: v.rest,
      hr: slots(288, () => 70), hrv: slots(288, (i) => (i % 6 ? 0 : v.hrv)), spo2: [], stress: [], strength: [],
      temp: slots(288, (i) => (i < 72 ? v.temp : 0)), steps: slots(48, (i) => (i === 20 ? v.steps : 0)), kcal: [], active: [],
    };
    const start = new Date(`${addDays(key, -1)}T23:00:00`).getTime();
    d.sleep.push({ start, end: start + v.sleepMin * 60_000, stages: 'l'.repeat(v.sleepMin), nap: false });
  }
  return d;
}

const steady = () => ({ hrv: 50, rest: 55, steps: 8000, temp: 34.0, sleepMin: 450 });

test('a steady month has no remarks', () => {
  assert.deepEqual(insights(data(steady), END), []);
});

test('low HRV, high resting heart rate and a warm night are noticed', () => {
  const r = insights(data((ago) => (ago < 3 ? { ...steady(), hrv: 38, rest: 61, temp: ago === 0 ? 34.7 : 34 } : steady())), END);
  assert.deepEqual(r.map((x) => x.id), ['hrv-low', 'resting-high', 'temp-high']);
  assert.equal(r[0].vars.p, 24);
  assert.equal(r[1].vars.d, 6);
  assert.equal(r[2].vars.d, 0.7);
});

test('a week of shorter sleep and more walking against the week before', () => {
  const r = insights(data((ago) => (ago < 7 ? { ...steady(), sleepMin: 390, steps: 10000 } : steady())), END);
  assert.deepEqual(r.map((x) => [x.id, Object.values(x.vars)[0]]), [['sleep-less', 60], ['steps-more', 25]]);
});

test('series and comparison', () => {
  const d = data(steady);
  const s = series(d, 'sleep', END, 7);
  assert.equal(s.length, 7);
  assert.equal(s[6].key, END);
  assert.equal(s[6].value, 7.5);
  assert.deepEqual(compare(d, 'steps', END, 7), { now: 8000, before: 8000 });
  assert.deepEqual(compare(d, 'steps', END, 30), { now: 8000, before: null }, 'no data before the month');
});
