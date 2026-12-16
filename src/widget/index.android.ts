// The home screen widgets on Android (TodayWidget.tsx and RingWidget.tsx, expo-widgets): after each read of the band the app
// hands them the numbers, and draws the small one's rings into a picture.
import { Directory, File } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';

import { digest } from '../data/digest.ts';
import type { Data } from '../data/model.ts';
import { sleepGoalHours } from '../data/scores.ts';
import { LOCALE, t } from '../ui/i18n.ts';
import RingWidget from './RingWidget';
import { drawRings, encodePng, type Ring } from './ringsPng.ts';
import TodayWidget from './TodayWidget';

export const widgetAvailable = true;
/** Nothing to register at start: expo-widgets draws the widget from its own bundle and the last snapshot. */
export const registerWidget = () => {};

/** What the widget showed last: the same numbers are not drawn again (the rings picture costs the phone a noticeable moment). */
let shown = '';

export async function updateWidget(data: Data) {
  const d = digest(data, Date.now());
  const key = JSON.stringify([d.key, d.recovery, d.sleepMin, d.score, d.strain, d.target, LOCALE]);
  if (key === shown) return;
  shown = key;
  const goalMin = sleepGoalHours(new Date().getFullYear() - data.profile.birthYear) * 60;
  // a no-break space keeps a number and its unit on one line
  TodayWidget.updateSnapshot({
    recovery: d.recovery !== null ? `${d.recovery}\u00a0%` : '–',
    sleep: d.sleepMin !== null ? `${Math.floor(d.sleepMin / 60)}\u00a0h\u00a0${Math.round(d.sleepMin % 60)}` : '–',
    steps: d.strain !== null ? (d.target !== null ? `${d.strain}\u00a0/\u00a0${d.target}` : String(d.strain)) : '–',
    recoveryShare: (d.recovery ?? 0) / 100,
    sleepShare: (d.sleepMin ?? 0) / goalMin,
    stepsShare: d.strain !== null ? d.strain / (d.target ?? 100) : 0,
    recoveryLabel: t('Recovery').toUpperCase(), sleepLabel: t('Sleep').toUpperCase(), stepsLabel: t('Strain').toUpperCase(),
  });
  const image = await ringsFile([
    { share: (d.recovery ?? 0) / 100, color: '#0F9DB0' },
    { share: (d.score ?? 0) / 100, color: '#8C6CE8' },
    { share: d.strain !== null ? d.strain / (d.target ?? 100) : 0, color: '#E8553F' },
  ]).catch(() => '');
  RingWidget.updateSnapshot(d.recovery !== null
    ? { value: String(d.recovery), label: t('Recovery'), image }
    : d.score !== null
      ? { value: String(d.score), label: t('Sleep'), image }
      : { value: '–', label: 'MOOP', image });
}

/**
 * Draws the rings into a new file in the widgets' shared folder and removes the older ones: a new name each time, so the
 * launcher does not keep showing a cached picture of the same name.
 */
async function ringsFile(rings: Ring[]): Promise<string> {
  const dir = new Directory(widgetsDirectory.startsWith('file:') ? widgetsDirectory : `file://${widgetsDirectory}`);
  if (!dir.exists) dir.create({ intermediates: true });
  for (const old of dir.list()) if (old instanceof File && /^rings-\d+\.png$/.test(old.name)) { try { old.delete(); } catch { /* in use */ } }
  const file = new File(dir, `rings-${Date.now()}.png`);
  // about the widget's size on a phone screen; every pixel is computed in JavaScript, so not more
  const size = 200;
  await file.write(encodePng(drawRings(rings, size), size, size));
  return file.uri;
}

/** expo-widgets has no "pin to home screen" request; the owner adds it from the launcher's widget list. */
export const pinWidget = async () => false;
