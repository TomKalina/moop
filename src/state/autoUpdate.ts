// The owner's permission for MOOP firmware to update by itself and what became of the updates (rules: data/autoUpdate.ts). Kept
// under its own key, outside the band data. The store asks the server and installs (updateByItself there).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { AutoUpdate } from '../data/autoUpdate.ts';

const KEY = 'moop-firmware-auto';
let state: AutoUpdate = { on: false };
const listeners = new Set<() => void>();

export const loadAuto = () =>
  AsyncStorage.getItem(KEY).then((v) => { if (v) { state = { on: false, ...JSON.parse(v) }; listeners.forEach((fn) => fn()); } }).catch(() => {});

export const autoUpdate = () => state;

/** Changes it; resolves once it is stored, which a band about to leave its firmware waits for. */
export async function changeAuto(change: (a: AutoUpdate) => AutoUpdate): Promise<void> {
  const next = change(state);
  if (next === state) return;
  state = next;
  listeners.forEach((fn) => fn());
  await AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
}

export const useAutoUpdate = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);
