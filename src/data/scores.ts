// The numbers the screens show, computed as Da Halo 2.0.2 computes them in the app (docs/da-halo-features.md, section 4): the
// sleep score, the efficiency, the heart-rate zones and the stress levels. Pure, so scores.test.mjs runs it under node.
import { addDays, type Data, type Day, dayKey, dayStart, type Sleep, sleepDay } from './model.ts';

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

/** A session the band calls a nap, or a session under 3 hours (Da Halo marks those as naps too). */
export const isNap = (s: Sleep) => s.nap || stageMinutes(s).asleep < 180;

/** The sleep filed under `key`: the longest session as the night, the rest as naps. */
export function sleepOf(data: Pick<Data, 'sleep'>, key: string): { night: Sleep | null; naps: Sleep[] } {
  const all = data.sleep.filter((s) => sleepDay(s) === key);
  const nights = all.filter((s) => !isNap(s)).sort((a, b) => stageMinutes(b).asleep - stageMinutes(a).asleep);
  const night = nights[0] ?? null;
  return { night, naps: all.filter((s) => s !== night) };
}

const step = (v: number, limits: [number, number, number], higherIsBetter: boolean) => {
  for (let i = 0; i < 3; i++) if (higherIsBetter ? v >= limits[i] : v <= limits[i]) return i;
  return 3;
};

export type SleepScore = { score: number; label: 'excellent' | 'good' | 'medium' | 'poor'; efficiency: number; latency: number; wakes: number };

/**
 * Da Halo's sleep score: six deductions of 0–3 points (regularity, duration, deep share, wakes, minutes awake, bedtime),
 * `100 − 3 × sum`, plus up to 5 points for a nap. A night of 5 hours or less scores its minutes / 5; a nap alone 0–42.
 */
export function sleepScore(night: Sleep | null, naps: readonly Sleep[], nightsInLast7: number): SleepScore | null {
  const napMin = naps.reduce((n, s) => n + stageMinutes(s).asleep, 0);
  const label = (score: number): SleepScore['label'] => (score >= 90 ? 'excellent' : score >= 75 ? 'good' : score >= 60 ? 'medium' : 'poor');
  if (!night) {
    if (!napMin) return null;
    const n = napMin - 60;
    const score = n <= -60 ? 0 : n <= 0 ? 30 : Math.min(42, 30 + Math.ceil(n / 10));
    return { score, label: label(score), efficiency: 100, latency: 0, wakes: 0 };
  }
  const m = stageMinutes(night);
  const runs = stageRuns(night.stages);
  const latency = runs[0]?.[0] === 'a' ? runs[0][1] : 0;
  const inner = runs.slice(latency ? 1 : 0, runs[runs.length - 1]?.[0] === 'a' ? -1 : undefined);
  const wakes = inner.filter(([s]) => s === 'a').length;
  const awakeMin = inner.filter(([s]) => s === 'a').reduce((n, [, min]) => n + min, 0);
  const efficiency = m.asleep + m.awake ? Math.round((m.asleep / (m.asleep + m.awake)) * 100) : 0;
  let score: number;
  if (m.asleep <= 300) score = Math.round(m.asleep / 5);
  else {
    const start = new Date(night.start + latency * 60_000);
    const hour = start.getHours() + start.getMinutes() / 60 + (start.getHours() < 12 ? 24 : 0);
    const sum =
      step(nightsInLast7, [7, 5, 3], true) + step(m.asleep / 60, [7, 6, 5], true) + step((m.deep / m.asleep) * 100, [20, 15, 10], true) +
      step(wakes, [1, 2, 3], false) + step(awakeMin, [5, 10, 15], false) + step(hour, [23, 24, 25], false);
    const bonus = napMin === 0 ? 0 : napMin < 60 ? 3 : napMin < 120 ? 4 : 5;
    score = Math.min(100, 100 - 3 * sum + bonus);
  }
  return { score, label: label(score), efficiency, latency, wakes };
}

/** How many of the 7 days ending with `key` have a night. */
export function nightsInWeek(data: Pick<Data, 'sleep'>, key: string): number {
  let n = 0;
  for (let i = 0; i < 7; i++) if (sleepOf(data, addDays(key, -i)).night) n++;
  return n;
}

export function scoreOfDay(data: Pick<Data, 'sleep'>, key: string): SleepScore | null {
  const { night, naps } = sleepOf(data, key);
  return sleepScore(night, naps, nightsInWeek(data, key));
}

/** The hours of sleep Da Halo recommends for an age. */
export const sleepGoalHours = (age: number) => (age <= 2 ? 12 : age <= 5 ? 11 : age <= 13 ? 10 : age <= 17 ? 9 : age <= 64 ? 8 : 7);

const readings = (xs: readonly number[]) => xs.filter((x) => x > 0);
const avg = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const stats = (xs: readonly number[]) => {
  const r = readings(xs);
  // whole numbers stay whole (heart rate, SpO2); tenths keep one decimal (skin temperature)
  const whole = r.every(Number.isInteger);
  return r.length ? { avg: whole ? Math.round(avg(r)) : Math.round(avg(r) * 10) / 10, min: Math.min(...r), max: Math.max(...r), last: r[r.length - 1], count: r.length } : null;
};

