// The day's strain and tonight's sleep need. Pure, so the tests run it under node.
//
// Strain 0–100 is our own estimate from heart rate and steps, not the band's: minutes in the five heart rate zones weighted 1–5
// (Edwards' training load, TRIMP), from a workout's own heart rate where there is one and from the band's 5-minute readings for
// the rest of the day, plus a little for the steps. The load is squeezed into 0–100 so that every extra hour counts less:
// an ordinary day of walking is about 15, an hour in zone 4 about 70.
import { addDays, type Data, dayEnd, dayStart, slotAt } from './model.ts';
import { hrMax, recoveryOf, sleepGoalHours, sleepOf, stageMinutes } from './scores.ts';

export type StrainLevel = 'light' | 'moderate' | 'high' | 'veryHigh';
export type Strain = { score: number; level: StrainLevel; load: number; zoneMinutes: number[]; workouts: number };

const SCALE = 220;
const STEPS_LOAD = 4 / 1000;
const zoneOf = (bpm: number, max: number) => {
  const s = bpm / max;
  return s < 0.5 ? -1 : s < 0.6 ? 0 : s < 0.7 ? 1 : s < 0.8 ? 2 : s < 0.9 ? 3 : 4;
};
export const strainLevel = (score: number): StrainLevel => (score < 30 ? 'light' : score < 60 ? 'moderate' : score < 80 ? 'high' : 'veryHigh');
const ageOn = (data: Pick<Data, 'profile'>, key: string) => Number(key.slice(0, 4)) - data.profile.birthYear;

/** Minutes one day reading stands for: the band's heart rate interval (timing in units of 5 minutes; 255 = continuous). */
export const readingMinutes = (band?: Pick<Data['band'], 'timing'>) => {
  const n = band?.timing?.hr;
  return n && n > 0 && n < 255 ? n * 5 : 5;
};

/**
 * The strain of the day `key`, or null when the band has nothing for it. Each workout counts only for its part inside the day,
 * overlapping workouts once, and only workouts with real readings stand in for the day's own readings. A day reading counts for
 * the band's interval (5 minutes, or 10–60 with a sparser setting), never past the next reading.
 */
export function strainOf(data: Pick<Data, 'days' | 'workouts' | 'profile'> & Partial<Pick<Data, 'band'>>, key: string): Strain | null {
  const d = data.days[key];
  const from = dayStart(key);
  const to = dayEnd(key);
  const workouts = data.workouts.filter((w) => w.start < to && w.end > from);
  if (!d && !workouts.length) return null;
  const max = hrMax(ageOn(data, key));
  const zoneMinutes = [0, 0, 0, 0, 0];
  // workouts with readings, oldest first; time an earlier one already counted is not counted again
  const measured = workouts.filter((w) => w.hr.some((v) => v > 0)).sort((x, y) => x.start - y.start);
  const counted: [number, number][] = [];
  const inCounted = (t: number) => counted.some(([a, b]) => t >= a && t < b);
  for (const w of measured) {
    const step = Math.max(0, w.end - w.start) / w.hr.length;
    w.hr.forEach((bpm, i) => {
      const t = w.start + i * step;
      if (!bpm || t < from || t >= to || inCounted(t)) return;
      const z = zoneOf(bpm, max);
      if (z >= 0) zoneMinutes[z] += step / 60_000;
    });
    counted.push([w.start, w.end]);
  }
  // the day's own readings outside those workouts
  const every = readingMinutes(data.band);
  const hr = d?.hr ?? [];
  hr.forEach((bpm, i) => {
    if (!bpm) return;
    const t = slotAt(key, i);
    if (inCounted(t)) return;
    let next = i + 1;
    while (next < hr.length && !hr[next]) next++;
    const minutes = Math.min(every, (next - i) * 5);
    const z = zoneOf(bpm, max);
    if (z >= 0) zoneMinutes[z] += minutes;
  });
  const steps = d ? Math.max(d.totals?.steps ?? 0, d.steps.reduce((a, b) => a + b, 0)) : 0;
  const load = zoneMinutes.reduce((n, m, z) => n + m * (z + 1), 0) + steps * STEPS_LOAD;
  if (!load && !hr.some(Boolean)) return null;
  const score = Math.round(100 * (1 - Math.exp(-load / SCALE)));
  return { score, level: strainLevel(score), load: Math.round(load), zoneMinutes: zoneMinutes.map(Math.round), workouts: workouts.length };
}

export type SleepNeed = { minutes: number; base: number; strain: number; debt: number; recovery: number };

/**
 * How long to sleep the night after the day `key`: the goal for the owner's age, plus up to 36 minutes for a strained day, plus a
 * third of what the last three nights fell short of the goal (at most an hour), plus a quarter of an hour after a low recovery.
 */
export function sleepNeed(data: Pick<Data, 'days' | 'sleep' | 'workouts' | 'profile' | 'live'> & Partial<Pick<Data, 'band'>>, key: string): SleepNeed {
  const base = sleepGoalHours(ageOn(data, key)) * 60;
  const strain = strainOf(data, key);
  const strainExtra = strain ? Math.round(Math.max(0, strain.score - 40) * 0.6) : 0;
  let short = 0;
  for (let i = 0; i < 3; i++) {
    // naps count here (they are left out of the night's score)
    const { night, naps } = sleepOf(data, addDays(key, -i));
    if (night) short += Math.max(0, base - stageMinutes(night).asleep - naps.reduce((n, x) => n + stageMinutes(x).asleep, 0));
  }
  const debt = Math.min(60, Math.round(short / 3));
  const rec = recoveryOf(data, key);
  const recovery = rec && rec.score < 34 ? 15 : 0;
  return { minutes: base + strainExtra + debt + recovery, base, strain: strainExtra, debt, recovery };
}
