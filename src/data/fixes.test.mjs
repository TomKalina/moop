// Run: node --test src/data/fixes.test.mjs
// Faults found by an independent review (December 2026), each pinned by a test: clock changes, workouts over midnight and
// overlapping, sparse readings, short and split nights, naps, rounding before thresholds, the illness question without HRV,
// workouts with the same start, the habit analysis and migraine controls.
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, dayEnd, dayStart, emptyData, emptyDay, slotAt, slotOfTime } from './model.ts';
import { sleepOf, sleepReadings, sleepScore, scoreOfDay } from './scores.ts';
import { strainOf } from './strain.ts';
import { findEfforts, saveManualWorkout } from './efforts.ts';
import { questionsFor } from './questions.ts';
import { habitEffects } from './habits.ts';
import { insights } from './trends.ts';

const at = (iso) => new Date(iso).getTime();
const session = (startIso, minutes, stage = 'l', nap = false) => ({ start: at(startIso), end: at(startIso) + minutes * 60_000, stages: stage.repeat(minutes), nap });

test('clock changes: a day has 23 or 25 hours and slots follow the wall clock', () => {
  assert.equal(dayEnd('2026-03-29') - dayStart('2026-03-29'), 23 * 3_600_000);
  assert.equal(dayEnd('2026-10-25') - dayStart('2026-10-25'), 25 * 3_600_000);
  // slot 36 is 03:00 on the morning the clocks go forward, not 04:00
  assert.equal(new Date(slotAt('2026-03-29', 36)).getHours(), 3);
  assert.equal(slotOfTime(at('2026-03-29T03:00:00+02:00')), 36);
  // a reading at 03:00 in a night across the change is found
  const data = emptyData();
  data.days['2026-03-29'] = emptyDay('2026-03-29');
  data.days['2026-03-29'].hr[36] = 50;
  assert.deepEqual(sleepReadings(data, session('2026-03-29T02:59:00+02:00', 3), 'hr'), [50]);
});

test('strain: a workout over midnight counts on each day only for its own part', () => {
  const data = emptyData();
  data.profile.birthYear = 1992;
  const hr = Array(45).fill(150);
  data.workouts = [{ start: at('2026-12-10T23:30:00+01:00'), end: at('2026-12-11T00:15:00+01:00'), hr, type: 1, seconds: 2700, steps: 0, kcal: 0 }];
  const a = strainOf(data, '2026-12-10');
  const b = strainOf(data, '2026-12-11');
  assert.equal(a.zoneMinutes.reduce((x, y) => x + y, 0), 30);
  assert.equal(b.zoneMinutes.reduce((x, y) => x + y, 0), 15);
});

test('strain: overlapping workouts count once; a workout without readings does not hide the day\'s own', () => {
  const data = emptyData();
  data.profile.birthYear = 1992;
  const key = '2026-12-10';
  data.days[key] = emptyDay(key);
  for (let i = 120; i < 132; i++) data.days[key].hr[i] = 150;
  const w = (startIso, min, hr) => ({ start: at(startIso), end: at(startIso) + min * 60_000, hr, type: 1, seconds: min * 60, steps: 0, kcal: 0 });
  data.workouts = [w('2026-12-10T18:00:00+01:00', 60, Array(60).fill(150)), w('2026-12-10T18:30:00+01:00', 60, Array(60).fill(150))];
  // 18:00–19:30 once (90, not 120), plus the day's own hour at 10:00
  assert.equal(strainOf(data, key).zoneMinutes.reduce((x, y) => x + y, 0), 150);
  data.workouts = [w('2026-12-10T10:00:00+01:00', 60, [0, 0])];
  assert.equal(strainOf(data, key).zoneMinutes.reduce((x, y) => x + y, 0), 60, 'the day\'s 12 readings at 10:00–11:00 still count');
});

test('strain and efforts with a sparser band: a reading every 30 minutes stands for 30 minutes', () => {
  const key = '2026-12-10';
  const make = (every) => {
    const data = emptyData();
    data.profile.birthYear = 1992;
    data.band.timing = { hr: every / 5 };
    data.days[key] = emptyDay(key);
    for (let i = 0; i < 288; i++) data.days[key].hr[i] = i % (every / 5) ? 0 : 55;
    for (let i = 216; i < 228; i += every / 5) data.days[key].hr[i] = 150;
    return data;
  };
  const dense = strainOf(make(5), key).score;
  assert.equal(strainOf(make(30), key).score, dense, 'the same hour at 150 bpm gives the same strain');
  assert.equal(strainOf(make(10), key).score, dense);
  // and "Was it a workout?" still sees the hour
  assert.equal(findEfforts(make(10), key, at('2026-12-11T12:00:00+01:00')).length, 1);
});

