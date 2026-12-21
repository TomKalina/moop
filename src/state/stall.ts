// Finds the start-up freeze the owner feels: a timer that should tick every 100 ms notes in the communication log when it came
// much later, with what the app was doing then. Only JavaScript work shows up; a freeze with no line here is on the native side.
// The stalls are also kept apart, across starts of the app (the log's 400 lines are gone after one read of the band), and the
// log shows them first: one share of it after a freeze says what froze.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

let doing = 'start';
let since = Date.now();
/** When the app's code was loaded: a freeze before the watch starts (the data loaded, the first screen drawn) shows as a slow
 * start instead. */
const LOADED = Date.now();
/** What the app is busy with now, for the next stall line; `done` goes back to idle. */
export function busy(what: string) { doing = what; since = Date.now(); }
export function done(what: string) { if (doing === what) busy('idle'); }
/** `busy` only when nothing else is named (a save during a read stays "reading"); true when it took the name. */
export function busyIfIdle(what: string) { if (doing !== 'idle') return false; busy(what); return true; }

const TICK = 100;
const STALL = 400;
const KEPT = 40;
const KEY = 'moop.stalls';
let timer: ReturnType<typeof setInterval> | null = null;
/** The last KEPT stalls, oldest first: "date time · the line". */
let kept: string[] = [];
let saveTimer: ReturnType<typeof setTimeout> | null = null;

/** The stalls kept across starts, oldest first. */
export const stallLines = () => kept;

function keep(line: string) {
  const at = new Date();
  const stamp = `${at.toISOString().slice(0, 10)} ${at.toTimeString().slice(0, 8)}`;
  kept = [...kept.slice(-(KEPT - 1)), `${stamp} · ${line}`];
  // written a little later, not in the moment the app has just come back from a freeze
  if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; void AsyncStorage.setItem(KEY, JSON.stringify(kept)).catch(() => {}); }, 2_000);
}

/** The first screen has settled: how long the start took, in the log, and kept as a freeze when it was slow. */
export function startSettled(note: (text: string) => void) {
  const ms = Date.now() - LOADED;
  const line = `start: the first screen settled ${ms} ms after the app's code loaded`;
  note(line);
  if (ms >= 2_500) keep(line);
}

/** Starts watching; `note` writes a line to the communication log. */
export function watchStalls(note: (text: string) => void) {
  if (timer) return;
  const t0 = Date.now();
  let last = t0;
  let starts = 0;
  void AsyncStorage.getItem(KEY).then((v) => {
    const old: unknown = v ? JSON.parse(v) : [];
    if (Array.isArray(old)) kept = [...old.filter((x): x is string => typeof x === 'string'), ...kept].slice(-KEPT);
  }).catch(() => {});
  // timers sleep while the app is away: the first tick back is not a freeze; a return to the app is counted, to tell freezes
  // after a resume from those after a cold start
  AppState.addEventListener('change', (st) => { last = Date.now(); if (st === 'active') starts++; });
  timer = setInterval(() => {
    const now = Date.now();
    if (AppState.currentState !== 'active') { last = now; return; }
    const late = now - last - TICK;
    last = now;
    if (late < STALL) return;
    const line = `stall ${late} ms, ${Math.round((now - t0) / 1000)} s after start${starts ? ` (back in the app ${starts}×)` : ''}, while: ${doing} (for ${Math.round((now - since) / 100) / 10} s)`;
    note(line);
    keep(line);
  }, TICK);
}
