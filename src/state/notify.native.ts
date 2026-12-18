// Local notifications on iOS (expo-notifications; Android has notify.android.ts without Firebase): the morning summary after the first read of the band with last night's sleep, the
// weekly summary after a read on Sunday evening (or Monday morning), and a daily bedtime reminder before the usual time of
// falling asleep. Both made on the phone; nothing is sent. Off until the owner
// turns them on (Me → Notifications), which asks Android for the permission.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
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

Notifications.setNotificationHandler({
  // the running workout updates its notification every few seconds: no banner for that one
  handleNotification: async (n) => ({ shouldShowBanner: n.request.identifier !== 'workout', shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export const loadNotify = () =>
  AsyncStorage.getItem(KEY).then((v) => { if (v) { state = { ...state, ...JSON.parse(v) }; listeners.forEach((fn) => fn()); } }).catch(() => {});
export const useNotify = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);

async function allowed() {
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'MOOP', importance: Notifications.AndroidImportance.DEFAULT });
  const now = await Notifications.getPermissionsAsync();
  return now.granted || (await Notifications.requestPermissionsAsync()).granted;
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

/** A tap on a reminder opens the screen it names (the calm-down one opens guided breathing). */
export function listenTaps(open: (url: string) => void) {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const url = r.notification.request.content.data?.url;
    if (typeof url === 'string') open(url);
  });
  return () => sub.remove();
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
  if (state.bedtimeId) await Notifications.cancelScheduledNotificationAsync(state.bedtimeId).catch(() => {});
  if (!on) { set({ bedtime: false, bedtimeId: undefined, bedtimeAt: undefined }); return true; }
  if (!(await allowed())) return false;
  const { hour, minute } = reminderTime(data, Date.now());
  const id = await Notifications.scheduleNotificationAsync({
    content: { title: t('Time to wind down'), body: t('Your usual bedtime is in 30 minutes. Put the phone away and keep the band on.') },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL },
  });
  set({ bedtime: true, bedtimeId: id, bedtimeAt: `${hour}:${String(minute).padStart(2, '0')}` });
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
    await Notifications.scheduleNotificationAsync({ content: { title: t('Good morning'), body: parts.join(' · ') }, trigger: null }).catch(() => {});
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
      await Notifications.scheduleNotificationAsync({ content: { title: t('Your week'), body: `${parts.join(' · ')}. ${t('Against the week before, averages a day.')}` }, trigger: null }).catch(() => {});
    }
  }
  const stress = recentStress(data, now);
  if (stressReminderDue(stress, state.stress ?? 0, now, state.lastStress)) {
    set({ lastStress: now });
    await Notifications.scheduleNotificationAsync({
      content: { title: t('Stress is high ({n})', { n: stress!.value }), body: t('Two minutes of slow breathing? Tap to start.'), data: { url: '/relax' } },
      trigger: null,
    }).catch(() => {});
  }
  if (state.bedtime) {
    const { hour: h, minute } = reminderTime(data, now);
    if (state.bedtimeAt !== `${h}:${String(minute).padStart(2, '0')}`) await setBedtime(true, data).catch(() => {});
  }
}