test('nights: a short late night is a night; a night split by an hour awake is one night; naps leave the score alone', () => {
  const key = '2026-12-11';
  const data = emptyData();
  data.sleep = [session('2026-12-11T02:47:00+01:00', 160)];
  assert.ok(sleepOf(data, key).night, 'under 3 hours, but begun at night');
  data.sleep = [session('2026-12-10T23:00:00+01:00', 180), session('2026-12-11T03:10:00+01:00', 200)];
  const n = sleepOf(data, key).night;
  assert.equal(n.start, at('2026-12-10T23:00:00+01:00'));
  assert.equal(n.end, at('2026-12-11T06:30:00+01:00'));
  assert.equal(n.stages.length, 180 + 70 + 200, 'the 70 minutes between stay as awake minutes');
  assert.equal(sleepOf(data, key).naps.length, 0);
  const without = scoreOfDay(data, key).score;
  data.sleep.push(session('2026-12-11T14:00:00+01:00', 60));
  assert.equal(scoreOfDay(data, key).score, without, 'an afternoon nap does not raise the morning\'s score');
  assert.equal(sleepScore(null, []), null);
});

/** A month of nights with HRV and heart rate, today's and yesterday's resting heart rate as given. */
function days({ hrv = 60, resting = 55, yesterday = 55, todayHrv = true } = {}) {
  const today = '2026-12-16';
  const data = emptyData();
  for (let i = 30; i >= 0; i--) {
    const k = addDays(today, -i);
    const d = emptyDay(k);
    for (let s = 0; s < 72; s++) {
      d.hr[s] = (i === 0 ? resting : i === 1 ? yesterday : 55) + (s % 3);
      if (s % 6 === 0 && (i > 0 || todayHrv)) d.hrv[s] = i === 0 ? hrv : 60;
      d.temp[s] = 34 + (i <= 1 ? 0.8 : 0);
    }
    data.days[k] = d;
    data.sleep.push(session(`${addDays(k, -1)}T23:00:00+01:00`, 480));
  }
  return { data, today };
}

test('the question of the day waits for 5 bpm above the usual, and HRV does not raise it', () => {
  assert.deepEqual(questionsFor(days({ resting: 59 }).data, '2026-12-16').filter((q) => q.kind === 'causes'), []);
  assert.deepEqual(questionsFor(days({ hrv: 30 }).data, '2026-12-16'), []);
});

test('the illness question works without HRV', () => {
  const { data, today } = days({ resting: 62, yesterday: 60, todayHrv: false });
  assert.equal(questionsFor(data, today)[0]?.kind, 'sick');
});

test('a hand-made workout at the start of a band record keeps both', () => {
  const data = emptyData();
  const start = at('2026-12-10T18:00:00+01:00');
  data.workouts = [{ start, end: start + 3_600_000, hr: [], type: 251, seconds: 3600, steps: 0, kcal: 0, detected: true }];
  const out = saveManualWorkout(data, null, 1001, start, start + 3_600_000);
  assert.equal(out.workouts.length, 2);
  assert.ok(out.workouts.some((w) => w.type === 251));
});

test('habit analysis leaves out days filled in only after a bad morning', () => {
  const { data, today } = days();
  for (let i = 1; i <= 20; i++) data.tags[addDays(today, -i)] = { mood: 0, tags: i % 2 ? ['alcohol'] : [], note: '', asked: i % 2 === 1 };
  assert.deepEqual(habitEffects(data, today).filter((e) => e.habit === 'alcohol'), [], 'every alcohol day was asked about');
});

test('Trends: one day is not "for 3 days"', () => {
  const { data, today } = days({ resting: 70 });
  for (const k of [addDays(today, -1), addDays(today, -2)]) data.days[k].hr.fill(0);
  assert.ok(!insights(data, today).some((n) => n.id === 'resting-high'));
});
