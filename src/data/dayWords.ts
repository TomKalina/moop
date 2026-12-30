// The day in a few plain sentences, put together on the phone from the numbers the screens show: no AI, no network, always in
// the app's language. English keys for i18n with their values. Pure.
import { addDays, type Data, dayKey } from './model.ts';
import { hoursMinutes } from './digest.ts';
import { strainTarget } from './day.ts';
import { recoveryOf, scoreOfDay, sleepOf, stageMinutes, summarize } from './scores.ts';
import { sleepNeed, strainOf } from './strain.ts';

export type Sentence = { id: string; text: string; vars: Record<string, string | number> };

/** "38 min", "7 h 12 min" */
const long = (min: number) => (min < 60 ? `${Math.round(min)} min` : hoursMinutes(min));

/** Fewer steps than this today is a morning: nothing to say of them yet. */
const STEPS_WORTH = 1000;

/** Sleep, heart and recovery, strain, steps, workouts and tonight's sleep of the day `key`; what the band has no data for is left out. */
export function dayWords(data: Data, key: string, today: string): Sentence[] {
  const out: Sentence[] = [];
  const say = (id: string, text: string, vars: Sentence['vars'] = {}) => out.push({ id, text, vars });
  const isToday = key === today;
  const asleep = (k: string) => { const n = sleepOf(data, k).night; return n ? stageMinutes(n).asleep : null; };

  const slept = asleep(key);
  const score = scoreOfDay(data, key)?.score;
  if (slept !== null && score !== undefined) {
    const earlier = Array.from({ length: 7 }, (_, i) => asleep(addDays(key, -1 - i))).filter((x) => x !== null);
    const diff = earlier.length >= 3 ? Math.round(slept - earlier.reduce((a, b) => a + b, 0) / earlier.length) : null;
    const vars = { t: long(slept), score };
    if (diff === null) say('sleep', 'Sleep: {t}, score {score} of 100.', vars);
    else if (diff >= 15) say('sleep', 'Sleep: {t}, {d} longer than usual; score {score} of 100.', { ...vars, d: long(diff) });
    else if (diff <= -15) say('sleep', 'Sleep: {t}, {d} shorter than usual; score {score} of 100.', { ...vars, d: long(-diff) });
    else say('sleep', 'Sleep: {t}, about as long as usual; score {score} of 100.', vars);
  }

  const rec = recoveryOf(data, key);
  if (rec) {
    const d = rec.restingHr - rec.baseResting;
    const vars = { n: rec.restingHr, r: rec.score };
    if (d >= 3) say('heart', 'Resting heart rate is {n} bpm, {d} above your usual, and recovery is {r} %.', { ...vars, d });
    else if (d <= -3) say('heart', 'Resting heart rate is {n} bpm, {d} below your usual, and recovery is {r} %.', { ...vars, d: -d });
    else say('heart', 'Resting heart rate is {n} bpm, as usual, and recovery is {r} %.', vars);
  }

  const strain = strainOf(data, key)?.score ?? 0;
  const target = strainTarget(rec?.score ?? null);
  // marked as feeling ill: no strain to catch up with
  if (strain > 0 && !data.tags[key]?.tags.includes('sick')) {
    if (target === null) say('strain', isToday ? 'Strain so far is {n} of 100.' : 'Strain was {n} of 100.', { n: strain });
    else if (isToday ? strain >= target : strain > target) say('strain', isToday ? 'Strain is {n}, which is all your recovery allows today ({m}).' : 'Strain was {n}, more than your recovery allowed ({m}).', { n: strain, m: target });
    else say('strain', isToday ? 'Strain so far is {n}; your recovery allows {m} today.' : 'Strain was {n}; your recovery allowed {m}.', { n: strain, m: target });
  }

  const d = data.days[key];
  const steps = d ? summarize(data, d, today).steps : 0;
  const goal = data.goals.steps;
  if (steps > 0 && steps >= goal) say('steps', 'Step goal reached: {n} steps.', { n: steps });
  else if (isToday && steps >= STEPS_WORTH) say('steps', 'Steps so far: {n}, {m} left to the goal.', { n: steps, m: goal - steps });
  else if (!isToday && steps > 0) say('steps', 'Steps: {n}, {p} % of the goal.', { n: steps, p: Math.round((100 * steps) / goal) });

  const minutes = Math.round(data.workouts.filter((w) => dayKey(w.start) === key).reduce((n, w) => n + w.seconds, 0) / 60);
  if (minutes) say('workouts', 'Workouts: {t}.', { t: long(minutes) });

  // the need alone says nothing about the day
  if (isToday && out.length) say('tonight', 'Tonight you need about {t} of sleep.', { t: long(sleepNeed(data, key).minutes) });
  return out;
}
