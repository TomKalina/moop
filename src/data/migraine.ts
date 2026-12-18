// Migraine: a level per day (1 light, 2 moderate, 3 severe), kept apart from the habit journal so a day with only a migraine
// does not count as a day without habits. What went before the migraine days against the other days: the night's sleep and
// the morning's recovery, and the habits of the day before. Pure, so migraine.test.mjs runs it under node.
import { HABITS, type HabitId } from './habits.ts';
import { addDays, type Data } from './model.ts';
import { recoveryOf, scoreOfDay } from './scores.ts';

export const MIGRAINE_LEVELS = [1, 2, 3] as const;
export type MigraineLevel = (typeof MIGRAINE_LEVELS)[number];

/** The data with the day's migraine set: 0 is an explicit "no migraine" (kept, unlike a day not filled in); below 0 removes it. */
export function setMigraineLevel(data: Data, key: string, level: number): Data {
  const all = { ...(data.migraine ?? {}) };
  if (level >= 0) all[key] = Math.min(3, Math.round(level)); else delete all[key];
  return { ...data, migraine: all };
}

export type MigraineLinks = {
  days: number; average: number; last: string | null;
  /** Sleep score of the night before and recovery of that morning, migraine days against the rest (null with too few). */
  sleep: number | null; recovery: number | null;
  /** Habits ticked the day before a migraine more often than before other days, in percentage points. */
  habits: { habit: HabitId; withPct: number; withoutPct: number }[];
};
const MIN = 3;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * Migraines of the last `span` days and what went before them. "Other days" are days with band data that were observed: marked
 * "no migraine", or with the journal filled in; a day nobody filled in says nothing about migraine.
 */
export function migraineLinks(data: Pick<Data, 'migraine' | 'tags' | 'days' | 'sleep' | 'live' | 'profile'>, today: string, span = 90): MigraineLinks {
  const from = addDays(today, -span);
  const m = data.migraine ?? {};
  const migraineDays = Object.keys(m).filter((k) => k > from && k <= today && m[k] > 0).sort();
  const otherDays = Object.keys(data.days).filter((k) => k > from && k <= today && !m[k] && (m[k] === 0 || !!data.tags[k]));
  const diff = (f: (k: string) => number | null) => {
    const a = migraineDays.map(f).filter((v): v is number => v !== null);
    const b = otherDays.map(f).filter((v): v is number => v !== null);
    return a.length >= MIN && b.length >= MIN ? Math.round(mean(a)! - mean(b)!) : null;
  };
  // habits only from days the journal was filled in the day before
  const loggedBefore = (keys: string[]) => keys.map((k) => data.tags[addDays(k, -1)]).filter((x) => x && !x.asked);
  const before = loggedBefore(migraineDays);
  const beforeOther = loggedBefore(otherDays);
  const habits = before.length >= MIN && beforeOther.length >= MIN
    ? HABITS.map(([habit]) => ({
        habit,
        withPct: Math.round((before.filter((x) => x.tags.includes(habit)).length / before.length) * 100),
        withoutPct: Math.round((beforeOther.filter((x) => x.tags.includes(habit)).length / beforeOther.length) * 100),
        n: before.filter((x) => x.tags.includes(habit)).length,
      }))
        .filter((h) => h.n >= 2 && h.withPct - h.withoutPct >= 20)
        .sort((a, b) => b.withPct - b.withoutPct - (a.withPct - a.withoutPct))
        .map(({ habit, withPct, withoutPct }) => ({ habit, withPct, withoutPct }))
    : [];
  return {
    days: migraineDays.length,
    average: migraineDays.length ? Math.round((migraineDays.reduce((s, k) => s + m[k], 0) / migraineDays.length) * 10) / 10 : 0,
    last: migraineDays.at(-1) ?? null,
    sleep: diff((k) => scoreOfDay(data, k)?.score ?? null),
    recovery: diff((k) => recoveryOf(data, k)?.score ?? null),
    habits,
  };
}
