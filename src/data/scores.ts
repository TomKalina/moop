// The numbers the screens show, computed on the device from what the band stored: the
// sleep score, the efficiency, the heart-rate zones and the stress levels. Pure, so scores.test.mjs runs it under node.
import { addDays, type Data, type Day, dayKey, dayStart, type Sleep, sleepDay, slotOfTime } from './model.ts';

export type StageMinutes = { awake: number; light: number; deep: number; rem: number; asleep: number };

export function stageMinutes(s: Pick<Sleep, 'stages'>): StageMinutes {
  const m = { awake: 0, light: 0, deep: 0, rem: 0, asleep: 0 };
  for (const ch of s.stages) {
    if (ch === 'a') m.awake++;
    else if (ch === 'l') m.light++;
    else if (ch === 'd') m.deep++;
    else if (ch === 'r') m.rem++;
  }
  m.asleep = m.light + m.deep + m.rem;
  return m;
}

/** Runs of one stage: `[stage, minutes]`. */
export function stageRuns(stages: string): [string, number][] {
  const out: [string, number][] = [];
  for (const ch of stages) {
    const last = out[out.length - 1];
    if (last && last[0] === ch) last[1]++;
    else out.push([ch, 1]);
  }
  return out;
}

/** Falling asleep between 18:00 and 10:00 makes a session part of a night, however short (a late, short night is still one). */
const nightStart = (s: Pick<Sleep, 'start'>) => { const h = new Date(s.start).getHours(); return h >= 18 || h < 10; };
/** A session the band calls a nap, or one under 3 hours that begins by day. */
export const isNap = (s: Sleep) => s.nap || (stageMinutes(s).asleep < 180 && !nightStart(s));
/** Pieces of one night: the band starts a new session after an hour awake, and a wake shorter than this joins them again. */
const JOIN_GAP = 3 * 3_600_000;

/**
 * The sleep filed under `key`: the night, and the rest as naps. The night is the group of night sessions (joined across wakes
 * under 3 hours, the wake kept as awake minutes) with the most sleep; a band session of an hour awake no longer cuts it in two.
 */
export function sleepOf(data: Pick<Data, 'sleep'>, key: string): { night: Sleep | null; naps: Sleep[] } {
  const all = data.sleep.filter((s) => sleepDay(s) === key);
  const pieces = all.filter((s) => !isNap(s)).sort((a, b) => a.start - b.start);
  const groups: Sleep[][] = [];
  for (const p of pieces) {
    const last = groups[groups.length - 1];
    if (last && p.start - last[last.length - 1].end <= JOIN_GAP) last.push(p);
    else groups.push([p]);
  }
  const asleep = (g: Sleep[]) => g.reduce((n, x) => n + stageMinutes(x).asleep, 0);
  const best = groups.sort((a, b) => asleep(b) - asleep(a))[0];
  if (!best) return { night: null, naps: all };
  const night: Sleep = best.length === 1 ? best[0] : {
    ...best.reduce((a, b) => (stageMinutes(b).asleep > stageMinutes(a).asleep ? b : a)),
    start: best[0].start,
    end: best[best.length - 1].end,
    nap: false,
    stages: best.map((x, i) => (i ? 'a'.repeat(Math.max(0, Math.round((x.start - best[i - 1].end) / 60_000))) : '') + x.stages).join(''),
  };
  return { night, naps: all.filter((s) => !best.includes(s)) };
}

/** When the night's sleep began: the session's start plus the awake minutes before the first sleep. */
export const fellAsleep = (s: Sleep) => { const runs = stageRuns(s.stages); return s.start + (runs[0]?.[0] === 'a' ? runs[0][1] : 0) * 60_000; };

