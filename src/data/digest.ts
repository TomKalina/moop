// The few numbers of the morning notification, the bedtime reminder and the home screen widget. Pure, so the tests run it under
// node.
import { addDays, type Data, dayKey } from './model.ts';
import { compare } from './trends.ts';
import { recoveryOf, scoreOfDay, sleepOf, stageMinutes, summarize } from './scores.ts';

export type Digest = { key: string; recovery: number | null; sleepMin: number | null; score: number | null; steps: number; stepsGoal: number };

/** Today's recovery, last night's sleep and score, and the steps so far. */
export function digest(data: Data, now: number): Digest {
  const key = dayKey(now);
  const night = sleepOf(data, key).night;
  const d = data.days[key];
  return {
    key,
    recovery: recoveryOf(data, key)?.score ?? null,
    sleepMin: night ? stageMinutes(night).asleep : null,
    score: scoreOfDay(data, key)?.score ?? null,
    steps: d ? summarize(data, d, key).steps : 0,
    stepsGoal: data.goals.steps,
  };
}

/** "7 h 12 min" */
export const hoursMinutes = (min: number) => `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;

/**
 * The usual time of falling asleep in minutes after midnight: the median start of the last 7 nights (at least 3; times after
 * midnight count as late evening), else the band's own chronotype hour, else null.
 */
export function usualBedtime(data: Pick<Data, 'sleep' | 'band'>, now: number): number | null {
  const today = dayKey(now);
  const starts: number[] = [];
  for (let i = 0; i < 7; i++) {
    const night = sleepOf(data, addDays(today, -i)).night;
    if (!night) continue;
    const t = new Date(night.start);
    const m = t.getHours() * 60 + t.getMinutes();
    starts.push(m < 12 * 60 ? m + 24 * 60 : m);
  }
  if (starts.length >= 3) {
    starts.sort((a, b) => a - b);
    return Math.round(starts[Math.floor(starts.length / 2)]) % (24 * 60);
  }
  const hour = data.band.chronotype?.bedtime;
  return hour && hour >= 18 && hour <= 27 ? (hour * 60) % (24 * 60) : null;
}

/** The reminder time: `before` minutes before the usual bedtime, 22:30 when there is none yet. */
export function reminderTime(data: Pick<Data, 'sleep' | 'band'>, now: number, before = 30): { hour: number; minute: number } {
  const usual = usualBedtime(data, now);
  const at = ((usual ?? 23 * 60) - before + 24 * 60) % (24 * 60);
  return { hour: Math.floor(at / 60), minute: at % 60 };
}

export type WeekDigest = { key: string; sleepMin: number | null; sleepDiff: number | null; steps: number | null; stepsPct: number | null; resting: number | null; restingDiff: number | null };

/**
 * The week that ends on Sunday `end` against the week before: average sleep, steps and resting heart rate, and how each moved.
 * `key` names the week (its Sunday), so it is sent once.
 */
export function weekDigest(data: Pick<Data, 'days' | 'sleep' | 'live' | 'profile'>, end: string): WeekDigest {
  const sleep = compare(data, 'sleep', end, 7);
  const steps = compare(data, 'steps', end, 7);
  const resting = compare(data, 'resting', end, 7);
  return {
    key: end,
    sleepMin: sleep.now !== null ? Math.round(sleep.now * 60) : null,
    sleepDiff: sleep.now !== null && sleep.before !== null ? Math.round((sleep.now - sleep.before) * 60) : null,
    steps: steps.now !== null ? Math.round(steps.now) : null,
    stepsPct: steps.now !== null && steps.before ? Math.round((steps.now / steps.before - 1) * 100) : null,
    resting: resting.now !== null ? Math.round(resting.now) : null,
    restingDiff: resting.now !== null && resting.before !== null ? Math.round(resting.now - resting.before) : null,
  };
}

/** The Sunday whose week to sum up at `now`: that day from 18:00, or the Sunday before on Monday morning; else null. */
export function weekToSum(now: number): string | null {
  const d = new Date(now);
  if (d.getDay() === 0 && d.getHours() >= 18) return dayKey(now);
  if (d.getDay() === 1 && d.getHours() < 12) return addDays(dayKey(now), -1);
  return null;
}
