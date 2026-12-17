// The colour scheme the user picked. Kept under its own key, outside the band data, so "delete the data" keeps it.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Appearance, AppState } from 'react-native';

import { readAppearance, type AppearanceChoice } from '../ui/design';

const KEY = 'moop-theme';
let choice = readAppearance(null);
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export async function loadTheme() {
  const initial = choice;
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  if (choice !== initial || raw === null) return;
  const next = readAppearance(raw);
  if (raw === 'neon') return setAppearance(next);
  choice = next;
  emit();
}

export function setAppearance(next: AppearanceChoice) {
  if (next.design === choice.design && next.mode === choice.mode) return;
  choice = next;
  emit();
  void AsyncStorage.setItem(KEY, `${next.design}:${next.mode}`).catch(() => {});
}

export const useAppearance = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => choice);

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