export type SleepScore = { score: number; label: 'excellent' | 'good' | 'medium' | 'poor'; efficiency: number; latency: number; wakes: number };

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/**
 * MOOP's own sleep score, 0–100, from five parts:
 * - length, 40 points: minutes asleep in the night against the goal (naps are not part of the night's score);
 * - regularity, 20 points: falling asleep near the usual time (the median of the last week's nights): all within 30 minutes,
 *   nothing from 2 hours off;
 * - efficiency, 15 points: the share of the session spent asleep, from 80 % (nothing) to 95 % (all);
 * - deep and REM sleep, 15 points: their share of the sleep, from 30 % (nothing) to 55 % (all);
 * - continuity, 10 points: minutes awake between falling asleep and waking up, from 45 (nothing) to 5 or fewer (all).
 * Without a usual time (fewer than 3 earlier nights) the other four count for the whole. A day without a night has no score.
 * Our estimate, not the band's score and not a medical assessment.
 */
export function sleepScore(night: Sleep | null, naps: readonly Sleep[], goalHours = 8, usualStart: number | null = null): SleepScore | null {
  // naps are not part of the night's score: an afternoon nap must not raise the morning's number (they count in the sleep debt)
  void naps;
  const goal = goalHours * 60;
  const label = (score: number): SleepScore['label'] => (score >= 85 ? 'excellent' : score >= 70 ? 'good' : score >= 55 ? 'medium' : 'poor');
  if (!night) return null;
  const m = stageMinutes(night);
  const runs = stageRuns(night.stages);
  const latency = runs[0]?.[0] === 'a' ? runs[0][1] : 0;
  const inner = runs.slice(latency ? 1 : 0, runs[runs.length - 1]?.[0] === 'a' ? -1 : undefined);
  const wakes = inner.filter(([s]) => s === 'a').length;
  const awakeMin = inner.filter(([s]) => s === 'a').reduce((n, [, min]) => n + min, 0);
  const efficiency = m.asleep + m.awake ? Math.round((m.asleep / (m.asleep + m.awake)) * 100) : 0;
  const length = clamp(m.asleep / goal);
  const restful = m.asleep ? clamp(((m.deep + m.rem) / m.asleep - 0.3) / 0.25) : 0;
  const points = 40 * length + 15 * clamp((efficiency - 80) / 15) + 15 * restful + 10 * clamp(1 - (awakeMin - 5) / 40);
  let score: number;
  if (usualStart === null) score = Math.round((points * 100) / 80);
  else {
    const off = Math.abs(eveningMinutes(fellAsleep(night)) - usualStart);
    score = Math.round(points + 20 * clamp(1 - (off - 30) / 90));
  }
  return { score, label: label(score), efficiency, latency, wakes };
}

/** A time of falling asleep as minutes after noon of the evening before, so 23:30 and 0:30 are an hour apart, not 23. */
export const eveningMinutes = (t: number) => { const d = new Date(t); const m = d.getHours() * 60 + d.getMinutes(); return m < 12 * 60 ? m + 12 * 60 : m - 12 * 60; };

/** The usual time of falling asleep before the night of `key`: the median of up to 7 earlier nights (at least 3), else null. */
export function usualSleepStart(data: Pick<Data, 'sleep'>, key: string): number | null {
  const starts: number[] = [];
  for (let i = 1; i <= 14 && starts.length < 7; i++) {
    const n = sleepOf(data, addDays(key, -i)).night;
    if (n) starts.push(eveningMinutes(fellAsleep(n)));
  }
  if (starts.length < 3) return null;
  const s2 = [...starts].sort((a, b) => a - b);
  return s2.length % 2 ? s2[s2.length >> 1] : (s2[s2.length / 2 - 1] + s2[s2.length / 2]) / 2;
}

export function scoreOfDay(data: Pick<Data, 'sleep'> & Partial<Pick<Data, 'profile'>>, key: string): SleepScore | null {
  const { night, naps } = sleepOf(data, key);
  return sleepScore(night, naps, data.profile ? sleepGoalHours(Number(key.slice(0, 4)) - data.profile.birthYear) : 8, usualSleepStart(data, key));
}

