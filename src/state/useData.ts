// The stored data for a screen. Expo Router keeps the screens under the open one and the other tabs mounted and does not freeze
// them, so each new data used to redraw all of them, charts and trends included, while only one is seen. A screen that is not in
// view keeps the data it last showed and catches up when it comes back.
import { useIsFocused } from 'expo-router';
import { useRef } from 'react';

import type { Data } from '../data/model.ts';
import { useApp } from './store.ts';

export function useData(): Data {
  const focused = useIsFocused();
  const held = useRef<Data | null>(null);
  return useApp((s) => {
    if (focused || !held.current) held.current = s.data;
    return held.current;
  });
}
