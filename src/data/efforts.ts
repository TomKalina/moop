// Stretches of raised heart rate that no workout or sleep explains, and a guess what they were. The band finds walks and runs
// itself; a hockey match, a gym hour or a bike ride without a started workout only shows as a raised heart rate. The app asks
// about them; it never files one by itself. Pure, so efforts.test.mjs runs it under node.
import { addDays, type BandInfo, type Data, dayEnd, dayKey, dayStart, type Moves, slotAt, slotOfTime, type Workout } from './model.ts';
import { hrMax, hrZones } from './scores.ts';
import { readingMinutes } from './strain.ts';

const SLOT = 300_000;
/**
 * A reading counts as effort from the resting heart rate plus this share of the reserve (the maximum, hrMax, minus resting): 40 %,
 * the lower edge of moderate effort (Karvonen). For a resting 42 and a maximum 186 that is 100 bpm.
 */
export const DEFAULT_RULES = { reserve: 40, minutes: 30 };
/** Half an hour of readings is judged together: a training of work and rest gives readings on both sides of the limit. */
const WINDOW = 6;
/** How far above the effort limit a recognised walk's heart rate must be to ask whether it was a training. */
const WALK_MARGIN = 15;
/** The band's own guesses (running, walking, activity) say nothing about what the owner does. */
const DETECTED = new Set([251, 252, 255]);

/** `workoutStart`: an activity the band recognised (a walk, a run) whose heart rate says it was more; naming it renames that record. */
export type Effort = { start: number; end: number; avgHr: number; maxHr: number; steps: number; kcal: number; guess: number | null; workoutStart?: number };

const ageOn = (data: Pick<Data, 'profile'>, key: string) => Number(key.slice(0, 4)) - data.profile.birthYear;
const overlaps = (a: { start: number; end: number }, start: number, end: number) => a.start < end && a.end > start;

/** The day's resting heart rate: the band's own, else the mean of its six lowest readings, else 60. */
export function restingOf(d: Pick<Data['days'][string], 'hr' | 'restingHr'>): number {
  if (d.restingHr) return d.restingHr;
  const low = d.hr.filter((v) => v >= 30).sort((x, y) => x - y).slice(0, 6);
  return low.length === 6 ? Math.round(low.reduce((n, v) => n + v, 0) / 6) : 60;
}

/** The heart rate from which a reading counts as effort on the day `key`. */
export function effortLimit(data: Pick<Data, 'days' | 'profile' | 'effortRules'>, key: string): number {
  const max = hrMax(ageOn(data, key));
  const d = data.days[key];
  const rest = d ? restingOf(d) : 60;
  return Math.round(rest + ((data.effortRules ?? DEFAULT_RULES).reserve / 100) * (max - rest));
}

/**
 * The unexplained efforts of the day `key`, oldest first: every half hour (six readings) whose mean is at the effort limit or
 * above, with at least half of its readings taken and half of those there, outside workouts and sleep; overlapping half hours
 * joined, the ends trimmed to a reading at the limit, at least 30 minutes long. An effort still going on (its last reading within
 * 15 minutes of `now`) is left for later, and so is one the owner answered with "no" or whose workout they deleted.
 */
