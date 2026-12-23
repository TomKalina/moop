// Run: node --test src/data/scores.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SCHEMA, emptyData, emptyDay, migrate } from './model.ts';
import { hrMax, hrZones, recoveryOf, sleepScore, stageMinutes, stressShares, summarize, tempDeviation } from './scores.ts';

const night = (startIso, runs) => {
  const stages = runs.map(([s, n]) => s.repeat(n)).join('');
  const start = Date.parse(startIso);
  return { start, end: start + stages.length * 60_000, stages, nap: false };
};

test('MOOP\'s sleep score: length, efficiency, deep and REM share, continuity (no usual time: the four count for the whole)', () => {
  // 7 h 40 min of 8 h (38.3 of 40), efficiency 99 % (15), deep + REM 39 % (5.5 of 15), 4 min awake (10): 68.8 of 80 → 86
  const good = night('2026-12-09T22:30:00+01:00', [['l', 120], ['d', 100], ['r', 80], ['a', 4], ['l', 160]]);
  assert.equal(stageMinutes(good).asleep, 460);
  assert.deepEqual(sleepScore(good, []), { score: 86, label: 'excellent', efficiency: 99, latency: 0, wakes: 1 });
  // 5 h 50 min (29.2), efficiency 95 % (15), deep + REM 26 % (0), 20 min awake (6.3): 50.4 of 80 → 63
  const bad = night('2026-12-10T01:30:00+01:00', [['l', 60], ['a', 5], ['d', 40], ['a', 5], ['l', 100], ['a', 5], ['r', 50], ['a', 5], ['l', 100]]);
  assert.deepEqual(sleepScore(bad, []), { score: 63, label: 'medium', efficiency: 95, latency: 0, wakes: 4 });
  // a nap is not part of the night's score: an afternoon nap does not raise the morning's number
  const nap = night('2026-12-10T13:00:00+01:00', [['l', 45]]);
  assert.equal(sleepScore(bad, [nap]).score, 63);
  // a goal of 7 hours makes the same night longer against it
  assert.equal(sleepScore(bad, [], 7).score, 68);
  // light sleep only, 4 h 10 min: no deep or REM
  assert.equal(sleepScore(night('2026-12-10T02:00:00+01:00', [['l', 250]]), []).score, 57);
  // no night, no score: a nap alone says too little
  assert.equal(sleepScore(null, [nap]), null);
  assert.equal(sleepScore(null, []), null);
});

test('regularity: falling asleep near the usual time gives up to 20 points', async () => {
  const { eveningMinutes, usualSleepStart } = await import('./scores.ts');
  const good = night('2026-12-09T22:30:00+01:00', [['l', 120], ['d', 100], ['r', 80], ['a', 4], ['l', 160]]);
  const at = eveningMinutes(good.start);
  assert.equal(at, 10 * 60 + 30, '22:30 is 10 h 30 min after noon');
  assert.equal(eveningMinutes(new Date('2026-12-10T00:30:00+01:00').getTime()), 12 * 60 + 30, '0:30 is an hour after 23:30');
  assert.equal(sleepScore(good, [], 8, at).score, 89); // on time: 68.8 + 20
  assert.equal(sleepScore(good, [], 8, at + 60).score, 82); // an hour off: + 13.3
  assert.equal(sleepScore(good, [], 8, at + 120).score, 69); // two hours off: + 0
  // the owner's December: asleep 23:55, 0:03, 23:11, 2:47, then 21:10 → usual is the median of the earlier four
  const nights = ['2026-12-07T23:55:00', '2026-12-09T00:03:00', '2026-12-09T23:11:00', '2026-12-11T02:47:00'].map((iso) => night(`${iso}+01:00`, [['l', 400]]));
  assert.equal(usualSleepStart({ sleep: nights }, '2026-12-12'), eveningMinutes(new Date('2026-12-08T23:59:00+01:00').getTime()));
  assert.equal(usualSleepStart({ sleep: nights.slice(0, 2) }, '2026-12-12'), null, 'two nights are not enough');
});

test('heart-rate zones of the maximum 208 − 0.7 × age, and stress levels', () => {
  // age 40: maximum 180 (Tanaka; 220 − age gives the same at 40, so age 20 below tells them apart); 100 is 55.6 % (zone 1), 120 is 66.7 % (2), 135 is 75 % (3), 150 is 83 % (4), 170 is 94 % (5), 80 no zone
  assert.deepEqual(hrZones([80, 100, 120, 135, 150, 170, 0], 40), [5, 5, 5, 5, 5]);
  // age 20: maximum 194 (not 200); 175 is 90.2 % (zone 5), 116 is 59.8 % (zone 1)
  assert.equal(hrMax(20), 194);
  assert.deepEqual(hrZones([116, 175], 20), [5, 0, 0, 0, 5]);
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
  assert.equal(m.schema, SCHEMA);
  assert.equal(m.days['2026-12-09'].totals, undefined);
  assert.equal(m.days['2026-12-09'].syncedAt, undefined);
  assert.equal(m.days['2026-12-09'].hr[1], 60);
  assert.equal(migrate(m), m);
});

