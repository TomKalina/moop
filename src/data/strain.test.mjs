// Run: node --test src/data/strain.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, dayStart, emptyData } from './model.ts';
import { sleepNeed, strainOf } from './strain.ts';

const KEY = '2026-12-12';
const slots = (n, f) => Array.from({ length: n }, (_, i) => f(i));
/** A 35-year-old (max 184 bpm, 208 − 0.7 × 35): `hr(i)` per 5-minute slot, `steps` in one half-hour. */
function day(data, key, hr, steps = 0) {
  data.days[key] = { date: key, hr: slots(288, hr), hrv: [], spo2: [], stress: [], temp: [], strength: [], steps: slots(48, (i) => (i === 20 ? steps : 0)), kcal: [], active: [] };
}
const base = () => { const d = emptyData(); d.profile.birthYear = 1991; return d; };

test('a calm day of walking is light strain', () => {
  const d = base();
  day(d, KEY, () => 70, 8000);
  const s = strainOf(d, KEY);
  assert.equal(s.level, 'light');
  assert.equal(s.score, 14);
});

test('an hour in zone 4 makes a high strain', () => {
  const d = base();
  // 12 slots (an hour) at 150 bpm = 82 % of 184: zone 4, weight 4
  day(d, KEY, (i) => (i >= 216 && i < 228 ? 150 : 70), 6000);
  const s = strainOf(d, KEY);
  assert.deepEqual(s.zoneMinutes, [0, 0, 0, 60, 0]);
  assert.equal(s.level, 'high');
});

test("a workout's own heart rate replaces the day's readings it covers", () => {
  const d = base();
  day(d, KEY, (i) => (i >= 216 && i < 228 ? 150 : 70));
  const start = dayStart(KEY) + 216 * 300_000;
  d.workouts.push({ start, end: start + 3_600_000, seconds: 3600, type: 1, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: slots(60, () => 120) });
  // 120 bpm = 65 %: zone 2 for 60 minutes, and the 150s under the workout no longer count
  assert.deepEqual(strainOf(d, KEY).zoneMinutes, [0, 60, 0, 0, 0]);
});

test('no data, no strain', () => {
  assert.equal(strainOf(base(), KEY), null);
});

test('sleep need adds strain and a third of the short nights', () => {
  const d = base();
  day(d, KEY, (i) => (i >= 204 && i < 228 ? 160 : 70), 10000);
  for (let i = 0; i < 3; i++) {
    const key = addDays(KEY, -i);
    const start = new Date(`${addDays(key, -1)}T23:00:00`).getTime();
    d.sleep.push({ start, end: start + 420 * 60_000, stages: 'l'.repeat(420), nap: false });
  }
  const n = sleepNeed(d, KEY);
  assert.equal(n.base, 480);
  assert.equal(n.debt, 60);
  assert.ok(n.strain > 20);
  assert.equal(n.minutes, n.base + n.strain + n.debt + n.recovery);
});