export function findEfforts(data: Pick<Data, 'days' | 'sleep' | 'workouts' | 'profile' | 'removed' | 'dismissed' | 'effortRules'> & Partial<Pick<Data, 'band'>>, key: string, now: number): Effort[] {
  const d = data.days[key];
  if (!d) return [];
  const to = dayEnd(key);
  const limit = effortLimit(data, key);
  // a half hour needs half of the readings the band takes in it: 3 of 6 every 5 minutes, 2 of 3 every 10, 1 every 30. A band that
  // gives a heart rate only when it is sure of it leaves some out in hard exercise, a third of them with the arms at work
  const need = Math.max(1, Math.ceil((WINDOW * 5) / readingMinutes(data.band) / 2));
  const busy = d.hr.map((_, i) => {
    const t = slotAt(key, i);
    return data.workouts.some((w) => overlaps(w, t, t + SLOT)) || data.sleep.some((s) => overlaps(s, t, t + SLOT));
  });
  const marked = d.hr.map(() => false);
  for (let i = 0; i + WINDOW <= d.hr.length; i++) {
    const slots = Array.from({ length: WINDOW }, (_, k) => i + k);
    if (slots.some((j) => busy[j])) continue;
    const values = slots.map((j) => d.hr[j]).filter((v) => v > 0);
    if (values.length < need) continue;
    const mean = values.reduce((n, v) => n + v, 0) / values.length;
    if (mean >= limit && values.filter((v) => v >= limit).length * 2 >= values.length) for (const j of slots) marked[j] = true;
  }
  const runs: [number, number][] = [];
  for (let i = 0; i < marked.length; i++) {
    if (!marked[i]) continue;
    let j = i;
    while (j + 1 < marked.length && marked[j + 1]) j++;
    // the ends at a reading at the limit
    let a = i;
    let b = j;
    while (a < b && !(d.hr[a] >= limit)) a++;
    while (b > a && !(d.hr[b] >= limit)) b--;
    runs.push([a, b]);
    i = j;
  }
  const out: Effort[] = [];
  // a walk or run the band recognised, at a heart rate well above the effort limit: most likely a training it took for walking
  for (const w of data.workouts) {
    if (!w.detected || !DETECTED.has(w.type) || w.start < dayStart(key) || w.start >= to || w.end > now - 15 * 60_000) continue;
    const hr = w.avgHr ?? (w.hr.some(Boolean) ? Math.round(w.hr.filter(Boolean).reduce((n, v) => n + v, 0) / w.hr.filter(Boolean).length) : null);
    if (hr === null || hr < limit + WALK_MARGIN) continue;
    if (data.dismissed?.some((x) => overlaps(x, w.start, w.end))) continue;
    out.push({ start: w.start, end: w.end, avgHr: hr, maxHr: Math.max(hr, ...w.hr), steps: w.steps, kcal: w.kcal, guess: guessSport(data.workouts, w.start), workoutStart: w.start });
  }
  for (const [a, b] of runs) {
    const start = slotAt(key, a);
    const end = slotAt(key, b + 1);
    if (end - start < (data.effortRules ?? DEFAULT_RULES).minutes * 60_000 || end > now - 15 * 60_000) continue;
    if (data.removed?.includes(start) || data.dismissed?.some((x) => overlaps(x, start, end))) continue;
    const values = d.hr.slice(a, b + 1).filter((v) => v > 0);
    out.push({
      start, end,
      avgHr: Math.round(values.reduce((n, v) => n + v, 0) / values.length),
      maxHr: Math.max(...values),
      steps: Math.round(halfHourShare(d.steps, key, start, end)),
      kcal: Math.round(halfHourShare(d.kcal, key, start, end)),
      guess: guessSport(data.workouts, start),
    });
  }
  return out.sort((x, y) => x.start - y.start);
}

/** A half-hourly value (steps, energy) of the half-hours an effort overlaps, each in the share of the half-hour it covers. */
function halfHourShare(values: readonly number[], key: string, start: number, end: number): number {
  let n = 0;
  values.forEach((s, i) => {
    const a = slotAt(key, i, 30);
    const b = slotAt(key, i + 1, 30);
    const cover = Math.min(end, b) - Math.max(start, a);
    if (s && cover > 0) n += (s * cover) / (b - a);
  });
  return n;
}

/** Minutes after midnight, local time. */
const minuteOfDay = (t: number) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };

/**
 * What the owner most likely did at `start`, from their own workouts within 8 weeks before or after (a day is often answered
 * later than the next one): the same weekday within 90 minutes of the time counts three times, any other day within 90 minutes
 * once. Workouts of the same few hours do not count. Null when nothing comes near.
 */
export function guessSport(workouts: readonly Workout[], start: number): number | null {
  const score = new Map<number, number>();
  const day = new Date(start).getDay();
  for (const w of workouts) {
    const apart = Math.abs(start - w.start);
    if (DETECTED.has(w.type) || apart < 6 * 3_600_000 || apart > 56 * 86_400_000) continue;
    const gap = Math.abs(minuteOfDay(w.start) - minuteOfDay(start));
    if (Math.min(gap, 1440 - gap) > 90) continue;
    score.set(w.type, (score.get(w.type) ?? 0) + (new Date(w.start).getDay() === day ? 3 : 1));
  }
  let best: number | null = null;
  for (const [type, s] of score) if (best === null || s > score.get(best)! || (s === score.get(best) && type < best)) best = type;
  return best;
}

