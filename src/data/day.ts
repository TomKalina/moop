// The day in one place, for the rings on Today: how much strain the recovery allows, what the middle of the rings says at
// this hour, and one sentence of advice, all worked out on the phone. Pure, so day.test.mjs runs it under node.
import { addDays } from './model.ts';
import { recoveryBand } from './scores.ts';

/**
 * The strain the day's recovery allows, 0–100 on MOOP's strain scale: 30 plus a little over half the recovery, so a recovery of
 * 90 % allows 80 (a hard training), 66 % about 66 (a usual training day) and 20 % about 41 (light movement). Null without a
 * recovery. In the spirit of WHOOP's strain target, not its algorithm.
 */
export function strainTarget(recovery: number | null): number | null {
  return recovery === null ? null : Math.round(Math.min(85, Math.max(30, 30 + 0.55 * recovery)));
}

/** What the middle of the rings shows: the recovery in the morning, the strain so far by day, tonight's sleep in the evening. */
export type Centre = 'recovery' | 'strain' | 'sleep';
export function centreFor(hour: number, isToday: boolean, has: { recovery: boolean; strain: boolean }): Centre {
  if (!isToday) return has.recovery ? 'recovery' : 'strain';
  if (hour >= 20) return 'sleep';
  if (hour >= 11 && has.strain) return 'strain';
  return has.recovery ? 'recovery' : has.strain ? 'strain' : 'sleep';
}

/** The colour band of a recovery: green 67 and more, yellow 34–66, red 33 and less. */
export const recoveryTone = (score: number): 'ok' | 'warn' | 'danger' => {
  const b = recoveryBand(score);
  return b === 'good' ? 'ok' : b === 'middle' ? 'warn' : 'danger';
};

/** One sentence of advice for the day, as an English key for i18n. */
export function dayAdvice(recovery: number | null, strain: number | null, target: number | null, isToday: boolean): string | null {
  if (!isToday || recovery === null) return null;
  if (target !== null && strain !== null && strain >= target) return 'You have reached today\'s strain: now rest, and sleep well tonight.';
  const band = recoveryBand(recovery);
  if (band === 'good') return 'Well recovered: today you can train hard.';
  if (band === 'middle') return 'Recovered as usual: a normal training, not to the limit.';
  return 'Low recovery: today rather rest or move lightly.';
}

/** The seven days whose strip holds `day`: weeks counted back from today, so today is always the last cell of the newest one. */
export function weekOf(day: string, today: string): string[] {
  const back = Math.max(0, Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${day}T12:00:00`)) / 86_400_000));
  const end = addDays(today, -7 * Math.floor(back / 7));
  return Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
}
