// Run: node --test src/data/efforts.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { effortLimit, effortWorkout, findEfforts, guessSport, heartRateText, ownSports, slotWorkout } from './efforts.ts';
import { addDays, dayStart, emptyData } from './model.ts';
import { strainOf } from './strain.ts';

const KEY = '2026-12-15'; // a Tuesday
const LATE = dayStart(KEY) + 86_400_000 + 3_600_000;
const slots = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const at = (key, h, m = 0) => dayStart(key) + (h * 60 + m) * 60_000;
/** A 35-year-old (max 184 bpm, 208 − 0.7 × 35, effort from 111): `hr(i)` per 5-minute slot, `steps(i)` per half-hour. */
function day(data, key, hr, steps = () => 0, kcal = () => 0) {
  data.days[key] = { date: key, hr: slots(288, hr), hrv: [], spo2: [], stress: [], temp: [], strength: [], steps: slots(48, steps), kcal: slots(48, kcal), active: [] };
}
const base = () => { const d = emptyData(); d.profile.birthYear = 1991; return d; };
/** 18:00–19:15 (slots 216–230) at 140 bpm, the rest at 70. */
const hockeyHr = (i) => (i >= 216 && i < 231 ? 140 : 70);
const workout = (start, minutes, type) => ({ start, end: start + minutes * 60_000, seconds: minutes * 60, type, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: [] });

test('a stretch of raised heart rate without a workout is found, with its average, peak and steps', () => {
  const d = base();
  day(d, KEY, hockeyHr, (i) => (i === 36 ? 900 : i === 37 ? 300 : 0), (i) => (i >= 36 && i <= 38 ? 200 : 10));
  const [e, ...rest] = findEfforts(d, KEY, LATE);
  assert.equal(rest.length, 0);
  assert.equal(e.start, at(KEY, 18));
  assert.equal(e.end, at(KEY, 19, 15));
  assert.equal(e.avgHr, 140);
  assert.equal(e.maxHr, 140);
  // all of 18:00–18:30 and 18:30–19:00, half of 19:00–19:30 (which has none)
  assert.equal(e.steps, 1200);
  // the band's energy the same way: 200 + 200 + half of 200
  assert.equal(e.kcal, 500);
  assert.equal(e.guess, null);
});

test('half hours judged together: a training of work and rest counts, a short burst or a calm day does not', () => {
  const d = base();
  // resting 70 here (six lowest readings), maximum 184: the limit is 70 + 0.4 × 114 = 115.6, 116
  day(d, KEY, () => 70);
  assert.equal(effortLimit(d, KEY), 116);
  d.days[KEY].restingHr = 45;
  assert.equal(effortLimit(d, KEY), 101);
  delete d.days[KEY].restingHr;
  // 15 minutes at 150: a half hour around it averages 110, under the limit
  day(d, KEY, (i) => (i >= 100 && i < 103 ? 150 : 70));
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
  // a CrossFit-like hour: work and rest, more than half the readings above the limit, the mean above it
  const crossfit = [95, 142, 115, 87, 93, 111, 121, 71, 80, 103, 115, 116, 99, 104, 115, 113, 105, 95, 111, 137, 109, 116, 102, 98];
  d.days[KEY] = undefined;
  day(d, KEY, (i) => (i >= 216 && i < 240 ? crossfit[i - 216] : 65));
  d.days[KEY].restingHr = 42;
  const [e, ...rest] = findEfforts(d, KEY, LATE);
  assert.equal(rest.length, 0);
  assert.equal(e.start, at(KEY, 18, 5)); // the first reading at the limit (142) inside the first half hour that counts
  assert.ok(e.end - e.start >= 90 * 60_000);
  // the same readings 20 bpm lower: nothing
  day(d, KEY, (i) => (i >= 216 && i < 240 ? crossfit[i - 216] - 20 : 65));
  d.days[KEY].restingHr = 42;
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
  // 25 minutes of effort only: shorter than half an hour
  day(d, KEY, (i) => (i >= 100 && i < 105 ? 150 : 70));
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
});

