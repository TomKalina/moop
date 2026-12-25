// Sending the band's days to the owner's Intervals.icu account: off until the owner enters a key and turns it on, then after
// every read of the band. The key is kept in the keystore (state/secret), never in the app's plain storage or the log.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { Data } from '../data/model.ts';
import { IntervalsError, remember, type Sent, upload } from '../health/intervals.ts';
import { getSecret, setSecret } from './secret';

export type IntervalsState = { on: boolean; hasKey: boolean; busy: boolean; lastAt?: number; lastDays?: number; error?: string };

const KEY = 'moop-intervals';
const SECRET = 'moop-intervals-key';
let state: IntervalsState = { on: false, hasKey: false, busy: false };
let sent: Sent = {};
/** Counts the disconnects: a send that was under way during one must not bring anything back. */
let round = 0;
const listeners = new Set<() => void>();
const save = () => {
  const { on, lastAt, lastDays } = state;
  return AsyncStorage.setItem(KEY, JSON.stringify({ on, lastAt, lastDays, sent })).catch(() => {});
};
const set = (patch: Partial<IntervalsState>) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()); };

export async function loadIntervals() {
  try {
    const [saved, key] = await Promise.all([AsyncStorage.getItem(KEY), getSecret(SECRET)]);
    const { sent: before, ...rest } = JSON.parse(saved ?? '{}') as Partial<IntervalsState> & { sent?: Sent };
    sent = before ?? {};
    set({ ...rest, hasKey: !!key, on: !!rest.on && !!key });
  } catch { /* stays off */ }
}

export const useIntervals = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);

/** Sends the last week; true when Intervals.icu took it (also when nothing was new). */
export async function sendToIntervals(data: Data): Promise<boolean> {
  if (state.busy) return false;
  const mine = round;
  set({ busy: true, error: undefined });
  try {
    const key = await getSecret(SECRET);
    if (mine !== round) return false;
    if (!key) { set({ busy: false, on: false, hasKey: false }); return false; }
    const now = Date.now();
    const written = await upload(data, now, key, sent);
    if (mine !== round) return false;
    sent = remember(sent, written, now);
    set({ busy: false, lastAt: now, lastDays: written.length });
    await save();
    return true;
  } catch (e) {
    if (mine !== round) return false;
    set({ busy: false, error: e instanceof IntervalsError ? e.message : 'Intervals.icu did not take the data. MOOP tries again after the next read.' });
    return false;
  }
}

/** Keeps the key and tries it at once with the last week; it stays on only when Intervals.icu accepted it. */
export async function connectIntervals(key: string, data: Data) {
  if (state.busy || !key.trim()) return;
  try { await setSecret(SECRET, key.trim()); } catch { set({ error: 'The key could not be saved on this phone.' }); return; }
  set({ hasKey: true });
  const mine = round;
  const ok = await sendToIntervals(data);
  if (mine !== round) return;
  if (ok) set({ on: true });
  else { await setSecret(SECRET, '').catch(() => {}); set({ hasKey: false, on: false }); }
  await save();
}

/** Stops sending and forgets the key; with `all` also what was sent when. What Intervals.icu already has stays there. */
export async function disconnectIntervals(all = false) {
  round++;
  if (all) sent = {};
  await setSecret(SECRET, '').catch(() => {});
  set({ on: false, hasKey: false, busy: false, error: undefined, lastAt: undefined, lastDays: undefined });
  await save();
}

/** True while data are being sent (a background read waits for it before the app is put away). */
export const intervalsBusy = () => state.busy;

/** Whether days are sent after each read. */
export const intervalsOn = () => state.on;

/** Called by the store after each read of the band. */
export function intervalsAfterSync(data: Data) {
  if (state.on) void sendToIntervals(data);
}
