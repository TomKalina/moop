// The band linked to the phone, on Android: notifications to the band and the magic wand (the band's shake as a command). The
// settings, the foreground service that keeps the connection while either is on, the bridge from the notification listener
// (modules/moop-notify) to the band (notify/forward.ts decides, store.buzz sends), and from the band's shake to an action
// (notify/wand.ts). The browser has forward.ts with the same exports.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { forwardKind, type GroupId, type Posted } from '../notify/forward.ts';
import { shakeCounter, validHook, type WandAction } from '../notify/wand.ts';
import { t } from '../ui/i18n.ts';
import { buzz, getState, logNote, onShake, setKeepConnected, setShutter, subscribe } from './store.ts';

type Native = {
  isListenerEnabled(): boolean;
  startService(title: string, text: string): void;
  stopService(): void;
  mediaKey(code: number): void;
  ring(seconds: number): void;
  addListener(event: 'onNotification', fn: (e: Posted) => void): { remove(): void };
};
const native = requireOptionalNativeModule<Native>('MoopNotify');

/** `wand`: the shake does `actions[n - 1]` for n shakes; `hook` is the web address of the "webhook" action. */
export type ForwardState = { on: boolean; groups: GroupId[]; listener: boolean; wand: boolean; actions: WandAction[]; hook: string };
export const forwardAvailable = !!native;
const KEY = 'moop-forward';
const OWN = 'cz.kaln.moop';
let state: ForwardState = { on: false, groups: ['calls', 'sms', 'chat'], listener: false, wand: false, actions: ['playPause', 'next', 'findPhone'], hook: '' };
const listeners = new Set<() => void>();
const set = (patch: Partial<ForwardState>, save = true) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
  if (save) void AsyncStorage.setItem(KEY, JSON.stringify({ on: state.on, groups: state.groups, wand: state.wand, actions: state.actions, hook: state.hook })).catch(() => {});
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

/** What n shakes do. The web address gets an empty POST: the only network request besides the AI assistant, to the owner's own address. */
async function act(n: number) {
  const action = state.actions[n - 1] ?? 'none';
  logNote(`wand: ${n} shake${n > 1 ? 's' : ''} → ${action}`);
  if (!native) return;
  if (action === 'playPause') native.mediaKey(85);
  else if (action === 'next') native.mediaKey(87);
  else if (action === 'previous') native.mediaKey(88);
  else if (action === 'findPhone') native.ring(8);
  else if (action === 'webhook' && validHook(state.hook)) {
    await fetch(state.hook.trim(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'MOOP', shakes: n }) })
      .then((r) => logNote(`wand: web address answered ${r.status}`)).catch((e: unknown) => logNote(`wand: web address failed: ${e instanceof Error ? e.message : String(e)}`));
  }
}
const counter = shakeCounter((n) => void act(n));
let shakeOff: (() => void) | null = null;
/** The band sends the shake only in its camera mode; it is switched on whenever the band connects while the wand is on. */
let lastConn = '';
let storeOff: (() => void) | null = null;

/** The service and the listeners on, as the settings say; the service only while the app is in front (Android forbids it from behind). */
function apply() {
  if (!native) return;
  const listener = native.isListenerEnabled();
  if (listener !== state.listener) set({ listener }, false);
  const linked = state.on || state.wand;
  if (linked && AppState.currentState === 'active') native.startService(t('MOOP is connected to the band'), state.on ? t('Notifications go to the band as a buzz') : t('Shake the band to control the phone'));
  if (!linked) native.stopService();
  setKeepConnected(linked);
  if (state.on) subscription ??= native.addListener('onNotification', onPosted);
  else { subscription?.remove(); subscription = null; }
  if (state.wand) {
    shakeOff ??= onShake((at) => counter(at));
    storeOff ??= subscribe(() => {
      const conn = getState().conn;
      if (conn === 'on' && lastConn !== 'on' && state.wand) void setShutter(true);
      lastConn = conn;
    });
    if (getState().conn === 'on') void setShutter(true);
  } else {
    shakeOff?.(); shakeOff = null;
    storeOff?.(); storeOff = null;
    if (getState().conn === 'on' && getState().data.band.shutter) void setShutter(false);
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

export async function setWand(on: boolean) {
  if (on) await Notifications.requestPermissionsAsync().catch(() => {});
  set({ wand: on });
  apply();
}
export const setWandAction = (n: 1 | 2 | 3, action: WandAction) => { const actions = [...state.actions]; actions[n - 1] = action; set({ actions }); };
export const setWandHook = (hook: string) => set({ hook });
/** Runs what n shakes do, for trying it out from the settings. */
export const tryWand = (n: number) => act(n);
