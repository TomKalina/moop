// The home screen widget on Android (TodayWidget.tsx, expo-widgets): after each read of the band the app hands it the numbers.
import { digest } from '../data/digest.ts';
import type { Data } from '../data/model.ts';
import { sleepGoalHours } from '../data/scores.ts';
import { LOCALE, t } from '../ui/i18n.ts';
import TodayWidget from './TodayWidget';

export const widgetAvailable = true;
/** Nothing to register at start: expo-widgets draws the widget from its own bundle and the last snapshot. */
export const registerWidget = () => {};

export async function updateWidget(data: Data) {
  const d = digest(data, Date.now());
  const goalMin = sleepGoalHours(new Date().getFullYear() - data.profile.birthYear) * 60;
  // a no-break space keeps a number and its unit on one line
  TodayWidget.updateSnapshot({
    recovery: d.recovery !== null ? `${d.recovery}\u00a0%` : '–',
    sleep: d.sleepMin !== null ? `${Math.floor(d.sleepMin / 60)}\u00a0h\u00a0${Math.round(d.sleepMin % 60)}` : '–',
    steps: d.steps.toLocaleString(LOCALE),
    recoveryShare: (d.recovery ?? 0) / 100,
    sleepShare: (d.sleepMin ?? 0) / goalMin,
    stepsShare: d.stepsGoal ? d.steps / d.stepsGoal : 0,
    recoveryLabel: t('Recovery').toUpperCase(), sleepLabel: t('Sleep').toUpperCase(), stepsLabel: t('Steps').toUpperCase(),
  });
}

/** expo-widgets has no "pin to home screen" request; the owner adds it from the launcher's widget list. */
export const pinWidget = async () => false;
