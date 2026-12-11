// The colour scheme the user picked. Kept under its own key, outside the band data, so "delete the data" keeps it.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { THEME_CHOICES, type ThemeChoice } from '../ui/theme';

const KEY = 'moop-theme';
let choice: ThemeChoice = 'system';
/** The screen to show again after the switch remounts the app (the phone would start over at Today). */
let returnTo: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export const loadTheme = () =>
  AsyncStorage.getItem(KEY).then((v) => { if (THEME_CHOICES.includes(v as ThemeChoice) && v !== choice) { choice = v as ThemeChoice; emit(); } }).catch(() => {});

export function setTheme(next: ThemeChoice, from: string) {
  if (next === choice) return;
  choice = next;
  returnTo = from;
  emit();
  void AsyncStorage.setItem(KEY, next).catch(() => {});
}

export const useThemeChoice = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => choice);

export function takeReturnTo() {
  const r = returnTo;
  returnTo = null;
  return r;
}
