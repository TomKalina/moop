// Finds the start-up freeze the owner feels: a timer that should tick every 100 ms notes in the communication log when it came
// much later, with what the app was doing then. Only JavaScript work shows up; a freeze with no line here is on the native side.
import { AppState } from 'react-native';

let doing = 'start';
let since = Date.now();
/** What the app is busy with now, for the next stall line; `done` goes back to idle. */
export function busy(what: string) { doing = what; since = Date.now(); }
export function done(what: string) { if (doing === what) busy('idle'); }
/** `busy` only when nothing else is named (a save during a read stays "reading"); true when it took the name. */
export function busyIfIdle(what: string) { if (doing !== 'idle') return false; busy(what); return true; }

const TICK = 100;
const STALL = 400;
let timer: ReturnType<typeof setInterval> | null = null;

/** Starts watching; `note` writes a line to the communication log. */
export function watchStalls(note: (text: string) => void) {
  if (timer) return;
  const t0 = Date.now();
  let last = t0;
  // timers sleep while the app is away: the first tick back is not a freeze
  AppState.addEventListener('change', () => { last = Date.now(); });
  timer = setInterval(() => {
    const now = Date.now();
    if (AppState.currentState !== 'active') { last = now; return; }
    const late = now - last - TICK;
    last = now;
    if (late >= STALL) note(`stall ${late} ms, ${Math.round((now - t0) / 1000)} s after start, while: ${doing} (for ${Math.round((now - since) / 100) / 10} s)`);
  }, TICK);
}
