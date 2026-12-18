// The habit journal: what the owner ticks for a day (coffee late, alcohol …) and how the night after and the next morning's
// recovery differ on days with the habit from logged days without it. Pure, so the tests run it under node.
import { addDays, type Data, type DailyTag } from './model.ts';
import { recoveryOf, scoreOfDay } from './scores.ts';

/** The habits offered, as stored ids with their English labels (keys for i18n). */
export const HABITS = [
  ['coffee-late', 'Coffee after 2 pm'],
  ['alcohol', 'Alcohol'],
  ['late-meal', 'Late meal'],
  ['screen', 'Screen in bed'],
  ['evening-workout', 'Evening workout'],
  ['stress', 'Stressful day'],
  ['sick', 'Feeling ill'],
  ['nap', 'Daytime nap'],
  ['meditation', 'Meditation or breathing'],
  ['outdoors', 'Time outdoors'],
] as const;
export type HabitId = (typeof HABITS)[number][0];

/** A day's entry; an entry with no habits still says "logged, none of them". */
export const tagOf = (data: Pick<Data, 'tags'>, key: string): DailyTag | null => data.tags[key] ?? null;

/** The data with a habit turned on or off for the day `key` (the entry is created when needed). */
export function toggleHabit(data: Data, key: string, habit: string, on: boolean): Data {
  const old = data.tags[key] ?? { mood: 0, tags: [], note: '' };
  const tags = on ? [...new Set([...old.tags, habit])] : old.tags.filter((t) => t !== habit);
  return { ...data, tags: { ...data.tags, [key]: { ...old, tags } } };
}

/** "None of them" on: the day logged with no habits; off: the day not logged at all (its mood and note go too only when empty). */
export function noneOfThem(data: Data, key: string, on: boolean): Data {
  const old = data.tags[key];
  if (on) return { ...data, tags: { ...data.tags, [key]: { mood: old?.mood ?? 0, note: old?.note ?? '', tags: [] } } };
  if (!old || old.note || old.mood) return old ? { ...data, tags: { ...data.tags, [key]: { ...old, tags: [] } } } : data;
  const { [key]: _, ...rest } = data.tags;
  return { ...data, tags: rest };
}

/** Marks the day as logged without changing its habits ("none of them"). */
export const markLogged = (data: Data, key: string): Data =>
  data.tags[key] ? data : { ...data, tags: { ...data.tags, [key]: { mood: 0, tags: [], note: '' } } };

export type HabitEffect = { habit: HabitId; withDays: number; withoutDays: number; sleep: number | null; recovery: number | null };

const MIN_DAYS = 3;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * For each habit logged on at least 3 days and missing on at least 3 other logged days of the last `days` days: how much higher
 * (or lower) the sleep score of the following night and the recovery of the following morning were with it. Largest first.
 * Days never logged are left out: an empty day says nothing about a habit.
 */
export function habitEffects(data: Pick<Data, 'tags' | 'days' | 'sleep' | 'live' | 'profile'>, today: string, days = 60): HabitEffect[] {
  // days filled in only because the question of the day asked after a bad morning are left out: they are not a fair sample
  const logged = Object.keys(data.tags).filter((k) => k < today && k >= addDays(today, -days) && !data.tags[k].asked).sort();
  const out: HabitEffect[] = [];
  for (const [habit] of HABITS) {
    const withKeys = logged.filter((k) => data.tags[k].tags.includes(habit));
    const withoutKeys = logged.filter((k) => !data.tags[k].tags.includes(habit));
    if (withKeys.length < MIN_DAYS || withoutKeys.length < MIN_DAYS) continue;
    const after = (keys: string[], f: (next: string) => number | null) => keys.map((k) => f(addDays(k, 1))).filter((v): v is number => v !== null);
    const score = (k: string) => scoreOfDay(data, k)?.score ?? null;
    const rec = (k: string) => recoveryOf(data, k)?.score ?? null;
    const diff = (a: number[], b: number[]) => (a.length >= MIN_DAYS && b.length >= MIN_DAYS ? Math.round(mean(a)! - mean(b)!) : null);
    const sleep = diff(after(withKeys, score), after(withoutKeys, score));
    const recovery = diff(after(withKeys, rec), after(withoutKeys, rec));
    if (sleep === null && recovery === null) continue;
    out.push({ habit, withDays: withKeys.length, withoutDays: withoutKeys.length, sleep, recovery });
  }
  return out.sort((a, b) => Math.max(Math.abs(b.sleep ?? 0), Math.abs(b.recovery ?? 0)) - Math.max(Math.abs(a.sleep ?? 0), Math.abs(a.recovery ?? 0)));
}
