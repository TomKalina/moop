// The band as a magic wand: the band recognises a shake of the wrist by itself (its camera-shutter gesture) and tells the phone.
// Shakes close together are counted, so one, two and three shakes are three commands. Pure, so the tests run it under node.

export type WandAction = 'none' | 'playPause' | 'next' | 'previous' | 'findPhone' | 'webhook';
export const WAND_ACTIONS: { id: WandAction; label: string }[] = [
  { id: 'none', label: 'Nothing' },
  { id: 'playPause', label: 'Play or pause music' },
  { id: 'next', label: 'Next track' },
  { id: 'previous', label: 'Previous track' },
  { id: 'findPhone', label: 'Ring the phone' },
  { id: 'webhook', label: 'Call a web address (e.g. Home Assistant)' },
];

/** The quiet time after the last shake before the count is taken. */
export const SETTLE_MS = 1200;
export const MAX_SHAKES = 3;

/**
 * Counts shakes: `shake(at)` for each one; the callback gets the count once SETTLE_MS passed without another (at most
 * MAX_SHAKES: a fourth shake counts as three). Timers are passed in so the tests run without waiting.
 */
export function shakeCounter(done: (count: number) => void, timers: { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void } = { set: setTimeout, clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }) {
  let count = 0;
  let timer: unknown = null;
  return (_at: number) => {
    count = Math.min(MAX_SHAKES, count + 1);
    if (timer !== null) timers.clear(timer);
    timer = timers.set(() => { const n = count; count = 0; timer = null; done(n); }, SETTLE_MS);
  };
}

/** A web address the owner may call: http(s) only, so a typo cannot open anything else. */
export const validHook = (url: string) => /^https?:\/\/[^\s/]+(\/\S*)?$/i.test(url.trim());
