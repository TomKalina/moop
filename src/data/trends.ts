// Trends over weeks and months, and short remarks on what changed. Everything is computed here on the device from what the band
// stored; no model, no server. Pure, so the tests run it under node.
import { addDays, type Data, dayComplete, dayKey } from './model.ts';
import { scoreOfDay, sleepOf, stageMinutes, summarize } from './scores.ts';

export type TrendMetric = 'sleep' | 'sleepScore' | 'resting' | 'hrv' | 'steps' | 'temp';
export const TREND_METRICS: TrendMetric[] = ['sleep', 'sleepScore', 'resting', 'hrv', 'steps', 'temp'];

type TrendData = Pick<Data, 'days' | 'sleep' | 'live' | 'profile'>;

/**
 * The values of the days before yesterday, remembered: the trends screen asks for some 1,600 of them and each costs a summary
 * of the day, which on a phone took most of a second at every redraw. An entry is reused only while its day, the sleep list and
 * the profile are the same objects (the data is never changed in place), so it is never stale; the live counters count only today.
 */
let cacheOf: { sleep: unknown; profile: unknown } | null = null;
const cache = new Map<string, { day: unknown; before: unknown; values: Partial<Record<TrendMetric, number | null>> }>();

/** One metric's value for one day, or null when the band has nothing for it. Sleep in hours, temperature in °C. */
export function valueOf(data: TrendData, key: string, metric: TrendMetric): number | null {
  if (key >= dayKey(Date.now() - 2 * 86_400_000)) return compute(data, key, metric);
  if (!cacheOf || cacheOf.sleep !== data.sleep || cacheOf.profile !== data.profile) {
    cache.clear();
    cacheOf = { sleep: data.sleep, profile: data.profile };
  }
  let entry = cache.get(key);
  // the night's resting heart rate and HRV also read the evening of the day before, so a change there must count too
  const before = data.days[addDays(key, -1)];
  if (!entry || entry.day !== data.days[key] || entry.before !== before) { entry = { day: data.days[key], before, values: {} }; cache.set(key, entry); }
  if (!(metric in entry.values)) entry.values[metric] = compute(data, key, metric);
  return entry.values[metric] ?? null;
}

function compute(data: TrendData, key: string, metric: TrendMetric): number | null {
  if (metric === 'sleep') {
    const night = sleepOf(data, key).night;
    return night ? Math.round((stageMinutes(night).asleep / 60) * 10) / 10 : null;
  }
  if (metric === 'sleepScore') return scoreOfDay(data, key)?.score ?? null;
  const d = data.days[key];
  if (!d) return null;
  const s = summarize(data, d, key);
  if (metric === 'resting') return s.restingHr;
  if (metric === 'hrv') return s.hrv ? Math.round(s.hrv.avg) : null;
  if (metric === 'steps') return s.steps || null;
  return s.temp ? Math.round(s.temp.avg * 10) / 10 : null;
}

/** The last `days` days up to `end`, oldest first. */
export const series = (data: TrendData, metric: TrendMetric, end: string, days: number) =>
  Array.from({ length: days }, (_, i) => { const key = addDays(end, i - days + 1); return { key, value: valueOf(data, key, metric) }; });

const mean = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/**
 * The average of a period (null with fewer than 2 days of data) and of the period of the same length before it (null where fewer
 * than a third of its days have data, so a comparison rests on enough days).
 */
export function compare(data: TrendData, metric: TrendMetric, end: string, days: number) {
  const now = series(data, metric, end, days).map((x) => x.value);
  const before = series(data, metric, addDays(end, -days), days).map((x) => x.value);
  const count = (xs: (number | null)[]) => xs.filter((x) => x !== null).length;
  return { now: count(now) >= 2 ? mean(now) : null, before: count(before) >= Math.max(2, Math.ceil(days / 3)) ? mean(before) : null };
}

export type Insight = { id: string; tone: 'good' | 'warn' | 'info'; text: string; vars: Record<string, string | number> };

/**
 * Up to four remarks for the day `key`: the last 3 days against the 4–28 days before them (HRV, resting heart rate), last
 * night's skin temperature against the usual, and the last 7 days against the 7 before (sleep, steps). The texts are English
 * keys for i18n.
 */
export function insights(data: TrendData, key: string): Insight[] {
  const out: Insight[] = [];
  // "for 3 days" needs at least 2 of them
  const recent = (m: TrendMetric) => { const xs = series(data, m, key, 3).map((x) => x.value); return xs.filter((x) => x !== null).length >= 2 ? mean(xs) : null; };
  const usual = (m: TrendMetric) => {
    const xs = series(data, m, addDays(key, -3), 25).map((x) => x.value);
    return xs.filter((x) => x !== null).length >= 7 ? mean(xs) : null;
  };
  const hrvNow = recent('hrv');
  const hrvUsual = usual('hrv');
  if (hrvNow !== null && hrvUsual) {
    const raw = (hrvNow / hrvUsual - 1) * 100;
    const p = Math.round(raw);
    if (raw <= -15) out.push({ id: 'hrv-low', tone: 'warn', text: 'HRV has been {p} % below your usual for 3 days. Rest and sleep help it back.', vars: { p: -p } });
    else if (raw >= 10) out.push({ id: 'hrv-high', tone: 'good', text: 'HRV is {p} % above your usual for 3 days: your body recovers well.', vars: { p } });
  }
  const restNow = recent('resting');
  const restUsual = usual('resting');
  if (restNow !== null && restUsual) {
    const raw = restNow - restUsual;
    const d = Math.round(raw);
    if (raw >= 4) out.push({ id: 'resting-high', tone: 'warn', text: 'Resting heart rate is {d} bpm above your usual for 3 days. Stress, alcohol, a late meal or a coming illness can do that.', vars: { d } });
    else if (raw <= -3) out.push({ id: 'resting-low', tone: 'good', text: 'Resting heart rate is {d} bpm below your usual.', vars: { d: -d } });
  }
  const temp = valueOf(data, key, 'temp');
  const tempUsual = usual('temp');
  if (temp !== null && tempUsual !== null) {
    const d = Math.round((temp - tempUsual) * 10) / 10;
    if (temp - tempUsual >= 0.5) out.push({ id: 'temp-high', tone: 'warn', text: 'Skin temperature last night was {d} °C above your usual. Watch how you feel.', vars: { d } });
  }
  const sleep = compare(data, 'sleep', key, 7);
  if (sleep.now !== null && sleep.before !== null) {
    const raw = (sleep.now - sleep.before) * 60;
    const m = Math.round(raw);
    if (raw <= -30) out.push({ id: 'sleep-less', tone: 'info', text: 'This week you sleep {m} min a night less than the week before.', vars: { m: -m } });
    else if (raw >= 30) out.push({ id: 'sleep-more', tone: 'good', text: 'This week you sleep {m} min a night more than the week before.', vars: { m } });
  }
  // a day still being walked is not compared with whole ones: until it is read complete, the week ends the day before
  const steps = compare(data, 'steps', dayComplete(data.days[key]) ? key : addDays(key, -1), 7);
  if (steps.now !== null && steps.before) {
    const raw = (steps.now / steps.before - 1) * 100;
    const p = Math.round(raw);
    if (raw >= 20) out.push({ id: 'steps-more', tone: 'good', text: 'You walk {p} % more than the week before.', vars: { p } });
    else if (raw <= -20) out.push({ id: 'steps-less', tone: 'info', text: 'You walk {p} % less than the week before.', vars: { p: -p } });
  }
  return out.slice(0, 4);
}