/** Minutes in the five zones of 220 − age: under 60 % is no zone, then 60, 70, 80, 90 %. One reading stands for 5 minutes. */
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


export function summarize(data: Pick<Data, 'live' | 'profile'>, d: Day | undefined, today: string): DaySummary {
  const empty: DaySummary = { steps: 0, kcal: 0, distanceM: 0, activeMin: 0, hr: null, restingHr: null, hrv: null, spo2: null, stress: null, temp: null, strength: null };
  if (!d) return empty;
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  const live = d.date === today && data.live && dayKey(data.live.at) === today ? data.live : null;
  const steps = Math.max(d.totals?.steps ?? 0, sum(d.steps), live?.steps ?? 0);
  const kcalSlots = Math.round(sum(d.kcal));
  const fromTotals = d.totals?.distance ?? 0;
  const hr = stats(d.hr);
  // without the band's own resting value: the lowest reading of the night's half-hour averages
  const night = readings(d.hr.slice(0, 84));
  return {
    steps,
    kcal: live?.kcal || kcalSlots || d.totals?.kcal || 0,
    distanceM: live?.distanceM || fromTotals || Math.round((steps * data.profile.strideCm) / 100),
    activeMin: sum(d.active),
    hr,
    restingHr: d.restingHr ?? (night.length >= 6 ? Math.round(avg([...night].sort((a, b) => a - b).slice(0, 6))) : null),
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

/** The average of the readings that fall into a sleep session (the night's heart rate, HRV, SpO2). */
export function duringSleep(data: Pick<Data, 'days'>, s: Sleep, kind: 'hr' | 'hrv' | 'spo2'): number | null {
  const values: number[] = [];
  for (let t = Math.ceil(s.start / 300_000) * 300_000; t < s.end; t += 300_000) {
    const d = data.days[dayKey(t)];
    const v = d?.[kind][Math.floor((t - dayStart(d.date)) / 300_000)];
    if (v) values.push(v);
  }
  return values.length ? Math.round(avg(values)) : null;
}

/**
 * The night's skin temperature against the owner's own usual value, as Da Halo computes it: the mean of the day's readings minus
 * the mean of the up to 30 days before. Null until there are at least 3 earlier days, because a single wrist temperature says little.
 */
export function tempDeviation(data: Pick<Data, 'days'>, key: string): { value: number; deviation: number; baseDays: number } | null {
  const mean = (k: string) => { const r = readings(data.days[k]?.temp ?? []); return r.length ? avg(r) : null; };
  const today = mean(key);
  if (today === null) return null;
  const base: number[] = [];
  for (let i = 1; i <= 30; i++) { const m = mean(addDays(key, -i)); if (m !== null) base.push(m); }
  if (base.length < 3) return null;
  const round = (v: number) => Math.round(v * 10) / 10;
  return { value: round(today), deviation: round(today - avg(base)), baseDays: base.length };
}

export type Recovery = { score: number; hrv: number; restingHr: number; baseHrv: number; baseResting: number; baseDays: number };

/**
 * Recovery 1–99 % as Curalio's app estimates it (client/lib/band-scores.ts): HRV above the usual raises it, a resting heart rate
 * above the usual lowers it, a short night lowers it a little; 66 % is a usual day. The usual values are the average of up to 7
 * earlier days; null until 3 such days exist. Our estimate, not the band's and not a medical assessment.
 */
export function recoveryOf(data: Pick<Data, 'days' | 'sleep' | 'live' | 'profile'>, key: string): Recovery | null {
  const dayVals = (k: string) => {
    const d = data.days[k];
    if (!d) return null;
    const s = summarize(data, d, key);
    return s.hrv && s.restingHr ? { hrv: s.hrv.avg, resting: s.restingHr } : null;
  };
  const today = dayVals(key);
  if (!today) return null;
  const base: { hrv: number; resting: number }[] = [];
  for (let i = 1; i <= 21 && base.length < 7; i++) { const v = dayVals(addDays(key, -i)); if (v) base.push(v); }
  if (base.length < 3) return null;
  const baseHrv = avg(base.map((b) => b.hrv));
  const baseResting = avg(base.map((b) => b.resting));
  const night = sleepOf(data, key).night;
  const sleepPct = night ? Math.min(100, (stageMinutes(night).asleep / 480) * 100) : 85;
  const raw = 66 + (today.hrv / baseHrv - 1) * 120 - (today.resting - baseResting) * 4 + (sleepPct - 85) * 0.2;
  return { score: Math.max(1, Math.min(99, Math.round(raw))), hrv: today.hrv, restingHr: today.resting, baseHrv: Math.round(baseHrv), baseResting: Math.round(baseResting), baseDays: base.length };
}

/** Recovery bands as WHOOP has them: 67 and more good, 34–66 middle, 33 and less low. */
export const recoveryBand = (score: number) => (score >= 67 ? 'good' : score >= 34 ? 'middle' : 'low');

export const CHRONOTYPE = ['', 'Owl', 'Hummingbird', 'Lark'] as const;
