// Local notifications on Android, through MOOP's own module (modules/moop-notify): no Firebase, no Google Play Services, which
// expo-notifications would bring and F-Droid does not accept. iOS has notify.native.ts with expo-notifications. The morning summary after the first read of the band with last night's sleep, the
// weekly summary after a read on Sunday evening (or Monday morning), and a daily bedtime reminder before the usual time of
// falling asleep. Both made on the phone; nothing is sent. Off until the owner
// turns them on (Me → Notifications), which asks Android for the permission.
import AsyncStorage from '@react-native-async-storage/async-storage';
import MoopNotify from '../../modules/moop-notify';
import { useSyncExternalStore } from 'react';

import { digest, hoursMinutes, recentStress, reminderTime, stressReminderDue, weekDigest, weekToSum } from '../data/digest.ts';
import type { Data } from '../data/model.ts';
import { LOCALE, t } from '../ui/i18n.ts';

/** `stress`: the threshold for the calm-down reminder, 0 off. */
export type NotifyState = { morning: boolean; bedtime: boolean; weekly?: boolean; stress?: number; lastMorning?: string; lastWeek?: string; lastStress?: number; bedtimeAt?: string; bedtimeId?: string };

export const notifyAvailable = true;
const KEY = 'moop-notify';
const CHANNEL = 'moop';
let state: NotifyState = { morning: false, bedtime: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<NotifyState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
  void AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
};

/** The bedtime reminder's id in the native module: one daily reminder, replaced when the time moves. */
const BEDTIME = 'bedtime';
const BEDTIME_TITLE = 'Time to wind down';
const BEDTIME_BODY = 'Your usual bedtime is in 30 minutes. Put the phone away and keep the band on.';

export const loadNotify = () =>
  AsyncStorage.getItem(KEY).then((v) => {
    if (!v) return;
    state = { ...state, ...JSON.parse(v) };
    listeners.forEach((fn) => fn());
    // a reminder set by an older version lived in expo-notifications: set it again in the module, at the stored time
    const at = state.bedtime && state.bedtimeAt?.match(/^(\d+):(\d+)$/);
    if (at) {
      MoopNotify.channel(CHANNEL, 'MOOP', false);
      MoopNotify.daily(BEDTIME, CHANNEL, t(BEDTIME_TITLE), t(BEDTIME_BODY), Number(at[1]), Number(at[2]));
    }
  }).catch(() => {});
export const useNotify = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);

async function allowed() {
  MoopNotify.channel(CHANNEL, 'MOOP', false);
  return (await MoopNotify.granted()) || MoopNotify.request();
}

/** Turning it on asks for the permission; false when the owner refuses. */
export async function setMorning(on: boolean) {
  if (on && !(await allowed())) return false;
  set({ morning: on });
  return true;
}

/** The calm-down reminder at a stress level (60, 70 or 80), or 0 for off. */
export async function setStressReminder(threshold: number) {
  if (threshold > 0 && !(await allowed())) return false;
  set({ stress: threshold });
  return true;
}

/** A tap on a reminder opens its screen as a moop:// link, which the router follows by itself; nothing to listen to here. */
export function listenTaps(open: (url: string) => void) {
  void open;
  return () => {};
}

export async function setWeekly(on: boolean) {
  if (on && !(await allowed())) return false;
  set({ weekly: on });
  return true;
}

/** "Sleep 7 h 5 min (+22 min) · 9,840 steps (+12 %) · resting 53 (−1)" */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

/** Schedules (or moves) the daily reminder to the time from the last nights; cancels it when off. */
export async function setBedtime(on: boolean, data: Data) {
  MoopNotify.cancelDaily(BEDTIME);
  if (!on) { set({ bedtime: false, bedtimeId: undefined, bedtimeAt: undefined }); return true; }
  if (!(await allowed())) return false;
  const { hour, minute } = reminderTime(data, Date.now());
  MoopNotify.daily(BEDTIME, CHANNEL, t(BEDTIME_TITLE), t(BEDTIME_BODY), hour, minute);
  set({ bedtime: true, bedtimeId: BEDTIME, bedtimeAt: `${hour}:${String(minute).padStart(2, '0')}` });
  return true;
}

/**
 * After each read of the band (also in the background): the morning summary once a day, between 5:00 and 12:00, as soon as last
 * night's sleep is there; and the bedtime reminder follows the usual bedtime when that moved.
 */
export async function notifyAfterSync(data: Data) {
  const now = Date.now();
  const g = digest(data, now);
  const hour = new Date(now).getHours();
  if (state.morning && state.lastMorning !== g.key && hour >= 5 && hour < 12 && g.sleepMin !== null) {
    const parts = [
      g.recovery !== null ? t('Recovery {n} %', { n: g.recovery }) : null,
      t('sleep {t}', { t: hoursMinutes(g.sleepMin) }),
      g.score !== null ? t('score {n}', { n: g.score }) : null,
    ].filter(Boolean);
    set({ lastMorning: g.key });
    MoopNotify.show('morning', CHANNEL, t('Good morning'), parts.join(' · '), null, false);
  }
  const week = weekToSum(now);
  if (state.weekly && week && state.lastWeek !== week) {
    const w = weekDigest(data, week);
    const parts = [
      w.sleepMin !== null ? `${t('Sleep')} ${hoursMinutes(w.sleepMin)}${w.sleepDiff !== null ? ` (${signed(w.sleepDiff)} min)` : ''}` : null,
      w.steps !== null ? `${t('{n} steps', { n: w.steps.toLocaleString(LOCALE) })}${w.stepsPct !== null ? ` (${signed(w.stepsPct)} %)` : ''}` : null,
      w.resting !== null ? `${t('resting')} ${w.resting}${w.restingDiff !== null ? ` (${signed(w.restingDiff)})` : ''}` : null,
    ].filter(Boolean);
    if (parts.length) {
      set({ lastWeek: week });
      MoopNotify.show('weekly', CHANNEL, t('Your week'), `${parts.join(' · ')}. ${t('Against the week before, averages a day.')}`, null, false);
    }
  }
  const stress = recentStress(data, now);
  if (stressReminderDue(stress, state.stress ?? 0, now, state.lastStress)) {
    set({ lastStress: now });
    MoopNotify.show('stress', CHANNEL, t('Stress is high ({n})', { n: stress!.value }), t('Two minutes of slow breathing? Tap to start.'), 'moop://relax', false);
  }
  if (state.bedtime) {
    const { hour: h, minute } = reminderTime(data, now);
    if (state.bedtimeAt !== `${h}:${String(minute).padStart(2, '0')}`) await setBedtime(true, data).catch(() => {});
  }
}