/** The owner's own sports, most used first (the band's guesses left out), for the choice "something else". */
export function ownSports(workouts: readonly Workout[], now: number, count = 6): number[] {
  const n = new Map<number, number>();
  for (const w of workouts) if (!DETECTED.has(w.type) && now - w.start < 120 * 86_400_000) n.set(w.type, (n.get(w.type) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, count).map(([type]) => type);
}

/** The workout an effort becomes once the owner says what it was: its heart rate readings, zones and steps. */
export function effortWorkout(data: Pick<Data, 'days' | 'profile'>, e: Effort, type: number): Workout {
  return { ...slotWorkout(data, type, e.start, e.end), fromHeartRate: true };
}

/**
 * A workout made from the band's all-day readings between `start` and `end` (across midnight too): its 5-minute heart rates
 * (0 where there was none), zones, average, and the steps and energy of the half-hours it covers. For one the owner adds or
 * moves by hand, and for a named effort.
 */
export function slotWorkout(data: Pick<Data, 'days' | 'profile'> & Partial<Pick<Data, 'band'>>, type: number, start: number, end: number): Workout {
  const hr: number[] = [];
  let steps = 0;
  let kcal = 0;
  for (let key = dayKey(start); dayStart(key) < end; key = addDays(key, 1)) {
    const d = data.days[key];
    const from = dayStart(key);
    const a = Math.max(start, from);
    const b = Math.min(end, dayEnd(key));
    if (b <= a) continue;
    for (let i = slotOfTime(a); slotAt(key, i) < b; i++) hr.push(d?.hr[i] ?? 0);
    if (d) { steps += halfHourShare(d.steps, key, a, b); kcal += halfHourShare(d.kcal, key, a, b); }
  }
  const real = hr.filter((v) => v > 0);
  // the band's energy per half-hour where it gives one (the WOWME Vital does not), else from the heart rate
  if (!kcal) kcal = heartRateKcal(real, (end - start) / 60_000, data.profile, ageOn(data, dayKey(start)));
  return {
    start, end, seconds: Math.round((end - start) / 1000), type,
    steps: Math.round(steps), distanceM: 0, kcal: Math.round(kcal), goalType: 0xff, goalValue: 0,
    hr, zones: hrZones(real, ageOn(data, dayKey(start)), readingMinutes(data.band)), avgHr: real.length ? Math.round(real.reduce((n, v) => n + v, 0) / real.length) : null,
  };
}

/**
 * Energy from heart rate (Keytel et al. 2005, J Sports Sci 23:289): kcal a minute from the mean of the readings, weight, age and
 * sex, times the minutes. Never below 0; nothing without readings.
 */
export function heartRateKcal(readings: readonly number[], minutes: number, p: Pick<Data['profile'], 'weightKg' | 'male'>, age: number): number {
  if (!readings.length || minutes <= 0) return 0;
  const hr = readings.reduce((n, v) => n + v, 0) / readings.length;
  const kj = p.male ? -55.0969 + 0.6309 * hr + 0.1988 * p.weightKg + 0.2017 * age : -20.4022 + 0.4472 * hr - 0.1263 * p.weightKg + 0.074 * age;
  return Math.max(0, kj / 4.184) * minutes;
}

/** Workouts added by hand or named before energy came from heart rate: their 0 kcal worked out again. */
export function refreshEnergy(data: Data): Data {
  if (!data.workouts.some((w) => (w.manual || w.fromHeartRate) && !w.kcal)) return data;
  return { ...data, workouts: data.workouts.map((w) => ((w.manual || w.fromHeartRate) && !w.kcal ? { ...w, kcal: slotWorkout(data, w.type, w.start, w.end).kcal } : w)) };
}

/** Whether a record's times can be changed: not for one the band keeps, since the next reading would bring it back as it was. */
export const timesEditable = (w: Workout) => !!(w.manual || w.fromHeartRate);

/**
 * A workout the owner added (`old` null) or moved: rebuilt from the readings of its new times. The old record goes; a band's own
 * record keeps its times.
 */
export function saveManualWorkout(data: Data, old: Workout | null, type: number, start: number, end: number): Data {
  if (old && !timesEditable(old)) return { ...data, workouts: data.workouts.map((w) => (w === old ? { ...w, type } : w)) };
  const rest = data.workouts.filter((x) => x !== old);
  // workouts are told apart by their start: a second one at the same minute (a band record) stays, the new one moves a second
  let at = start;
  while (rest.some((x) => x.start === at)) at += 1000;
  const w: Workout = { ...slotWorkout(data, type, at, end), ...(old?.fromHeartRate ? { fromHeartRate: true } : { manual: true }) };
  return { ...data, workouts: [...rest, w].sort((a, b) => a.start - b.start) };
}

const hhmm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** Readings as text, a run of empty ones as `_n`: 288 heart rates fit in about a line. */
const packed = (values: readonly number[]) => {
  const out: string[] = [];
  let empty = 0;
  for (const v of values) {
    if (v > 0) { if (empty) out.push(`_${empty}`); empty = 0; out.push(String(Math.round(v))); } else empty++;
  }
  if (empty) out.push(`_${empty}`);
  return out.join(',');
};

/** A night's stages by the minute, run-length coded: `a12 l30 d20 r15` (awake, light, deep, REM). */
const stageText = (stages: string) => (stages.match(/(.)\1*/g) ?? []).map((run) => `${run[0]}${run.length}`).join(' ');

/**
 * The last `days` days of heart rate, steps, sleep and workouts as plain text, for the owner to paste where they like (to have
 * the effort rules checked against real days). No name, no band address, nothing the band did not measure. `band`: with the band's
 * firmware, the nights' stages and the arm's movement by the minute, which only the owner's own export has, never the AI assistant's context.
 */
export function heartRateText(data: Pick<Data, 'days' | 'sleep' | 'workouts' | 'profile' | 'removed' | 'dismissed' | 'band' | 'effortRules' | 'moves'>, today: string, now: number,
  meta: { version: string; sport: (type: number) => string; workouts?: boolean; band?: boolean }, days = 7): string {
  const withWorkouts = meta.workouts ?? true;
  const age = ageOn(data, today);
  const lines = [
    `MOOP ${meta.version} · last ${days} days · age ${age} · max ${hrMax(age)} · effort from ${effortLimit(data, today)} bpm · band's heart rate setting ${data.band.timing.hr ?? '?'}${meta.band ? ` · firmware ${data.band.firmware ?? '?'}` : ''}`,
    'hr, hrv: 288 readings a day, one per 5 minutes from 00:00; steps: 48 half-hours; _n = n slots without a value',
  ];
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(today, -i);
    const d = data.days[key];
    const from = dayStart(key);
    const to = dayEnd(key);
    lines.push('', `## ${key}`);
    if (!d) { lines.push('no data'); continue; }
    lines.push(`hr: ${packed(d.hr)}`, `hrv: ${packed(d.hrv)}`, `steps: ${packed(d.steps)}`);
    const ws = data.workouts.filter((w) => w.start < to && w.end > from);
    if (withWorkouts) lines.push(`workouts: ${ws.length ? ws.map((w) => `${hhmm(w.start)}–${hhmm(w.end)} ${meta.sport(w.type)} (${w.detected ? 'band detected' : w.fromHeartRate ? 'named from heart rate' : 'band workout'})`).join(' · ') : 'none'}`);
    const sl = data.sleep.filter((x) => x.start < to && x.end > from);
    lines.push(`sleep: ${sl.length ? sl.map((x) => `${hhmm(x.start)}–${hhmm(x.end)}${x.nap ? ' nap' : meta.band && x.end <= to ? ` [${stageText(x.stages)}]` : ''}`).join(' · ') : 'none'}`);
    const no = (data.dismissed ?? []).filter((x) => x.start < to && x.end > from);
    if (no.length) lines.push(`answered "not a workout": ${no.map((x) => `${hhmm(x.start)}–${hhmm(x.end)}`).join(' · ')}`);
    const asked = findEfforts(data, key, now);
    lines.push(`asked about: ${asked.length ? asked.map((e) => `${hhmm(e.start)}–${hhmm(e.end)} avg ${e.avgHr} max ${e.maxHr}${e.guess !== null && withWorkouts ? ` guess ${meta.sport(e.guess)}` : ''}`).join(' · ') : 'none'}`);
  }
  if (meta.band) lines.push(...batteryText(data.band, now));
  if (meta.band && data.moves) lines.push(...movesText(data.moves));
  return lines.join('\n');
}

