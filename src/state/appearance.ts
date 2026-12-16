// The colour scheme the user picked. Kept under its own key, outside the band data, so "delete the data" keeps it.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Appearance, AppState } from 'react-native';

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

/**
 * The phone's light or dark mode, taken only while the app is in front and once it has held for a moment. Android can report
 * the other mode for an instant while the app comes back from the background, and every change remounts the whole app (the
 * root layout keys on the theme), which froze the menu after a return.
 */
export function useSteadyScheme() {
  const [scheme, setScheme] = useState(() => Appearance.getColorScheme());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (AppState.currentState === 'active') setScheme(Appearance.getColorScheme()); }, 600);
    };
    const a = Appearance.addChangeListener(check);
    const b = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => { clearTimeout(timer); a.remove(); b.remove(); };
  }, []);
  return scheme;
}
