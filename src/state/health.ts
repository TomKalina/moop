// Sending the band's data to Health Connect: off until the owner turns it on, then after every read of the band. Kept under its
// own key, outside the band data. Nothing leaves the phone: Health Connect is a store on the device.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { Data } from '../data/model.ts';
import { askHealth, grantedHealth, healthAvailable, healthStatus, writeHealth } from '../health/connect';
import { busy, done } from './stall.ts';
import { healthRecords } from '../health/records.ts';

/** `refused`: the record types Health Connect did not take at the last send. */
export type HealthState = { on: boolean; busy: boolean; lastAt?: number; lastCount?: number; lastMs?: number; error?: string; refused?: string[] };

const KEY = 'moop-health';
let state: HealthState = { on: false, busy: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<HealthState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
  const { on, lastAt, lastCount } = state;
  void AsyncStorage.setItem(KEY, JSON.stringify({ on, lastAt, lastCount })).catch(() => {});
};

export const loadHealth = () =>
  AsyncStorage.getItem(KEY).then((v) => { if (v) { state = { ...state, ...JSON.parse(v), busy: false }; listeners.forEach((fn) => fn()); } }).catch(() => {});

export const useHealth = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Writes to Health Connect, only the types the owner allowed: what changed since the last send, or the whole week (`full`). */
export async function sendToHealth(data: Data, full = false) {
  if (!healthAvailable || state.busy) return;
  set({ busy: true, error: undefined, refused: undefined });
  try {
    const types = await grantedHealth();
    if (!types.length) { set({ busy: false, error: 'Health Connect has no permission from MOOP. Turn it on again.' }); return; }
    const t0 = Date.now();
    busy('Health Connect');
    const { written, failed } = await writeHealth(healthRecords(data, t0, types, 7, full ? undefined : state.lastAt)).finally(() => done('Health Connect'));
    set({ busy: false, lastAt: t0, lastCount: written, lastMs: Date.now() - t0, refused: failed.length ? failed : undefined });
  } catch (e) {
    set({ busy: false, error: message(e) });
  }
}

/** Turning it on asks Android for the permissions and sends the last week at once. */
export async function enableHealth(data: Data) {
  if (!healthAvailable) return;
  try {
    const status = await healthStatus();
    if (status !== 'ok') { set({ error: status === 'update' ? 'Update Health Connect from Google Play first.' : 'Health Connect is not on this phone. Install it from Google Play.' }); return; }
    const types = await askHealth();
    if (!types.length) { set({ on: false, error: 'No permission was given, so nothing is sent.' }); return; }
    set({ on: true, error: undefined });
    await sendToHealth(data, true);
  } catch (e) {
    set({ error: message(e) });
  }
}

/** Stops sending. What is already in Health Connect stays there; the owner deletes it in Health Connect. */
export const disableHealth = () => set({ on: false, error: undefined });

/** True while records are being written (a background read waits for it before the app is put away). */
export const healthBusy = () => state.busy;

/** Called by the store after each read of the band. */
export function afterSync(data: Data) {
  if (state.on) void sendToHealth(data);
}