test('readings left out in hard exercise: every second one is enough, one in three is not', () => {
  const d = base();
  // a CrossFit hour of a band that gives only the heart rates it is sure of
  const every = (n) => (i) => (i >= 216 && i < 228 ? (i % n ? 0 : 135) : i >= 200 && i < 240 ? 0 : 70);
  day(d, KEY, every(2));
  d.days[KEY].restingHr = 42;
  const [e, ...rest] = findEfforts(d, KEY, LATE);
  assert.equal(rest.length, 0);
  assert.equal(e.start, at(KEY, 18));
  assert.equal(e.avgHr, 135);
  day(d, KEY, every(3));
  d.days[KEY].restingHr = 42;
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
});

test('a workout, a detected walk or a night already explains the heart rate', () => {
  const d = base();
  day(d, KEY, hockeyHr);
  d.workouts = [{ ...workout(at(KEY, 18, 10), 30, 252), detected: true }];
  // 18:00–18:10 and 18:40–19:15 are left: only the second is long enough
  const found = findEfforts(d, KEY, LATE);
  assert.equal(found.length, 1);
  assert.equal(found[0].start, at(KEY, 18, 40));
  d.workouts = [];
  d.sleep = [{ start: at(KEY, 17, 30), end: at(KEY, 20), stages: '', nap: false }];
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
});

test('not while it is still going on, nor after "no" or after deleting its workout', () => {
  const d = base();
  day(d, KEY, hockeyHr);
  assert.deepEqual(findEfforts(d, KEY, at(KEY, 19, 20)), []);
  assert.equal(findEfforts(d, KEY, at(KEY, 19, 35)).length, 1);
  d.dismissed = [{ start: at(KEY, 18), end: at(KEY, 19, 15) }];
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
  d.dismissed = [];
  d.removed = [at(KEY, 18)];
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
});

test('the guess: the owner\'s own workouts near that time, the same weekday counting most', () => {
  const tuesday = addDays(KEY, -7);
  const monday = addDays(KEY, -8);
  const ws = [
    workout(at(tuesday, 18, 30), 60, 101), // hockey last Tuesday at 18:30
    workout(at(monday, 18), 60, 13), workout(at(addDays(KEY, -9), 18), 60, 13), // fitness on two other days
    { ...workout(at(addDays(KEY, -2), 18), 60, 252), detected: true }, // the band's walk: no say
    workout(at(addDays(KEY, -3), 8), 60, 1), // a morning run: too far from 18:00
  ];
  assert.equal(guessSport(ws, at(KEY, 18)), 101);
  // 3 for the Tuesday against 2 for the two other days; without the Tuesday it is fitness
  assert.equal(guessSport(ws.slice(1), at(KEY, 18)), 13);
  // older than 8 weeks, or the same evening: nothing
  assert.equal(guessSport([workout(at(addDays(KEY, -60), 18), 60, 101), workout(at(KEY, 20), 60, 101)], at(KEY, 18)), null);
  // a later Tuesday answered first counts as well
  assert.equal(guessSport([workout(at(addDays(KEY, 7), 18), 60, 101)], at(KEY, 18)), 101);
  // around midnight the clock wraps
  assert.equal(guessSport([workout(at(addDays(KEY, -7), 23, 40), 60, 14)], at(KEY, 0, 30)), 14);

  const d = base();
  day(d, KEY, hockeyHr);
  d.workouts = ws;
  assert.equal(findEfforts(d, KEY, LATE)[0].guess, 101);
  assert.deepEqual(ownSports(ws, LATE), [13, 1, 101]);
});

test('a named effort becomes a workout with its own readings, and the strain counts it once', () => {
  const d = base();
  day(d, KEY, hockeyHr, () => 0, () => 60);
  const before = strainOf(d, KEY);
  const [e] = findEfforts(d, KEY, LATE);
  const w = effortWorkout(d, e, 101);
  assert.equal(w.type, 101);
  assert.equal(w.seconds, 75 * 60);
  assert.equal(w.hr.length, 15);
  assert.ok(w.hr.every((v) => v === 140));
  assert.equal(w.fromHeartRate, true);
  assert.equal(w.kcal, 150);
  assert.equal(w.zones.reduce((a, b) => a + b, 0), 75);
  d.workouts = [w];
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
  assert.deepEqual(strainOf(d, KEY).zoneMinutes, before.zoneMinutes);
});