/** The battery's readings, a day a line, and how the firmware saves it. */
function batteryText({ batteryLog = [], power }: BandInfo, now: number): string[] {
  const lines: string[] = [];
  const byDay = new Map<string, string[]>();
  for (const r of batteryLog) {
    const key = dayKey(r.at);
    byDay.set(key, [...(byDay.get(key) ?? []), `${hhmm(r.at)} ${r.percent}%${r.mv ? ` ${r.mv}mV` : ''}`]);
  }
  if (byDay.size) lines.push('', '## battery, over 100 % while charging');
  for (const [key, readings] of byDay) lines.push(`${key}: ${readings.join(' · ')}`);
  if (power) {
    const hours = (s: number) => `${(s / 3600).toFixed(1)} h`;
    const how = power.upS === null || power.deepS === null ? '' : `, ${hours(power.deepS)} of the ${hours(power.upS)} since its start, woke ${power.wakes}×, failures ${power.fails}`;
    lines.push(`deep sleep ${power.deep ? 'on' : 'off'}${how} (${Math.round((now - power.at) / 60_000)} min ago)`);
  }
  return lines;
}

/** The recorded minutes, an hour a line; hours without a recorded minute are left out. */
function movesText({ from, marks }: Moves): string[] {
  const lines = ['', '## arm movement, a character a minute: . still, 1-9 turned by tens of degrees, + steps, c charging, _ not worn'];
  let hour = '';
  for (let i = 0; i < marks.length; i++) {
    const at = new Date(from + i * 60_000);
    if (!hour) hour = '_'.repeat(at.getMinutes());
    hour += marks[i];
    if (at.getMinutes() < 59 && i < marks.length - 1) continue;
    if (/[^_]/.test(hour)) lines.push(`${at.getDate()}. ${String(at.getHours()).padStart(2, '0')} ${hour}`);
    hour = '';
  }
  return lines;
}
