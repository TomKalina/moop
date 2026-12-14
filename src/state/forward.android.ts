// Phone notifications to the band, on Android: the settings, the foreground service that keeps the connection, and the bridge
// from the notification listener (modules/moop-notify) to the band (notify/forward.ts decides, store.buzz sends). The browser
// has forward.ts with the same exports.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { forwardKind, type GroupId, type Posted } from '../notify/forward.ts';
import { t } from '../ui/i18n.ts';
import { buzz, getState, logNote, setKeepConnected } from './store.ts';

type Native = {
  isListenerEnabled(): boolean;
  startService(title: string, text: string): void;
  stopService(): void;
  addListener(event: 'onNotification', fn: (e: Posted) => void): { remove(): void };
};
const native = requireOptionalNativeModule<Native>('MoopNotify');

export type ForwardState = { on: boolean; groups: GroupId[]; listener: boolean };
export const forwardAvailable = !!native;
const KEY = 'moop-forward';
const OWN = 'cz.kaln.moop';
let state: ForwardState = { on: false, groups: ['calls', 'sms', 'chat'], listener: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<ForwardState>, save = true) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
  if (save) void AsyncStorage.setItem(KEY, JSON.stringify({ on: state.on, groups: state.groups })).catch(() => {});
};
export const useForward = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);

const last = new Map<string, number>();
let subscription: { remove(): void } | null = null;
let sent = 0;

function onPosted(p: Posted) {
  const kind = forwardKind(p, OWN, new Set(state.groups), getState().data.band.messageTypes ?? [], last);
  if (kind === null) return;
  sent++;
  if (sent === 1 || sent % 25 === 0) logNote(`notification to the band: kind ${kind} (${sent} so far)`);
  void buzz(kind);
}

/** The service and the listener on, as the settings say; only while the app is in front (Android forbids it from behind). */
function apply() {
  if (!native) return;
  const listener = native.isListenerEnabled();
  if (listener !== state.listener) set({ listener }, false);
  if (state.on) {
    if (AppState.currentState === 'active') native.startService(t('MOOP is connected to the band'), t('Notifications go to the band as a buzz'));
    subscription ??= native.addListener('onNotification', onPosted);
    setKeepConnected(true);
  } else {
    native.stopService();
    subscription?.remove();
    subscription = null;
    setKeepConnected(false);
  }
}

export async function loadForward() {
  if (!native) return;
  try { const v = await AsyncStorage.getItem(KEY); if (v) state = { ...state, ...(JSON.parse(v) as Partial<ForwardState>) }; } catch { /* defaults */ }
  apply();
  // coming back from the system settings: notification access may have been granted
  AppState.addEventListener('change', (s) => { if (s === 'active') apply(); });
}

export async function setForward(on: boolean) {
  // the service's notification needs the permission on Android 13 and newer; without it the service still runs, unseen
  if (on) await Notifications.requestPermissionsAsync().catch(() => {});
  set({ on });
  apply();
}

export const setGroup = (id: GroupId, on: boolean) => set({ groups: on ? [...new Set([...state.groups, id])] : state.groups.filter((g) => g !== id) });

export const openListenerSettings = () => startActivityAsync(ActivityAction.NOTIFICATION_LISTENER_SETTINGS).catch(() => {});