test('the copied text: a day\'s readings packed, its workouts, sleep, answers and what is asked about', () => {
  const d = base();
  day(d, KEY, (i) => (i < 2 ? 0 : hockeyHr(i)), (i) => (i === 36 ? 900 : 0));
  d.workouts = [{ ...workout(at(KEY, 7, 30), 20, 252), detected: true }];
  d.sleep = [{ start: at(KEY, 0, 30), end: at(KEY, 6, 30), stages: `aa${'l'.repeat(300)}${'d'.repeat(58)}`, nap: false }];
  d.band.timing.hr = 5;
  const text = heartRateText(d, KEY, LATE, { version: '0.5.18', sport: (x) => `sport ${x}` }, 2);
  const lines = text.split('\n');
  assert.match(lines[0], /^MOOP 0\.5\.18 · last 2 days · age 35 · max 184 · effort from 116 bpm · band's heart rate setting 5/);
  assert.ok(text.includes(`## ${addDays(KEY, -1)}\nno data`));
  assert.ok(text.includes('hr: _2,70,70,'));
  assert.ok(text.includes('steps: _36,900,_11'));
  assert.ok(text.includes('workouts: 07:30–07:50 sport 252 (band detected)'));
  assert.ok(text.includes('sleep: 00:30–06:30\n'));
  assert.ok(text.includes('asked about: 18:00–19:15 avg 140 max 140'));
  assert.ok(!/[0-9A-F]{2}:[0-9A-F]{2}:[0-9A-F]{2}/.test(text), 'no band address');
  assert.ok(!text.includes('arm movement'));
  const moves = { from: at(KEY, 5, 57), marks: `..3+${'_'.repeat(119)}.` };
  assert.ok(!/arm movement|firmware/.test(heartRateText({ ...d, moves }, KEY, LATE, { version: '', sport: String }, 1)), 'not for the AI assistant');
  const moved = heartRateText({ ...d, moves }, KEY, LATE, { version: '0.5.55', sport: String, band: true }, 1);
  assert.ok(moved.includes('sleep: 00:30–06:30 [a2 l300 d58]'));
  const day0 = Number(KEY.slice(8));
  assert.ok(moved.endsWith(`_ not worn\n${day0}. 05 ${'_'.repeat(57)}..3\n${day0}. 06 +${'_'.repeat(59)}\n${day0}. 08 .`));
});

test('the copied text: how the battery runs down and whether the firmware sleeps deeply', () => {
  const d = base();
  const y = addDays(KEY, -1);
  d.band.batteryLog = [{ at: at(y, 21, 50), percent: 152, mv: 3950 }, { at: at(KEY, 7, 5), percent: 44, mv: null }];
  const text = () => heartRateText(d, KEY, LATE, { version: '0.5.59', sport: String, band: true }, 1);
  assert.ok(text().endsWith(`## battery, over 100 % while charging\n${y}: 21:50 152% 3950mV\n${KEY}: 07:05 44%`));
  d.band.power = { at: LATE - 5 * 60_000, deep: true, fails: 0, upS: 36_000, deepS: 27_000, wakes: 1234 };
  assert.ok(text().endsWith('\ndeep sleep on, 7.5 h of the 10.0 h since its start, woke 1234×, failures 0 (5 min ago)'));
  d.band.power = { at: LATE - 60_000, deep: false, fails: null, upS: null, deepS: null, wakes: null };
  assert.ok(text().endsWith('\ndeep sleep off (1 min ago)'), 'before 0.7.13');
  d.band.restarts = [{ at: at(y, 21), firmware: 'A', reason: 0, pc: 0 }, { at: at(KEY, 6, 5), firmware: 'B', reason: 2, pc: 0x1234, notes: ['00', '0a'] }];
  assert.ok(text().endsWith(`\nstarts: ${y} 21:00 A reason 0 at 0x0 · ${KEY} 06:05 B reason 2 at 0x1234 [00 0a]`));
  assert.ok(!/battery|deep sleep|starts/.test(heartRateText(d, KEY, LATE, { version: '', sport: String }, 1)), 'not for the AI assistant');
});

test('the owner sets how readily it asks', () => {
  const d = base();
  day(d, KEY, (i) => (i >= 216 && i < 222 ? 110 : 65));
  d.days[KEY].restingHr = 45;
  // middle: 45 + 0.4 × 140 = 101, but 30 minutes at 110 is just the shortest
  assert.equal(effortLimit(d, KEY), 101);
  assert.equal(findEfforts(d, KEY, LATE).length, 1);
  d.effortRules = { reserve: 50, minutes: 30 };
  assert.equal(effortLimit(d, KEY), 115);
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
  d.effortRules = { reserve: 30, minutes: 45 };
  assert.deepEqual(findEfforts(d, KEY, LATE), [], 'shorter than 45 minutes');
});

test('a workout added by hand takes the readings of its time, across midnight too; a band record keeps its times', async () => {
  const { saveManualWorkout, slotWorkout, timesEditable } = await import('./efforts.ts');
  const d = base();
  const next = addDays(KEY, 1);
  day(d, KEY, (i) => (i >= 282 ? 130 : 0), (i) => (i === 47 ? 600 : 0));
  day(d, next, (i) => (i < 3 ? 120 : 0), (i) => (i === 0 ? 300 : 0));
  // 23:30 to 00:15: six readings before midnight, three after
  const w = slotWorkout(d, 1001, at(KEY, 23, 30), at(next, 0, 15));
  assert.equal(w.hr.length, 9);
  assert.equal(w.avgHr, 127);
  assert.equal(w.steps, 600 + 150);
  assert.equal(w.seconds, 45 * 60);
  let e = saveManualWorkout(d, null, 1001, at(KEY, 23, 30), at(next, 0, 15));
  const added = e.workouts[0];
  assert.equal(added.manual, true);
  assert.ok(timesEditable(added));
  // moved by ten minutes: the old one goes
  e = saveManualWorkout(e, added, 1002, at(KEY, 23, 40), at(next, 0, 15));
  assert.equal(e.workouts.length, 1);
  assert.equal(e.workouts[0].start, at(KEY, 23, 40));
  assert.equal(e.workouts[0].type, 1002);
  // a band record: only the sport changes
  const band = { start: at(KEY, 8), end: at(KEY, 9), seconds: 3600, type: 1, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: [100] };
  e.workouts.push(band);
  e = saveManualWorkout(e, band, 1004, at(KEY, 10), at(KEY, 11));
  const kept = e.workouts.find((x) => x.type === 1004);
  assert.equal(kept.start, at(KEY, 8));
  assert.ok(!timesEditable(kept));
});

test('energy from heart rate when the band gives none per half-hour (the WOWME Vital)', async () => {
  const { heartRateKcal, refreshEnergy, slotWorkout } = await import('./efforts.ts');
  // the owner: a man of 34, 77 kg; CrossFit at an average 107 bpm for 105 minutes: about 8.3 kcal a minute
  assert.equal(Math.round(heartRateKcal([107], 105, { weightKg: 77, male: true }, 34)), 868);
  assert.equal(heartRateKcal([], 60, { weightKg: 77, male: true }, 34), 0);
  assert.equal(heartRateKcal([40], 60, { weightKg: 50, male: false }, 20), 0, 'never below 0');
  const d = base();
  day(d, KEY, (i) => (i >= 216 && i < 228 ? 140 : 70));
  const w = slotWorkout(d, 1001, at(KEY, 18), at(KEY, 19));
  assert.ok(w.kcal > 500 && w.kcal < 900, `${w.kcal} kcal for an hour at 140`);
  // a hand-made workout saved with 0 kcal by 0.5.19–0.5.21 gets its energy back
  d.workouts = [{ ...w, kcal: 0, manual: true }, { ...w, start: at(KEY, 6), end: at(KEY, 7), kcal: 0 }];
  const fixed = refreshEnergy(d);
  assert.equal(fixed.workouts[0].kcal, w.kcal);
  assert.equal(fixed.workouts[1].kcal, 0, 'a band record keeps what the band said');
});

test('a recognised walk at a training heart rate is asked about, and naming it renames that record', async () => {
  const { setWorkoutSport } = await import('./model.ts');
  const d = base();
  day(d, KEY, () => 65);
  d.days[KEY].restingHr = 45; // limit 101
  const walk = (start, avgHr) => ({ ...workout(start, 20, 252), detected: true, avgHr, hr: [avgHr] });
  d.workouts = [walk(at(KEY, 2), 147), walk(at(KEY, 9), 105)];
  const found = findEfforts(d, KEY, LATE);
  // the 147 one (limit 101 + 15 = 116 and more); the brisk walk at 105 is a walk
  assert.equal(found.length, 1);
  assert.equal(found[0].workoutStart, at(KEY, 2));
  assert.equal(found[0].avgHr, 147);
  // named CrossFit: the record changes its sport, and the question is gone
  const named = { ...d, workouts: setWorkoutSport(d, at(KEY, 2), 1001).workouts };
  assert.equal(named.workouts[0].type, 1001);
  assert.deepEqual(findEfforts(named, KEY, LATE), []);
  // "not a workout" keeps it a walk and stops the question
  assert.deepEqual(findEfforts({ ...d, dismissed: [{ start: at(KEY, 2), end: at(KEY, 2, 20) }] }, KEY, LATE), []);
});

/** A tournament 9:00–13:00: steps in every half-hour, and of the heart rate every fourth reading, wrong (60 bpm). */
const tournament = (d, reading = 60) => day(d, KEY, (i) => (i >= 108 && i < 156 ? (i % 4 ? 0 : reading) : 65), (i) => (i >= 18 && i < 26 ? 800 : 100));

test('hours of movement whose heart rate the band could not take are asked about, with the energy from the steps', () => {
  const d = base();
  Object.assign(d.profile, { weightKg: 80, strideCm: 75 });
  tournament(d);
  // a short walk the band recognised inside does not explain them
  d.workouts = [{ ...workout(at(KEY, 10), 15, 252), detected: true }];
  const [e, ...rest] = findEfforts(d, KEY, LATE);
  assert.equal(rest.length, 0);
  // 6400 steps are 4.8 km: 0.5 × 80 × 4.8, and 80 an hour for 4 hours
  assert.deepEqual(e, { start: at(KEY, 9), end: at(KEY, 13), avgHr: null, maxHr: null, steps: 6400, kcal: 512, guess: null });
  const w = effortWorkout(d, e, 101);
  assert.equal(w.avgHr, null);
  assert.equal(w.kcal, 512);
  assert.ok(w.hr.length === 48 && !w.hr.some(Boolean) && !w.zones.some(Boolean));
  assert.ok(heartRateText(d, KEY, LATE, { version: '', sport: String }, 1).includes('asked about: 09:00–13:00 6400 steps, no heart rate'));
  d.workouts.push(w);
  assert.deepEqual(findEfforts(d, KEY, LATE), [], 'named');
});

/** A swim: the band off 14:07–15:21, "worn" by its own word until 14:41, no heart rate in between. */
const swim = (d, { off = '.'.repeat(34) + '_'.repeat(40), after = '+'.repeat(39) } = {}) => {
  day(d, KEY, (i) => (i >= 169 && i < 184 ? 0 : 65), () => 300);
  d.moves = { from: at(KEY, 12), marks: '+'.repeat(127) + off + after };
  return d;
};

test('time without the band is asked about from the moment it was taken off, and has no heart rate, steps or energy', () => {
  const d = swim(base());
  const [e, ...rest] = findEfforts(d, KEY, LATE);
  assert.equal(rest.length, 0);
  assert.deepEqual(e, { start: at(KEY, 14, 7), end: at(KEY, 15, 21), avgHr: null, maxHr: null, steps: 0, kcal: 0, guess: null, off: true });
  assert.deepEqual(findEfforts(d, '2026-12-14', LATE), [], 'only on its own day');
  assert.ok(heartRateText(d, KEY, LATE, { version: '', sport: String }, 1).includes('asked about: 14:07–15:21 band off'));
  const w = effortWorkout(d, e, 7);
  assert.ok(w.type === 7 && w.steps === 0 && w.kcal === 0 && w.avgHr === null && !w.hr.some(Boolean));
  assert.deepEqual(findEfforts({ ...d, workouts: [w] }, KEY, LATE), [], 'named');
  assert.deepEqual(findEfforts({ ...d, dismissed: [{ start: e.start, end: e.end }] }, KEY, LATE), [], 'answered');
});

test('time without the band is not asked about when short, long, charging, not over yet, or the heart rate says it was worn', () => {
  const found = (o) => findEfforts(swim(base(), o), KEY, LATE).length;
  assert.equal(found({ off: '+'.repeat(54) + '_'.repeat(20) }), 0, 'a shower');
  assert.equal(found({ off: '_'.repeat(241) }), 0, 'most of a day');
  assert.equal(found({ off: 'c' + '_'.repeat(73) }), 0, 'after charging');
  assert.equal(found({ off: '_'.repeat(73) + 'c' }), 0, 'before charging');
  assert.equal(found({ after: '' }), 0, 'still off');
  const d = swim(base());
  d.days[KEY].hr[178] = 60;
  assert.deepEqual(findEfforts(d, KEY, LATE), []);
  const night = swim(base());
  night.moves.from = at(KEY, 21);
  assert.deepEqual(findEfforts(night, KEY, LATE), []);
});

test('movement is not asked about when the heart rate explains it, it is short, still going on or answered', () => {
  const d = base();
  tournament(d);
  const found = (now = LATE) => findEfforts(d, KEY, now).length;
  assert.equal(found(at(KEY, 13, 20)), 0, 'the next half-hour may go on');
  assert.equal(found(at(KEY, 13, 30)), 1);
  d.dismissed = [{ start: at(KEY, 9), end: at(KEY, 13) }];
  assert.equal(found(), 0);
  d.dismissed = [];
  d.workouts = [{ ...workout(at(KEY, 9, 10), 200, 252), detected: true }];
  assert.equal(found(), 0, 'a long walk the band recognised');
  d.workouts = [];
  d.days[KEY].steps[21] = 200;
  assert.equal(found(), 0, 'no five half-hours in a row');
  // a calm walk with its heart rate measured
  day(d, KEY, () => 90, (i) => (i >= 18 && i < 26 ? 800 : 100));
  d.days[KEY].restingHr = 50;
  assert.equal(found(), 0);
});

test('few readings at the heart rate of an effort are kept, and so are those of a time without steps', () => {
  const d = base();
  tournament(d, 150);
  assert.equal(slotWorkout(d, 1, at(KEY, 9), at(KEY, 13)).avgHr, 150);
  tournament(d);
  d.days[KEY].steps = slots(48, () => 100);
  assert.equal(slotWorkout(d, 1, at(KEY, 9), at(KEY, 13)).avgHr, 60);
});

test('the copied text: a few recordings of the last day, only in the owner\'s own export', () => {
  const d = base();
  day(d, KEY, () => 70);
  const now = at(KEY, 22);
  d.recordings = Array.from({ length: 10 }, (_, i) => ({ at: now - (30 - i * 3) * 3_600_000, data: `r${i}==` }));
  const text = (band) => heartRateText(d, KEY, now, { version: '', sport: String, band }, 1);
  assert.deepEqual(text(true).split('(base64), ')[1].split('\n').map((l) => l.split(' ').at(-1)), ['7', 'r3==', 'r5==', 'r7==', 'r9==']);
  assert.ok(!text(false).includes('=='));
});
