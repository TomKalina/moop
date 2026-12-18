// While a workout runs, a quiet notification that cannot be swiped away shows the sport, the time and the live heart rate, so
// the lock screen tells them without opening the app. It ends with the workout. iOS only (expo-notifications); Android has
// workoutNotice.android.ts, the browser workoutNotice.ts.
import * as Notifications from 'expo-notifications';

import { t } from '../ui/i18n.ts';
import { sport } from '../ui/kit.tsx';
import { getState, subscribe } from './store.ts';

const ID = 'workout';
const CHANNEL = 'moop-workout';
const EVERY_MS = 5_000;

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s % 60).padStart(2, '0')}`;
};

let started = false;
/** Starts watching the workout state; called once from the root layout. */
export function startWorkoutNotice() {
  if (started) return;
  started = true;
  let shown = false;
  let allowed: boolean | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const show = async () => {
    const { training, liveHr } = getState();
    if (!training) return;
    if (allowed === null) {
      await Notifications.setNotificationChannelAsync(CHANNEL, { name: t('Workout in progress'), importance: Notifications.AndroidImportance.LOW, sound: null, vibrationPattern: null });
      const p = await Notifications.getPermissionsAsync();
      allowed = p.granted || (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!allowed || !getState().training) return;
    const now = training.state === 'paused' ? (training.pausedAt ?? Date.now()) : Date.now();
    const time = clock(now - training.startedAt - training.pausedMs);
    const body = [time, liveHr ? `${liveHr} bpm` : null, training.state === 'paused' ? t('Paused') : null].filter(Boolean).join(' · ');
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { title: sport(training.type), body, sticky: true, autoDismiss: false, priority: Notifications.AndroidNotificationPriority.LOW },
      trigger: { channelId: CHANNEL },
    });
    shown = true;
  };

  const sync = () => {
    const on = !!getState().training;
    if (on && !timer) {
      void show().catch(() => {});
      timer = setInterval(() => void show().catch(() => {}), EVERY_MS);
    } else if (!on && timer) {
      clearInterval(timer);
      timer = null;
      if (shown) { shown = false; void Notifications.dismissNotificationAsync(ID).catch(() => {}); }
    }
  };
  subscribe(sync);
  sync();
}
