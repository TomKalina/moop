// The time for screens. A value worked out from Date.now() inside a component is kept by the React Compiler until something
// else changes, so a screen left open over midnight went on showing yesterday as Today. These hooks redraw a screen only when
// its unit (day, hour or minute) changes, and at once when the app comes back from the background.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { dayKey } from '../data/model.ts';

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

const tick = () => listeners.forEach((fn) => fn());
function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!timer) {
    // a tick every 15 s; a screen redraws only when its own unit has changed
    timer = setInterval(tick, 15_000);
    AppState.addEventListener('change', (st) => { if (st === 'active') tick(); });
  }
  return () => { listeners.delete(fn); };
}

// the snapshots are plain strings and numbers, equal for as long as the unit lasts
const day = () => dayKey(Date.now());
const hour = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d.getTime(); };
const minute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** Today's key, renewed at midnight and on a return to the app. */
export const useToday = () => useSyncExternalStore(subscribe, day);
/** The start of this hour (or minute), renewed when it changes; compute times on screen from it. */
export const useClock = (unit: 'hour' | 'minute') => useSyncExternalStore(subscribe, unit === 'hour' ? hour : minute);