/** The sleep goal for an age, in hours: inside the ranges commonly recommended for each age group. */
export const sleepGoalHours = (age: number) => (age <= 2 ? 12 : age <= 5 ? 11 : age <= 13 ? 10 : age <= 17 ? 9 : age <= 64 ? 8 : 7);

const readings = (xs: readonly number[]) => xs.filter((x) => x > 0);
const avg = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const stats = (xs: readonly number[]) => {
  const r = readings(xs);
  // whole numbers stay whole (heart rate, SpO2); tenths keep one decimal (skin temperature)
  const whole = r.every(Number.isInteger);
  return r.length ? { avg: whole ? Math.round(avg(r)) : Math.round(avg(r) * 10) / 10, min: Math.min(...r), max: Math.max(...r), last: r[r.length - 1], count: r.length } : null;
};

/** Minutes in the five zones of 220 − age: under 50 % is no zone, then 50, 60, 70, 80, 90 %. One reading stands for `minutesPerReading`. */
export function hrZones(hr: readonly number[], age: number, minutesPerReading = 5): number[] {
  const max = 220 - age;
  const zones = [0, 0, 0, 0, 0];
  for (const v of readings(hr)) {
    const share = v / max;
    if (share < 0.5) continue;
    zones[share < 0.6 ? 0 : share < 0.7 ? 1 : share < 0.8 ? 2 : share < 0.9 ? 3 : 4] += minutesPerReading;
  }
  return zones;
}

export type StressLevel = 'relaxed' | 'normal' | 'medium' | 'high';
export const stressLevel = (v: number): StressLevel => (v <= 30 ? 'relaxed' : v <= 60 ? 'normal' : v <= 80 ? 'medium' : 'high');
export function stressShares(stress: readonly number[]): Record<StressLevel, number> {
  const out = { relaxed: 0, normal: 0, medium: 0, high: 0 };
  for (const v of readings(stress)) out[stressLevel(v)]++;
  return out;
}

export type DaySummary = {
  steps: number;
  kcal: number;
  distanceM: number;
  activeMin: number;
  hr: ReturnType<typeof stats>;
  restingHr: number | null;
  hrv: ReturnType<typeof stats>;
  spo2: ReturnType<typeof stats>;
  stress: ReturnType<typeof stats>;
  temp: ReturnType<typeof stats>;
  strength: ReturnType<typeof stats>;
};


/**
 * The day's numbers. With `data.sleep` the resting heart rate comes from the night that ends on the day (its six lowest
 * readings), so a late or shifted night counts as it was; else from the readings before 7:00.
 */
export function summarize(data: Pick<Data, 'live' | 'profile'> & Partial<Pick<Data, 'sleep' | 'days'>>, d: Day | undefined, today: string): DaySummary {
  const empty: DaySummary = { steps: 0, kcal: 0, distanceM: 0, activeMin: 0, hr: null, restingHr: null, hrv: null, spo2: null, stress: null, temp: null, strength: null };
  if (!d) return empty;
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  const live = d.date === today && data.live && dayKey(data.live.at) === today ? data.live : null;
  const steps = Math.max(d.totals?.steps ?? 0, sum(d.steps), live?.steps ?? 0);
  const kcalSlots = Math.round(sum(d.kcal));
  const fromTotals = d.totals?.distance ?? 0;
  const hr = stats(d.hr);
  // without the band's own resting value: the night's six lowest readings
  const sleep = data.sleep && data.days ? sleepOf({ sleep: data.sleep }, d.date).night : null;
  const fromSleep = sleep ? lowestSix(sleepReadings({ days: data.days! }, sleep, 'hr')) : null;
  const night = readings(d.hr.slice(0, 84));
  return {
    steps,
    kcal: live?.kcal || kcalSlots || d.totals?.kcal || 0,
    distanceM: live?.distanceM || fromTotals || Math.round((steps * data.profile.strideCm) / 100),
    activeMin: sum(d.active),
    hr,
    restingHr: d.restingHr ?? fromSleep ?? lowestSix(night),
    hrv: stats(d.hrv),
    spo2: stats(d.spo2),
    stress: stats(d.stress),
    temp: stats(d.temp),
    strength: stats(d.strength),
  };
}

