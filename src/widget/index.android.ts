// The home screen widget on Android (TodayWidget.tsx, expo-widgets): after each read of the band the app hands it the numbers.
import { digest } from '../data/digest.ts';
import type { Data } from '../data/model.ts';
import { LOCALE, t } from '../ui/i18n.ts';
import TodayWidget from './TodayWidget';

export const widgetAvailable = true;
/** Nothing to register at start: expo-widgets draws the widget from its own bundle and the last snapshot. */
export const registerWidget = () => {};

export async function updateWidget(data: Data) {
  const d = digest(data, Date.now());
  TodayWidget.updateSnapshot({
    recovery: d.recovery !== null ? `${d.recovery} %` : '–',
    sleep: d.sleepMin !== null ? `${Math.floor(d.sleepMin / 60)}:${String(Math.round(d.sleepMin % 60)).padStart(2, '0')}` : '–',
    steps: d.steps.toLocaleString(LOCALE),
    recoveryLabel: t('Recovery'), sleepLabel: t('Sleep'), stepsLabel: t('Steps'),
  });
}

/** expo-widgets has no "pin to home screen" request; the owner adds it from the launcher's widget list. */
export const pinWidget = async () => false;