test('night temperature against the usual value of the days before', () => {
  const day = (key, v) => { const d = emptyDay(key); d.temp[10] = v; d.temp[11] = v; return d; };
  const days = { '2026-12-07': day('2026-12-07', 36.0), '2026-12-08': day('2026-12-08', 36.2), '2026-12-09': day('2026-12-09', 36.1), '2026-12-10': day('2026-12-10', 36.9) };
  const t = tempDeviation({ days }, '2026-12-10');
  assert.deepEqual({ value: t.value, deviation: t.deviation, baseDays: t.baseDays }, { value: 36.9, deviation: 0.8, baseDays: 3 });
  assert.ok(Math.abs(t.raw - 0.8) < 1e-9, 'unrounded for thresholds');
  assert.equal(tempDeviation({ days }, '2026-12-09'), null, 'two earlier days are not enough');
  assert.equal(tempDeviation({ days }, '2026-12-11'), null);
});

test('recovery against the usual resting heart rate of earlier days; HRV does not count', () => {
  const day = (key, hrv, resting) => { const d = emptyDay(key); for (let i = 0; i < 4; i++) d.hrv[10 + i * 6] = hrv; d.restingHr = resting; d.hr[10] = resting + 10; return d; };
  const days = { '2026-12-07': day('2026-12-07', 40, 50), '2026-12-08': day('2026-12-08', 40, 50), '2026-12-09': day('2026-12-09', 40, 50), '2026-12-10': day('2026-12-10', 60, 49) };
  const data = { ...emptyData(), days };
  // resting −1 → +4, no night → sleep 85 % → 0: 66 + 4 = 70, whatever the HRV did
  const r = recoveryOf(data, '2026-12-10');
  assert.equal(r.score, 70);
  assert.deepEqual(r.parts, { resting: 4, sleep: 0 });
  assert.equal(recoveryOf(data, '2026-12-09'), null, 'two earlier days are not enough');
  // a day without any HRV still has a recovery
  assert.equal(recoveryOf({ ...data, days: { ...days, '2026-12-10': { ...day('2026-12-10', 0, 49), hrv: emptyDay('x').hrv } } }, '2026-12-10').score, 70);
});

test('a stored HRV from 10 ms up is a reading (the vendor\'s 25–29 fillers never get stored, see protocol.test.mjs)', () => {
  const d = emptyDay('2026-12-10');
  d.hrv[0] = 5; d.hrv[1] = 22; d.hrv[2] = 40; d.hrv[3] = 50;
  assert.deepEqual(summarize({ ...emptyData(), days: { [d.date]: d } }, d, '2026-12-10').hrv, { avg: 37, min: 22, max: 50, last: 50, count: 3 });
});

test('one bad night does not move what "usual" is, and no input moves the score by more than 30', () => {
  const day = (key, hrv, resting) => { const d = emptyDay(key); for (let i = 0; i < 4; i++) d.hrv[10 + i * 6] = hrv; d.restingHr = resting; return d; };
  // the owner's December: resting 46, 46, 60 (a late night), then 41
  const days = { '2026-12-08': day('2026-12-08', 42, 48), '2026-12-09': day('2026-12-09', 42, 46), '2026-12-10': day('2026-12-10', 42, 46), '2026-12-11': day('2026-12-11', 42, 60), '2026-12-12': day('2026-12-12', 42, 41) };
  const r = recoveryOf({ ...emptyData(), days }, '2026-12-12');
  // usual resting is the median 47 (the mean would be 50): 6 lower → +24, not +36
  assert.equal(r.baseResting, 47);
  assert.equal(r.parts.resting, 24);
  // the late night itself: 60 against a usual 46 would be −56; it stops at −30
  const late = recoveryOf({ ...emptyData(), days }, '2026-12-11');
  assert.equal(late.parts.resting, -30);
  assert.equal(late.score, 36);
});

test('the resting heart rate comes from the night\'s sleep when there is one', () => {
  const key = '2026-12-12';
  const d = emptyDay(key);
  // asleep 2:00–9:00 (a late night): the readings before 7:00 include the evening awake; the sleep ones are lower
  for (let i = 0; i < 24; i++) d.hr[i] = 70; // 0:00–2:00 awake
  for (let i = 24; i < 108; i++) d.hr[i] = 48 + (i % 3); // 2:00–9:00 asleep
  const start = new Date(`${key}T02:00:00`).getTime();
  const data = { ...emptyData(), days: { [key]: d }, sleep: [{ start, end: start + 7 * 3_600_000, stages: 'l'.repeat(420), nap: false }] };
  assert.equal(summarize(data, d, key).restingHr, 48);
  // without sleep records: the lowest six before 7:00, which are the asleep ones here too
  assert.equal(summarize({ ...data, sleep: [] }, d, key).restingHr, 48);
  // asleep in the afternoon only (a night shift): the readings before 7:00 are awake, the sleep gives 50
  const shift = emptyDay(key);
  for (let i = 0; i < 288; i++) shift.hr[i] = i >= 156 && i < 228 ? 50 : 72;
  const s2 = new Date(`${key}T13:00:00`).getTime();
  assert.equal(summarize({ ...emptyData(), days: { [key]: shift }, sleep: [{ start: s2, end: s2 + 6 * 3_600_000, stages: 'l'.repeat(360), nap: false }] }, shift, key).restingHr, 50);
  assert.equal(summarize({ ...emptyData(), days: { [key]: shift } }, shift, key).restingHr, 72);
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