/** Half-hour averages of a day's 5-minute values (0 no reading), for the bar charts. */
export function halfHours(xs: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < 288; i += 6) {
    const r = readings(xs.slice(i, i + 6));
    out.push(r.length ? Math.round(avg(r) * 10) / 10 : 0);
  }
  return out;
}

/** The readings that fall into a sleep session (across midnight too). */
export function sleepReadings(data: Pick<Data, 'days'>, s: Sleep, kind: 'hr' | 'hrv' | 'spo2'): number[] {
  const values: number[] = [];
  for (let t = Math.ceil(s.start / 300_000) * 300_000; t < s.end; t += 300_000) {
    const v = data.days[dayKey(t)]?.[kind][slotOfTime(t)];
    if (v) values.push(v);
  }
  return values;
}

/** The average of the readings that fall into a sleep session (the night's heart rate, HRV, SpO2). */
export function duringSleep(data: Pick<Data, 'days'>, s: Sleep, kind: 'hr' | 'hrv' | 'spo2'): number | null {
  const values = sleepReadings(data, s, kind);
  return values.length ? Math.round(avg(values)) : null;
}

/** The mean of the six lowest of some heart rates, or null for fewer than six: a resting heart rate that one dip cannot set. */
const lowestSix = (xs: readonly number[]) => {
  const low = xs.filter((v) => v >= 30).sort((a, b) => a - b).slice(0, 6);
  return low.length === 6 ? Math.round(avg(low)) : null;
};

/**
 * The night's skin temperature against the owner's own usual value: the mean of the day's readings minus
 * the mean of the up to 30 days before. Null until there are at least 3 earlier days, because a single wrist temperature says little.
 */
export function tempDeviation(data: Pick<Data, 'days'>, key: string): { value: number; deviation: number; raw: number; baseDays: number } | null {
  const mean = (k: string) => { const r = readings(data.days[k]?.temp ?? []); return r.length ? avg(r) : null; };
  const today = mean(key);
  if (today === null) return null;
  const base: number[] = [];
  for (let i = 1; i <= 30; i++) { const m = mean(addDays(key, -i)); if (m !== null) base.push(m); }
  if (base.length < 3) return null;
  const round = (v: number) => Math.round(v * 10) / 10;
  // `raw` unrounded for thresholds: +0.45 °C must not pass a +0.5 °C test as the shown 0.5
  return { value: round(today), deviation: round(today - avg(base)), raw: today - avg(base), baseDays: base.length };
}

