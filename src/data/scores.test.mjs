// Run: node --test src/data/scores.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyData, emptyDay, migrate } from './model.ts';
import { hrZones, recoveryOf, sleepScore, stageMinutes, stressShares, summarize, tempDeviation } from './scores.ts';

const night = (startIso, runs) => {
  const stages = runs.map(([s, n]) => s.repeat(n)).join('');
  const start = Date.parse(startIso);
  return { start, end: start + stages.length * 60_000, stages, nap: false };
};

test('sleep score', () => {
  // 22:30, 7 h 40 min asleep, 100 min deep (21.7 %), one wake of 4 min, nights on all 7 days: no deduction
  const good = night('2026-12-09T22:30:00+01:00', [['l', 120], ['d', 100], ['r', 80], ['a', 4], ['l', 160]]);
  assert.equal(stageMinutes(good).asleep, 460);
  assert.deepEqual(sleepScore(good, [], 7), { score: 100, label: 'excellent', efficiency: 99, latency: 0, wakes: 1 });
  // 1:30, 5 h 50 min, 40 min deep (11 %), 4 wakes of 20 min, nights on 4 of 7 days: 2+2+2+3+3+3 = 15 → 55
  const bad = night('2026-12-10T01:30:00+01:00', [['l', 60], ['a', 5], ['d', 40], ['a', 5], ['l', 100], ['a', 5], ['r', 50], ['a', 5], ['l', 100]]);
  assert.equal(sleepScore(bad, [], 4).score, 55);
  assert.equal(sleepScore(bad, [], 4).label, 'poor');
  // a nap of 45 minutes adds 3 points
  const nap = night('2026-12-10T13:00:00+01:00', [['l', 45]]);
  assert.equal(sleepScore(bad, [nap], 4).score, 58);
  // 5 hours or less: minutes / 5
  assert.equal(sleepScore(night('2026-12-10T02:00:00+01:00', [['l', 250]]), [], 7).score, 50);
  // a nap alone
  assert.equal(sleepScore(null, [nap], 0).score, 30);
  assert.equal(sleepScore(null, [], 0), null);
});

test('heart-rate zones of 220 − age and stress levels', () => {
  // age 40: maximum 180; 100 is 55.6 % (zone 1), 120 is 66.7 % (2), 135 is 75 % (3), 150 is 83 % (4), 170 is 94 % (5), 80 no zone
  assert.deepEqual(hrZones([80, 100, 120, 135, 150, 170, 0], 40), [5, 5, 5, 5, 5]);
  assert.deepEqual(stressShares([10, 30, 31, 60, 61, 80, 81, 0]), { relaxed: 2, normal: 2, medium: 2, high: 1 });
});

test('a day in numbers: the live count wins for today', () => {
  const d = emptyDay('2026-12-10');
  d.steps[20] = 1000;
  d.totals = { steps: 1200, kcal: 40, seconds: 700, distance: 864 };
  d.hr[10] = 50; d.hr[11] = 52; d.hr[12] = 54; d.hr[13] = 51; d.hr[14] = 53; d.hr[15] = 55; d.hr[150] = 90;
  const data = { ...emptyData(), live: { steps: 1500, distanceM: 1080, kcal: 60, at: Date.parse('2026-12-10T12:00:00+01:00') } };
  const today = summarize(data, d, '2026-12-10');
  assert.deepEqual([today.steps, today.kcal, today.distanceM, today.restingHr, today.hr.max], [1500, 60, 1080, 53, 90]);
  // on another day the band's totals count
  const past = summarize(data, d, '2026-12-11');
  assert.deepEqual([past.steps, past.kcal, past.distanceM], [1200, 40, 864]);
});

test('data of schema 1 lose the unscaled day totals and are read again', () => {
  const d = emptyDay('2026-12-09');
  d.totals = { steps: 3476, kcal: 1_900_000, seconds: 0, distance: 232_892 };
  d.syncedAt = 1;
  d.hr[1] = 60;
  const old = { ...emptyData(), schema: 1, days: { '2026-12-09': d } };
  const m = migrate(old);
  assert.equal(m.schema, 2);
  assert.equal(m.days['2026-12-09'].totals, undefined);
  assert.equal(m.days['2026-12-09'].syncedAt, undefined);
  assert.equal(m.days['2026-12-09'].hr[1], 60);
  assert.equal(migrate(m), m);
});

test('night temperature against the usual value of the days before', () => {
  const day = (key, v) => { const d = emptyDay(key); d.temp[10] = v; d.temp[11] = v; return d; };
  const days = { '2026-12-07': day('2026-12-07', 36.0), '2026-12-08': day('2026-12-08', 36.2), '2026-12-09': day('2026-12-09', 36.1), '2026-12-10': day('2026-12-10', 36.9) };
  assert.deepEqual(tempDeviation({ days }, '2026-12-10'), { value: 36.9, deviation: 0.8, baseDays: 3 });
  assert.equal(tempDeviation({ days }, '2026-12-09'), null, 'two earlier days are not enough');
  assert.equal(tempDeviation({ days }, '2026-12-11'), null);
});

test('recovery against the usual HRV and resting heart rate of earlier days', () => {
  const day = (key, hrv, resting) => { const d = emptyDay(key); d.hrv[10] = hrv; d.restingHr = resting; d.hr[10] = resting + 10; return d; };
  const days = { '2026-12-07': day('2026-12-07', 40, 50), '2026-12-08': day('2026-12-08', 40, 50), '2026-12-09': day('2026-12-09', 40, 50), '2026-12-10': day('2026-12-10', 46, 49) };
  const data = { ...emptyData(), days };
  // HRV +15 % → +18, resting −1 → +4, no night → sleep 85 % → 0: 66 + 18 + 4 = 88
  assert.equal(recoveryOf(data, '2026-12-10').score, 88);
  assert.equal(recoveryOf(data, '2026-12-09'), null, 'two earlier days are not enough');
});

test('a deleted night and workout do not come back from the band', async () => {
  const { emptyData, fold, putWorkout, removeEntry } = await import('./model.ts');
  const start = new Date('2026-12-11T23:00:00').getTime();
  let d = fold(emptyData(), [{ type: 'sleep', start, stages: Array(400).fill(1) }], start);
  d = putWorkout(d, { start, end: start + 3_600_000, seconds: 3600, type: 1, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: [] });
  assert.equal(d.sleep.length, 1);
  d = removeEntry(removeEntry(d, 'sleep', start), 'workout', start);
  assert.equal(d.sleep.length, 0);
  assert.equal(d.workouts.length, 0);
  d = fold(d, [{ type: 'sleep', start, stages: Array(400).fill(1) }], start);
  d = putWorkout(d, { start, end: start + 3_600_000, seconds: 3600, type: 1, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: [] });
  assert.equal(d.sleep.length, 0);
  assert.equal(d.workouts.length, 0);
});