/** `parts`: how many points each input moved the score from a usual day's 66 (HRV, resting heart rate, sleep length). */
/** Fewest HRV readings a day's HRV is taken from; the most points one input may move the recovery. */
const MIN_HRV = 4;
const PART_CAP = 30;
const median = (xs: readonly number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** `change`: the unrounded HRV change (a fraction) and resting heart rate change (bpm), for thresholds that must not see rounding. */
export type Recovery = { score: number; hrv: number; restingHr: number; baseHrv: number; baseResting: number; baseDays: number; sleepPct: number; parts: { hrv: number; resting: number; sleep: number }; change: { hrv: number; resting: number } };

/**
 * Recovery 1–99 % as MOOP estimates it: HRV above the usual raises it, a resting heart rate
 * above the usual lowers it, a short night lowers it a little; 66 % is a usual day. The usual values are the median of up to 7
 * earlier days; null until 3 such days exist. Our estimate, not the band's and not a medical assessment.
 */
export function recoveryOf(data: Pick<Data, 'days' | 'sleep' | 'live' | 'profile'>, key: string): Recovery | null {
  // HRV of the night that ends on the day, from at least four readings during that sleep (the band files a day's HRV only once
  // the day is over, so the morning is often missing; the evening before is there); without a night, the day's readings
  const dayVals = (k: string) => {
    const d = data.days[k];
    if (!d) return null;
    const s = summarize(data, d, key);
    const night = sleepOf(data, k).night;
    const values = night ? sleepReadings(data, night, 'hrv') : readings(d.hrv);
    const hrv = values.length >= MIN_HRV ? avg(values) : null;
    return hrv && s.restingHr ? { hrv, resting: s.restingHr } : null;
  };
  const today = dayVals(key);
  if (!today) return null;
  const base: { hrv: number; resting: number }[] = [];
  for (let i = 1; i <= 21 && base.length < 7; i++) { const v = dayVals(addDays(key, -i)); if (v) base.push(v); }
  if (base.length < 3) return null;
  // the median: one bad night (illness, a party) does not move what "usual" is
  const baseHrv = median(base.map((b) => b.hrv));
  const baseResting = median(base.map((b) => b.resting));
  const night = sleepOf(data, key).night;
  const sleepPct = night ? Math.min(100, (stageMinutes(night).asleep / 480) * 100) : 85;
  // each input moves the score by at most 30 points, so no single value decides the day
  const cap = (v: number) => Math.max(-PART_CAP, Math.min(PART_CAP, v));
  const parts = { hrv: cap((today.hrv / baseHrv - 1) * 120), resting: cap(-(today.resting - baseResting) * 4), sleep: cap((sleepPct - 85) * 0.2) };
  const raw = 66 + parts.hrv + parts.resting + parts.sleep;
  return {
    score: Math.max(1, Math.min(99, Math.round(raw))), hrv: Math.round(today.hrv), restingHr: today.resting, baseHrv: Math.round(baseHrv), baseResting: Math.round(baseResting),
    baseDays: base.length, sleepPct: Math.round(sleepPct), parts: { hrv: Math.round(parts.hrv), resting: Math.round(parts.resting), sleep: Math.round(parts.sleep) },
    change: { hrv: today.hrv / baseHrv - 1, resting: today.resting - baseResting },
  };
}

/**
 * The usual resting heart rate before the day `key`, independent of HRV: the median of the days 3 to 30 before (the last two
 * left out, so a coming illness does not lift its own baseline), from at least 7 of them; null otherwise.
 */
export function restingBaseline(data: Pick<Data, 'days' | 'sleep' | 'live' | 'profile'>, key: string): number | null {
  const values: number[] = [];
  for (let i = 3; i <= 30; i++) {
    const k = addDays(key, -i);
    const d = data.days[k];
    const r = d ? summarize(data, d, key).restingHr : null;
    if (r) values.push(r);
  }
  return values.length >= 7 ? median(values) : null;
}

/**
 * Why a day has no recovery: `today` the day itself lacks HRV or a resting heart rate, `history` fewer than 3 earlier days have
 * both; null when it has one.
 */
export function recoveryMissing(data: Pick<Data, 'days' | 'sleep' | 'live' | 'profile'>, key: string): 'hrv' | 'resting' | 'history' | null {
  if (recoveryOf(data, key)) return null;
  const d = data.days[key];
  const s = d ? summarize(data, d, key) : null;
  const night = sleepOf(data, key).night;
  if ((night ? sleepReadings(data, night, 'hrv') : readings(d?.hrv ?? [])).length < MIN_HRV) return 'hrv';
  if (!s?.restingHr) return 'resting';
  return 'history';
}

/** Recovery bands as WHOOP has them: 67 and more good, 34–66 middle, 33 and less low. */
export const recoveryBand = (score: number) => (score >= 67 ? 'good' : score >= 34 ? 'middle' : 'low');

export const CHRONOTYPE = ['', 'Owl', 'Hummingbird', 'Lark'] as const;
