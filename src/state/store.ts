// The state of the app and everything it does with the band. One band at a time; the data lives on the device only (AsyncStorage).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import Constants from 'expo-constants';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppState, Platform } from 'react-native';

import * as ble from '../ble/ble';
import type { Found } from '../ble/types.ts';
import { Band, type LogLine } from '../crp/band.ts';
import { type Alarm, type BandEvent, cmd, type Goals, type Reminder, type SpotKind, type TimingKind } from '../crp/extra.ts';
import { identityResults, PROBES, type ProbeResult, probeReport, probeResult } from '../crp/probe.ts';
import { CRP, frame, queryTimingState, setHonestHrv, setUserInfo, timing, toHex } from '../crp/protocol.ts';
import { otaFrames, runOta } from '../crp/ota.ts';
import { SimBand } from '../crp/sim.ts';
import { downloadUpdate, findOfficial, findUpdate, type Offer, zipImages } from '../crp/vendorUpdate.ts';
import { findMoop, holdsVersion } from '../crp/moopFeed.ts';
import { isMoopFirmware } from '../data/firmware.ts';
import { syncBand, type SyncMode } from '../crp/sync.ts';
import { type DailyTag, type Data, dayKey, emptyData, readMode, fold, migrate, type Profile, prune, putWorkout, type RelaxSession, removeEntry, toggleSport, setWorkoutSport, addCustomSport, removeSport, restoreSport } from '../data/model.ts';
import { bandKind } from '../data/sportNames.ts';
import type { TodayLayout } from '../data/today.ts';
import { actionStart, type AiAction, resolveSport } from '../ai/actions.ts';
import { type Effort, effortWorkout, refreshEnergy, saveManualWorkout } from '../data/efforts.ts';
import type { Workout } from '../data/model.ts';
import { markLogged, noneOfThem, toggleHabit } from '../data/habits.ts';
import { afterSync, healthBusy, loadHealth } from './health.ts';
import { success } from '../ui/haptics.ts';
import { loadNotify, notifyAfterSync } from './notify';
import { updateWidget } from '../widget';
import { busy, busyIfIdle, done, stallLines, startSettled, watchStalls } from './stall.ts';
import { answered as answeredQ, FRESH, later as laterQ, type Question, shown as shownQ } from '../data/questions.ts';
import { setMigraineLevel } from '../data/migraine.ts';
import { BackupError, mergeBackup, parseBackup } from '../data/backup.ts';

/** `live`: the heart rate the band streams while it measures (standard heart rate service), before the result comes. */
export type Measure = { kind: SpotKind; startedAt: number; value?: number; value2?: number; failed?: boolean; live?: number };
export type TrainingNow = { type: number; state: 'running' | 'paused'; startedAt: number; pausedMs: number; pausedAt?: number; hr: number[]; startSteps: number };

export type State = {
  ready: boolean;
  data: Data;
  conn: 'off' | 'connecting' | 'on';
  demo: boolean;
  sync: { done: number; total: number; label: string } | null;
  error: string | null;
  log: LogLine[];
  measure: Measure | null;
  finding: boolean;
  liveHr: number | null;
  training: TrainingNow | null;
  /** Counts the presses of the band's shutter gesture, for the camera screen. */
  shutter: number;
  notice: string | null;
  /** The survey of the band's functions: its results so far and whether it runs. */
  probe: { running: boolean; results: ProbeResult[] };
  /** A firmware update: looked for, offered, under way or ended. */
  fwUpdate: FirmwareUpdate | null;
  /** The band waits for its button to let this phone pair (MOOP firmware 0.7.0): the screens say so. */
  pairing: 'waiting' | null;
  /** "Test all functions": the steps run so far (selfTest). */
  selftest: { running: boolean; steps: TestStep[] };
};

export type FirmwareUpdate = {
  phase: 'looking' | 'latest' | 'ready' | 'switching' | 'downloading' | 'sending' | 'restarting' | 'done' | 'failed';
  /** From the vendor's server, from the MOOP firmware server (`moop`, with its `notes` by language), or (`fromFile`) a firmware
   * zip the owner picked. */
  offer?: Offer & { fromFile?: boolean; moop?: boolean; notes?: Record<string, string> };
  /** Which server a look went to: the vendor's or the owner's MOOP firmware server. */
  from?: 'vendor' | 'moop';
  sent?: number;
  total?: number;
  /** Why it stopped (English, for the log and the small print). */
  error?: string;
};

let state: State = {
  ready: false, data: emptyData(), conn: 'off', demo: false, sync: null, error: null, log: [], measure: null, finding: false, liveHr: null,
  training: null, shutter: 0, notice: null, probe: { running: false, results: [] }, fwUpdate: null, pairing: null, selftest: { running: false, steps: [] },
};
const listeners = new Set<() => void>();
/** What the screens see: `state`, except that during a sync new data reaches them only now and then (see `set`). */
let view: State = state;
let viewDataAt = 0;
const DATA_EVERY_MS = 10_000;
function publish(withData: boolean) {
  view = withData || view.data === state.data ? state : { ...state, data: view.data };
  if (withData) viewDataAt = Date.now();
  listeners.forEach((fn) => { try { fn(); } catch (e) { console.warn('screen update failed', e); } });
}
let emitTimer: ReturnType<typeof setTimeout> | null = null;
/**
 * A sync folds hundreds of replies into the data, one by one, and every new data redraws every open screen with its charts and
 * trends; that froze the phone. While a sync runs, its progress reaches the screens at most once a second and the data at most
 * every ten seconds; anything else (connection, errors, a measurement, live heart rate) and the end of the sync at once.
 */
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  const progressOnly = state.sync !== null && Object.keys(patch).every((k) => k === 'data' || k === 'sync');
  if (progressOnly) {
    emitTimer ??= setTimeout(() => { emitTimer = null; publish(Date.now() - viewDataAt >= DATA_EVERY_MS); }, 1000);
  } else {
    if (emitTimer) { clearTimeout(emitTimer); emitTimer = null; }
    publish(true);
  }
  if (patch.data) scheduleSave();
}
export const getState = () => state;
/** Calls `fn` after every change the screens see (outside React: the workout notification). */
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function useApp<T>(select: (s: State) => T): T {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => select(view));
}
const update = (change: (d: Data) => Data) => { const next = change(state.data); if (next !== state.data) set({ data: next }); };

// ── Storage ──

let saved: Data = state.data;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave() {
  if (!state.ready || state.demo || saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; void save(); }, 800);
}
const PREFIX = 'moop.';
/** Saves now, without the usual short delay (the background read ends right after). */
async function flushSave() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (state.ready && !state.demo) await save();
}
async function save() {
  const t0 = Date.now();
  const mine = busyIfIdle('saving');
  const d = state.data;
  const puts: [string, string][] = [];
  const deletes: string[] = [];
  for (const [k, day] of Object.entries(d.days)) if (saved.days[k] !== day) puts.push([`${PREFIX}day:${k}`, JSON.stringify(day)]);
  for (const k of Object.keys(saved.days)) if (!(k in d.days)) deletes.push(`${PREFIX}day:${k}`);
  for (const k of ['sleep', 'spots', 'workouts', 'tags', 'band', 'profile', 'goals', 'live', 'managed', 'schema', 'removed', 'relax', 'dismissed', 'sports', 'customSports', 'hiddenSports', 'relabel', 'effortRules', 'sportIcons', 'todayLayout', 'questions', 'migraine'] as const) if (saved[k] !== d[k]) puts.push([PREFIX + k, JSON.stringify(d[k] ?? null)]);
  saved = d;
  try {
    if (puts.length) await AsyncStorage.multiSet(puts);
    if (deletes.length) await AsyncStorage.multiRemove(deletes);
    // the save runs on the same thread as the screens: a slow one is worth seeing in the log
    if (Date.now() - t0 > 150) note(`saving ${puts.length} items took ${Date.now() - t0} ms`);
  } catch (e) {
    console.warn('save failed', e);
  }
  if (mine) done('saving');
}

let initialized = false;
export async function init() {
  if (initialized) return;
  initialized = true;
  watchStalls(note);
  busy('loading the data');
  const demo = Platform.OS === 'web' && typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
  let data = emptyData();
  if (!demo) {
    try {
      const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
      const all = new Map((await AsyncStorage.multiGet(keys)).map(([k, v]) => [k.slice(PREFIX.length), v === null ? null : JSON.parse(v)] as const));
      for (const [k, v] of all) {
        if (k.startsWith('day:')) data.days[k.slice(4)] = v as Data['days'][string];
        else if ((v !== null && k in data) || k === 'live' || k === 'managed' || k === 'schema' || k === 'removed' || k === 'relax' || k === 'dismissed' || k === 'sports' || k === 'customSports' || k === 'hiddenSports' || k === 'relabel' || k === 'effortRules' || k === 'sportIcons' || k === 'todayLayout' || k === 'questions' || k === 'migraine') (data as Record<string, unknown>)[k] = v ?? undefined;
      }
      data.band = { ...data.band, timing: data.band.timing ?? {}, silent: data.band.silent ?? {} };
      setHonestHrv(isMoopFirmware(data.band.firmware));
      if (all.size && !all.has('schema')) data.schema = 1;
      data = refreshEnergy(migrate(prune(data, Date.now())));
    } catch (e) {
      console.warn('load failed', e);
    }
  }
  saved = data;
  busy('first draw of the screens');
  set({ data, ready: true, demo });
  void afterInteractions().then(() => { done('first draw of the screens'); startSettled(note); });
  // the home screen widget shows the stored numbers at once, not only after the next read of the band
  // the widget keeps its last picture; it is brought up to date once the app has settled, not while the first screen draws
  if (!demo) setTimeout(() => void afterInteractions().then(() => { busy('widget'); return updateWidget(state.data); }).finally(() => done('widget')).catch(() => {}), 8_000);
  if (demo) await connectDemo();
  else {
    // the screens first: the band is reached once the first screen has drawn and settled, so the menu answers at once
    setTimeout(() => void afterInteractions().then(() => autoConnect()), 1_200);
    // the vendor's app reconnects when it comes to the foreground; so does this one
    AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      // as at the start: the screens come back and answer first, the band is reached after that
      busy('back from the background');
      setTimeout(() => void afterInteractions().then(() => { done('back from the background'); return autoConnect(); }), 1_200);
    });
  }
}

// ── The band ──

let band: Band | null = null;
let device: Found | null = null;
let wanted = false;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let stopSync = false;
let stopProbe = false;
/** The owner tapped Odpojit: no automatic reconnect in this page until a tap connects again. */
let userOff = false;

const log = (l: LogLine) => { state = { ...state, log: [...state.log.slice(-399), l] }; };
const note = (text: string) => log({ at: Date.now(), dir: 'note', text });
/** A line in the communication log from elsewhere in the app (the AI assistant's calls: model and outcome, never the key or data). */
export const logNote = note;

function onEvents(events: BandEvent[]) {
  const now = Date.now();
  update((d) => fold(d, events, now));
  for (const e of events) {
    if ((e.type === 'spot' || e.type === 'spot2') && state.measure && e.kind === state.measure.kind) {
      set({ measure: { ...state.measure, value: e.value, value2: 'value2' in e ? e.value2 : undefined } });
      void band?.tell(cmd.measure(e.kind, false)).catch(() => {});
    } else if (e.type === 'rejected' && state.measure && !state.measure.value) {
      set({ measure: { ...state.measure, failed: true } });
    } else if (e.type === 'findStopped') set({ finding: false });
    // a MOOP firmware that cannot hear the phone goes back to the official one by itself; this is what it waits for
    else if (e.type === 'firmware') {
      setHonestHrv(isMoopFirmware(e.version));
      if (isMoopFirmware(e.version)) void band?.ask(otaFrames.confirm(), { timeoutMs: 5_000, tries: 2 }).catch(() => {});
    }
    else if (e.type === 'realtimeHr') {
      const t = state.training;
      const m = state.measure;
      set({ liveHr: e.bpm, ...(t?.state === 'running' ? { training: { ...t, hr: [...t.hr, e.bpm] } } : {}), ...(m?.kind === 'hr' && !m.value ? { measure: { ...m, live: e.bpm } } : {}) });
    } else if (e.type === 'shutter') set({ shutter: state.shutter + 1 });
    else if (e.type === 'goalReached') {
      if (AppState.currentState === 'active') success();
      set({ notice: 'You reached a goal of the day.' });
      void band?.tell(cmd.goalDone(e.goal)).catch(() => {});
    } else if (e.type === 'sedentary') set({ notice: 'The band reminds you: time to move.' });
    else if (e.type === 'worn' && !e.worn && state.measure && !state.measure.value) set({ measure: { ...state.measure, failed: true } });
    else if (e.type === 'trainingState') {
      // 0 idle, 1 running, 2 paused: a workout started or ended on the band itself
      if (e.state === 0 && state.training) set({ training: null });
    }
  }
}

/** `quiet`: a failure is not shown (an automatic reconnect that may simply find the band out of range). */
/** What the error banner says when the band did not let this phone pair. */
const PAIR_REFUSED = 'The band did not let this phone pair. Connect again and press the band\'s button while it buzzes and flashes.';
/** What it says when the phone's old pairing made the link answer nothing, and MOOP dropped it. */
const PAIR_AGAIN = 'The band answered nothing: the phone\'s old pairing with it no longer fit, and MOOP dropped it. Connect again and press the band\'s button while it buzzes and flashes.';

/**
 * MOOP firmware from 0.7.0 answers only the phone it keeps, paired with a press of the band's button; its 0x20/8 says whether
 * this link must pair first and whether it is encrypted. A link that is not encrypted pairs then, while the screens ask for the
 * press: a band that keeps no phone yet gets this one, so it is safe from then on. When the band needs it and it fails, the
 * connection ends; when the band would answer anyway (it keeps no phone), MOOP goes on. Vendor firmware is not asked (it would
 * not answer), nor MOOP firmware before 0.7.0 beyond one short question.
 */
async function ensurePaired(b: Band, name: string) {
  // what the band runs, asked first: right after an update the stored version is still the one before
  const v = await b.ask(frame(3, 3), { timeoutMs: 2_000, tries: 2 }).catch(() => null);
  const fw = v?.events.find((x) => x.type === 'firmware');
  if (!isMoopFirmware(fw?.type === 'firmware' ? fw.version : state.data.band.firmware) && !/^MOOP/i.test(name)) return;
  // MOOP firmware answers 3/3 to anyone; a link where it answers nothing at all is one the phone tried to encrypt with keys the
  // band no longer has (seen on the owner's band): the phone's pairing is dropped and the next connection pairs anew
  if (!fw && b.transport?.unbond && (await b.transport.unbond())) {
    note('no answer at all: the phone\'s old pairing was dropped');
    throw new Error(PAIR_AGAIN);
  }
  const asked = await b.ask(cmd.pairingState(), { timeoutMs: 2_000, tries: 1 }).catch(() => null);
  let first = asked?.events.find((x) => x.type === 'pairing');
  // a phone that keeps a pairing with the band encrypts the link by itself (the band asks for it at once: firmware 0.7.4), but
  // not before the first questions: given 4 s before a new pairing, which would drop the one it has and ask for the button again
  if (first?.type === 'pairing' && !first.encrypted && (await b.transport?.bonded?.())) {
    for (let i = 0; i < 8 && first?.type === 'pairing' && !first.encrypted; i++) {
      await wait(500);
      const again = await b.ask(cmd.pairingState(), { timeoutMs: 1_500, tries: 1 }).catch(() => null);
      first = again?.events.find((x) => x.type === 'pairing') ?? first;
    }
    if (first?.type === 'pairing' && first.encrypted) note('encrypted with the pairing the phone keeps');
    // the phone's pairing did not encrypt: it no longer fits the band's (the band lost or replaced it); dropped, and the next
    // connection, a moment later, pairs anew
    else if (b.transport?.unbond && (await b.transport.unbond())) {
      note('the phone\'s pairing does not fit the band\'s: dropped');
      throw new Error(PAIR_AGAIN);
    }
  }
  // a new MOOP firmware answers any phone until one confirms it (else it goes back to the official one after 60 s): confirmed
  // first, so a slow press of the button cannot run its time out
  if (first?.type === 'pairing' && !first.needed) await b.ask(otaFrames.confirm(), { timeoutMs: 3_000, tries: 1 }).catch(() => null);
  if (!first || first.type !== 'pairing' || first.encrypted || !b.transport?.bond) {
    if (first?.type === 'pairing' && first.needed && !b.transport?.bond) throw new Error(PAIR_REFUSED);
    return;
  }
  note(first.needed ? 'the band asks to pair: waiting for its button' : 'pairing the band: waiting for its button');
  set({ pairing: 'waiting' });
  const bond = b.transport.bond.bind(b.transport);
  /** One pairing: true once the band says this link is encrypted. */
  const attempt = async () => {
    try {
      await bond();
      const after = await b.ask(cmd.pairingState(), { timeoutMs: 3_000, tries: 2 }).catch(() => null);
      return !!after?.events.some((x) => x.type === 'pairing' && x.encrypted);
    } catch (e) {
      note(`pairing failed: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };
  try {
    // a press that came late (after the band's 25 s) still opens 30 s in which the band lets a phone in at once: one more try
    let ok = await attempt();
    if (!ok && b.connected) { note('pairing: one more try'); ok = await attempt(); }
    note(ok ? 'paired' : 'not paired');
    if (!ok && first.needed) throw new Error(PAIR_REFUSED);
  } finally {
    set({ pairing: null });
  }
}

async function attach(make: (b: Band) => Promise<{ id: string; name: string }>, quiet = false) {
  set({ conn: 'connecting', ...(quiet ? {} : { error: null }) });
  const b = new Band();
  b.log = log;
  b.subscribe(onEvents);
  b.onClosed = () => {
    if (band !== b) return;
    band = null;
    set({ conn: 'off', sync: null, measure: null, finding: false, liveHr: null });
    note('disconnected');
    if (wanted && device && retry < 3) {
      // 5, 10 and 20 seconds, then it waits for the app to be opened again
      const wait = 5_000 * 2 ** retry++;
      retryTimer = setTimeout(() => { retryTimer = null; if (wanted && device) void connectDevice(device, true); }, wait);
    }
  };
  try {
    const info = await make(b);
    await ensurePaired(b, info.name);
    band = b;
    retry = 0;
    update((d) => ({ ...d, band: { ...d.band, id: info.id, name: info.name } }));
    set({ conn: 'on' });
    void sync(readMode(state.data, Date.now()));
  } catch (e) {
    b.onClosed = () => {};
    b.disconnect();
    const message = e instanceof Error ? e.message : String(e);
    // a pairing dropped because it no longer fitted: the next connection pairs anew, by itself in a moment
    if (message === PAIR_AGAIN && wanted && device && retry < 3) {
      retry++;
      const d = device;
      set({ conn: 'off' });
      retryTimer = setTimeout(() => { retryTimer = null; if (wanted) void connectDevice(d, true); }, 2_000);
      return;
    }
    // closing the browser's chooser is not an error
    if (quiet && message !== PAIR_REFUSED && message !== PAIR_AGAIN) { note(`reconnect failed: ${message}`); set({ conn: 'off' }); }
    else set({ conn: 'off', error: /cancel|chooser/i.test(message) ? null : message });
  }
}

async function connectDevice(d: Found, quiet = false) {
  device = d;
  wanted = true;
  if (!quiet) userOff = false;
  await attach(async (b) => {
    const t = await ble.open(d, b.handlers);
    b.transport = t;
    return { id: t.id, name: t.name || d.name };
  }, quiet);
  if (quiet && state.conn === 'off' && retry >= 3) set({ error: 'The band could not be reconnected. Tap Connect.' });
}

/** Connects to a band the owner picked: from the browser's chooser, or from the scan list on the phone. */
export const connectTo = (d: Found) => connectDevice(d);

/**
 * The browser: opens its chooser (must be called from a tap; `all` lists every device nearby). The phone has no chooser: the
 * caller shows the scan screen when this gives 'scan'.
 */
export async function connect(all = false): Promise<'ok' | 'scan'> {
  if (ble.BLE === 'native') {
    if (!(await ble.askPermission())) { set({ error: 'Allow "Nearby devices" for the app, otherwise it cannot reach the band.' }); return 'ok'; }
    if (!(await ble.available())) { set({ error: 'Turn Bluetooth on.' }); return 'ok'; }
    return 'scan';
  }
  try {
    await connectDevice(await ble.choose(all));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!/cancel|chooser/i.test(message)) set({ error: message === 'no-bluetooth' ? 'This browser has no Web Bluetooth. Use Chrome or Edge.' : message });
  }
  return 'ok';
}

const waitFor = async (ok: () => boolean, ms: number) => { for (const end = Date.now() + ms; !ok() && Date.now() < end;) await new Promise((r) => setTimeout(r, 500)); return ok(); };

/**
 * One read of the band while the app is not on screen (state/background.native.ts runs it every few hours on Android): loads the
 * stored data, reconnects the remembered band, reads it, saves, then lets the band go again unless the app was opened meanwhile.
 * The sync itself hands the data on to Health Connect when that is on.
 */
export async function backgroundSync(): Promise<'read' | 'skipped'> {
  // without a screen the root layout never ran: load the Health Connect choice here
  await Promise.all([init(), loadHealth(), loadNotify()]);
  const id = state.data.band.id;
  if (state.demo || !id || id === 'sim') return 'skipped';
  // a finished read stamps `lastSync`; the connect below starts one by itself, an open connection gets one asked for
  const before = state.data.band.lastSync;
  if (state.conn === 'on') void sync('full');
  else if (state.conn === 'off') await autoConnect();
  if (!(await waitFor(() => state.conn !== 'connecting', 30_000)) || state.conn === 'off') return 'skipped';
  await waitFor(() => state.data.band.lastSync !== before || state.conn === 'off', 180_000);
  await extras;
  await waitFor(() => !healthBusy(), 60_000);
  await flushSave();
  if (AppState.currentState !== 'active') { wanted = false; band?.disconnect(); }
  return 'read';
}

/** Pull to refresh on Today: read the connected band, or reach the remembered one (which then reads itself). */
export async function refreshBand() {
  if (state.demo || state.conn === 'on') { if (!state.sync) await sync(readMode(state.data, Date.now())); return; }
  if (state.conn === 'off') await connectKnown();
}

/** Reconnects to the remembered band where the platform allows it without asking. False when it does not. */
export async function connectKnown(): Promise<boolean> {
  const id = state.data.band.id;
  if (!id || id === 'sim') return false;
  if (ble.BLE === 'native' && (!(await ble.askPermission()) || !(await ble.available()))) return false;
  const d = await ble.known(id);
  if (!d) return false;
  await connectDevice({ ...d, name: d.name || state.data.band.name || '' });
  return true;
}

/**
 * After a start or when the app comes back to the screen: connects to the remembered band without a tap. Silent when it cannot.
 */
export async function autoConnect() {
  if (state.demo || userOff || state.conn !== 'off' || !state.data.band.id || state.data.band.id === 'sim' || retryTimer) return;
  if (ble.BLE === 'native' && !(await ble.available().catch(() => false))) return;
  const d = await ble.known(state.data.band.id);
  if (!d || state.conn !== 'off') return;
  note('reconnecting the remembered band');
  retry = 0;
  await connectDevice({ ...d, name: d.name || state.data.band.name || '' }, true);
}

/** The remembered band where it can be reached without asking, else the chooser or the scan. Call it from a tap. */
export async function connectAny(): Promise<'ok' | 'scan'> {
  return (await connectKnown()) ? 'ok' : connect();
}

export const scanBands = ble.scan;
export const canRemember = ble.canRemember;
export const BLE_KIND = ble.BLE;

export async function connectDemo() {
  wanted = false;
  set({ demo: true });
  await attach(async (b) => {
    const t = new SimBand(b.handlers);
    b.transport = t;
    b.gapMs = 5;
    return { id: t.id, name: t.name };
  });
}

export function disconnect() {
  wanted = false;
  userOff = true;
  if (retryTimer) clearTimeout(retryTimer);
  stopSync = true;
  band?.disconnect();
}

/** The notification and widget work of the last sync; a background read waits for it before the app is put away. */
let extras: Promise<unknown> = Promise.resolve();
/** Resolves when the screen has a moment free (at most a second later; without a screen, as in a background read, by then). */
const afterInteractions = () =>
  new Promise<void>((r) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => setTimeout(r, 200), { timeout: 1000 });
    else setTimeout(r, 500);
  });

/**
 * The intervals the owner chose, sent again where the band reports others: a firmware update by way of the official firmware
 * erases the MOOP firmware's settings, and the band then measured nothing at night.
 */
async function restoreTiming(b: Band) {
  const { timing: now, timingWanted: want } = state.data.band;
  if (!want || state.demo || !b.connected) return;
  for (const k of ['hr', 'hrv', 'spo2', 'stress'] as const) {
    const w = want[k];
    if (w === undefined || now[k] === undefined || now[k] === 255 || now[k] === w) continue;
    note(`measuring ${k}: the band had ${now[k]}, set again to ${w}`);
    await setTiming(k, w);
  }
}

export async function sync(mode: SyncMode = 'full') {
  const b = band;
  if (!b || state.sync || state.probe.running) return;
  stopSync = false;
  set({ sync: { done: 0, total: 1, label: 'Starting' }, error: null });
  const started = Date.now();
  try {
    await syncBand(b, {
      data: () => state.data,
      put: update,
      progress: (n, total, label) => { busy(`reading the band: ${label}`); set({ sync: { done: n, total, label } }); },
      stopped: () => stopSync,
      optionalMs: state.demo ? 300 : undefined,
      endSleep: AppState.currentState === 'active',
    }, mode);
    await restoreTiming(b);
    // the made-up data of the demo never goes to Health Connect, notifications or the widget
    if (!state.demo) {
      // after the screens have drawn the new data, and one after the other, so that none of it lands in the same moment
      const data = state.data;
      extras = (async () => {
        await afterInteractions();
        for (const [what, job] of [['notifications', () => notifyAfterSync(data)], ['widget', () => updateWidget(data)]] as const) {
          busy(what);
          await job().catch(() => {});
          done(what);
          await afterInteractions();
        }
        afterSync(data);
      })();
    }
  } catch (e) {
    set({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    // felt only when the owner watches: not for a read in the background
    if (AppState.currentState === 'active' && state.conn === 'on' && !state.error && Date.now() - started > 3000) success();
    busy('drawing the read data');
    set({ sync: null });
    void afterInteractions().then(() => done('drawing the read data'));
    note(`read took ${Date.now() - started} ms`);
  }
}

/** A full sync that also asks again what the band left unanswered before. */
export async function resync() {
  update((d) => ({ ...d, band: { ...d.band, silent: {} } }));
  await sync('full');
}

/**
 * Asks the band every question of crp/probe.ts once, one at a time, and keeps what it answered. Only questions: nothing is set.
 */
export async function runProbe() {
  const b = band;
  if (!b || state.sync || state.probe.running) return;
  stopProbe = false;
  set({ probe: { running: true, results: [] } });
  try {
    const info = await b.transport?.readDeviceInfo?.().catch(() => ({})) ?? {};
    set({ probe: { running: true, results: identityResults(info) } });
    for (const p of PROBES) {
      if (stopProbe || !b.connected) break;
      const r = await b.ask(p.frame, { match: p.match, timeoutMs: state.demo ? 300 : 2_000, tries: 1 });
      set({ probe: { running: true, results: [...state.probe.results, probeResult(p, r?.frame ?? null)] } });
    }
  } finally {
    set({ probe: { running: false, results: state.probe.results } });
  }
}
export const cancelProbe = () => { stopProbe = true; };

// ── Test all functions ──

/** One step of the self-test: its name (English, shown translated), how it went, what the band gave (numbers and short words). */
export type TestStep = { id: string; name: string; status: 'running' | 'ok' | 'failed' | 'info'; text: string };
let stopTest = false;

/** One measurement the owner would start by hand, waited for as its screen waits: a value, a refusal, or nothing in `ms`. */
async function measureFor(kind: SpotKind, ms: number): Promise<string | null> {
  await measure(kind);
  for (const until = Date.now() + ms; Date.now() < until && !stopTest;) {
    await wait(500);
    const m = state.measure;
    if (!m || m.kind !== kind) return null;
    if (m.value !== undefined) { set({ measure: null }); return `${m.value}${m.value2 !== undefined ? `/${m.value2}` : ''}`; }
    if (m.failed) { set({ measure: null }); return null; }
  }
  await stopMeasure();
  return null;
}

/**
 * Tries every function of the band once, one after another, and keeps how each went: what it is, its battery, whether it is
 * worn, its steps, a buzz and its light, the heart rate, blood oxygen and HRV measured as by hand (it takes some 5 minutes on the
 * wrist), the temperature, the battery again. Its report and the communication log go to the owner (selfTestReport).
 */
export async function runSelfTest() {
  const b = band;
  if (!b || state.sync || state.probe.running || state.selftest.running) return;
  stopTest = false;
  const moop = isMoopFirmware(state.data.band.firmware);
  const steps: TestStep[] = [];
  const put = (s: TestStep) => { const i = steps.findIndex((x) => x.id === s.id); if (i >= 0) steps[i] = s; else steps.push(s); set({ selftest: { running: true, steps: [...steps] } }); };
  const ask = (fr: Uint8Array, ms = 3_000) => b.ask(fr, { timeoutMs: ms, tries: 2 });
  const step = async (id: string, name: string, run: () => Promise<{ ok: boolean | null; text: string }>) => {
    if (stopTest || !b.connected) return;
    put({ id, name, status: 'running', text: '' });
    try {
      const r = await run();
      put({ id, name, status: r.ok === null ? 'info' : r.ok ? 'ok' : 'failed', text: r.text });
    } catch (e) {
      put({ id, name, status: 'failed', text: e instanceof Error ? e.message : String(e) });
    }
    note(`self-test ${id}: ${steps.find((x) => x.id === id)?.status} ${steps.find((x) => x.id === id)?.text}`);
  };
  note(`self-test starts (MOOP ${Constants.expoConfig?.version ?? '?'})`);
  set({ selftest: { running: true, steps } });
  try {
    await step('firmware', 'Firmware', async () => {
      const r = await ask(frame(3, 3));
      const e = r?.events.find((x) => x.type === 'firmware');
      return { ok: !!e, text: e && e.type === 'firmware' ? e.version : 'no answer' };
    });
    if (moop) {
      await step('bank', 'The other bank', async () => {
        const o = await otherBank();
        return { ok: !!o, text: o ? `${o.valid ? 'intact' : 'empty'} ${o.version}` : 'no answer' };
      });
      await step('pairing', 'Pairing', async () => {
        const r = await ask(cmd.pairingState(), 2_000);
        const e = r?.events.find((x) => x.type === 'pairing');
        return e && e.type === 'pairing' ? { ok: !e.needed, text: `${e.needed ? 'must pair' : 'allowed'}, ${e.encrypted ? 'encrypted' : 'not encrypted'}` } : { ok: null, text: 'no answer (before 0.7.0)' };
      });
    }
    const battery = async () => {
      const r = await ask(cmd.battery());
      const e = r?.events.find((x) => x.type === 'battery');
      if (!e || e.type !== 'battery') return { ok: false, text: 'no answer' };
      // MOOP firmware adds bytes for finding faults after percent and millivolts: kept raw for the report
      const extra = r && r.frame.length > 9 ? ` · ${toHex(r.frame.subarray(9))}` : '';
      return { ok: true, text: `${e.percent} %${e.mv ? `, ${e.mv} mV` : ''}${extra}` };
    };
    await step('battery', 'Battery', battery);
    await step('worn', 'Worn', async () => {
      const r = await ask(frame(3, 7), 2_000);
      const e = r?.events.find((x) => x.type === 'worn');
      return e && e.type === 'worn' ? { ok: e.worn, text: e.worn ? 'on the wrist' : 'not on the wrist' } : { ok: null, text: 'no answer' };
    });
    await step('steps', 'Steps today', async () => {
      const r = await ask(cmd.dayTotals(0));
      const e = r?.events.find((x) => x.type === 'dayTotals');
      return e && e.type === 'dayTotals' ? { ok: true, text: `${e.steps} steps, ${e.kcal} kcal` } : { ok: false, text: 'no answer' };
    });
    await step('buzz', 'Vibration and light', async () => {
      await b.tell(cmd.find(true));
      await wait(4_000);
      await b.tell(cmd.find(false)).catch(() => {});
      return { ok: null, text: 'sent: the band should have buzzed and flashed' };
    });
    await step('hr', 'Heart rate', async () => { const v = await measureFor('hr', 70_000); return { ok: !!v, text: v ? `${v} bpm` : 'no value' }; });
    await step('spo2', 'Blood oxygen', async () => { const v = await measureFor('spo2', 90_000); return { ok: !!v, text: v ? `${v} %` : 'no value' }; });
    await step('hrv', 'HRV', async () => { const v = await measureFor('hrv', 110_000); return { ok: !!v, text: v ? `${v} ms` : 'no value' }; });
    if (moop) {
      await step('temp', 'Temperature', async () => {
        const r = await ask(frame(1, 32));
        const v = r && r.frame.length >= 8 ? (r.frame[6] | (r.frame[7] << 8)) / 10 : 0;
        return { ok: v > 0, text: v > 0 ? `${v} °C` : 'none yet (it measures every 5 minutes while worn)' };
      });
    }
    await step('battery2', 'Battery after the measurements', battery);
    await step('stalls', 'Freezes of the app', async () => ({ ok: null, text: `${stallLines().length} kept` }));
    // then every other question of the protocol, as the survey asks them (crp/probe.ts): only questions, nothing set
    await step('survey', 'Survey of functions', async () => {
      const info = await b.transport?.readDeviceInfo?.().catch(() => ({})) ?? {};
      const results: ProbeResult[] = identityResults(info);
      for (const p of PROBES) {
        if (stopTest || !b.connected) break;
        const r = await b.ask(p.frame, { match: p.match, timeoutMs: state.demo ? 300 : 2_000, tries: 1 });
        results.push(probeResult(p, r?.frame ?? null));
        put({ id: 'survey', name: 'Survey of functions', status: 'running', text: `${results.length - identityResults(info).length} / ${PROBES.length}` });
      }
      set({ probe: { running: false, results } });
      const asked = results.filter((r) => r.id !== 'mac' && !r.id.startsWith('dis/'));
      return { ok: null, text: `answered ${asked.filter((r) => r.answered).length} of ${asked.length}` };
    });
  } finally {
    note('self-test ends');
    set({ selftest: { running: false, steps: [...steps] } });
  }
}
export const cancelSelfTest = () => { stopTest = true; void stopMeasure().catch(() => {}); };

/** The self-test's result and then the communication log, for the owner to send. */
export const selfTestReport = () => [
  `MOOP ${Constants.expoConfig?.version ?? '?'} · ${state.data.band.firmware ?? '?'} · ${new Date().toISOString()}`,
  ...state.selftest.steps.map((s) => `${s.status === 'ok' ? '✓' : s.status === 'failed' ? '✗' : s.status === 'info' ? '·' : '…'} ${s.name}: ${s.text}`),
  ...(state.probe.results.length ? ['', probeReport(state.probe.results)] : []),
  '',
  bandLog(),
].join('\n');

const need = () => { if (!band) throw new Error('The band is not connected.'); return band; };
/** Runs a command and shows its failure instead of throwing into the screen. */
async function act(run: (b: Band) => Promise<void>) {
  try { await run(need()); } catch (e) { set({ error: e instanceof Error ? e.message : String(e) }); }
}

// ── Firmware update ──

/** The least battery an update may start with: the band must not switch off while it rewrites its start record. */
export const UPDATE_BATTERY = 50;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Asks the vendor's server whether a newer firmware exists for the band (only on a tap; see crp/vendorUpdate.ts). On MOOP
 * firmware: the newest official one, to go back to. */
export async function lookForUpdate() {
  set({ fwUpdate: { phase: 'looking', from: 'vendor' } });
  try {
    const fw = state.data.band.firmware ?? '';
    const offer = await (isMoopFirmware(fw) ? findOfficial(fw) : findUpdate(fw));
    set({ fwUpdate: offer ? { phase: 'ready', offer, from: 'vendor' } : { phase: 'latest', from: 'vendor' } });
  } catch (e) {
    set({ fwUpdate: { phase: 'failed', error: message(e), from: 'vendor' } });
  }
}

/** Asks the MOOP firmware server for its newest firmware for this band (only on a tap). */
export async function lookForMoop() {
  set({ fwUpdate: { phase: 'looking', from: 'moop' } });
  try {
    const found = await findMoop(state.data.band.firmware ?? '');
    if (!found) throw new Error('The MOOP firmware server has none for this band.');
    const offer = { ...found.offer, moop: true, notes: found.notes };
    set({ fwUpdate: found.installed ? { phase: 'latest', from: 'moop' } : { phase: 'ready', offer, from: 'moop' } });
  } catch (e) {
    set({ fwUpdate: { phase: 'failed', error: message(e), from: 'moop' } });
  }
}

/**
 * Downloads the offered firmware, sends the image for the bank the band does not run and confirms it only when the band's CRC
 * matches; then waits until the band, restarted, reports the new version. The phone stays awake meanwhile.
 */
export async function installUpdate() {
  const offer = state.fwUpdate?.offer;
  if (!offer || !band?.canUpdate) return set({ fwUpdate: { phase: 'failed', offer, error: 'Connect the band first.' } });
  // MOOP firmware over MOOP firmware: an update goes into the bank the band does not run, and that is where the official
  // firmware waits. So the band first goes back to the official one for a moment and the update is installed from there, into
  // the bank MOOP firmware had: the official firmware stays on the band, the way back always there.
  if (isMoopFirmware(state.data.band.firmware) && (offer.moop || isMoopFirmware(offer.version))) {
    const other = await otherBank();
    if (other?.valid && other.version.startsWith('MOY-')) {
      set({ fwUpdate: { phase: 'switching', offer } });
      if (!(await restartInto(other.version))) return set({ fwUpdate: { phase: 'failed', offer, error: 'The band did not go back to the official firmware first; nothing was changed.' } });
      // the read that follows a reconnect first: the update needs the band to itself
      for (const until = Date.now() + 120_000; state.sync && Date.now() < until;) await wait(1_000);
      if (!band?.canUpdate) return set({ fwUpdate: { phase: 'failed', offer, error: 'Connect the band first.' } });
    }
  }
  await band.readDirect().catch(() => {});
  const battery = state.data.band.battery;
  if (battery === undefined || battery < UPDATE_BATTERY) return set({ fwUpdate: { phase: 'ready', offer, error: 'battery' } });
  try {
    await activateKeepAwakeAsync('firmware').catch(() => {});
    set({ fwUpdate: { phase: 'downloading', offer } });
    const files = offer.fromFile ? pickedFirmware ?? {} : await downloadUpdate(offer);
    if (offer.moop && !holdsVersion(files, offer.version)) throw new Error('The downloaded zip is not the firmware the server named.');
    note(`firmware update to ${offer.version}`);
    set({ fwUpdate: { phase: 'sending', offer, sent: 0, total: 1 } });
    let shown = 0;
    const r = await band.update((io, packet) => runOta(io, files, packet, (sent, total) => {
      if (sent - shown < 8_192 && sent < total) return;
      shown = sent;
      set({ fwUpdate: { phase: 'sending', offer, sent, total } });
    }));
    if (!r.ok) {
      note(`firmware update stopped: ${r.error}`);
      return set({ fwUpdate: { phase: 'failed', offer, error: r.error } });
    }
    note(`firmware sent to bank ${r.bank}; the band restarts`);
    set({ fwUpdate: { phase: 'restarting', offer } });
    // the band restarts into the new firmware; the usual reconnect reads its version
    for (const until = Date.now() + 180_000; Date.now() < until;) {
      await wait(3_000);
      if (state.data.band.firmware === offer.version) return set({ fwUpdate: { phase: 'done', offer } });
      if (state.conn === 'off') void autoConnect();
    }
    set({ fwUpdate: { phase: 'failed', offer, error: 'The band has not come back with the new version yet.' } });
  } catch (e) {
    note(`firmware update stopped: ${message(e)}`);
    set({ fwUpdate: { phase: 'failed', offer, error: message(e) } });
  } finally {
    void deactivateKeepAwake('firmware').catch(() => {});
  }
}
export const closeUpdate = () => set({ fwUpdate: null });

/** The images of the firmware zip the owner picked, kept until it is installed. */
let pickedFirmware: Record<string, Uint8Array> | null = null;

/** A firmware zip from the phone (MOOP firmware, built for both banks): checked and offered like an update. */
export async function pickFirmwareFile(pick: () => Promise<Uint8Array | null>) {
  try {
    const zip = await pick();
    if (!zip) return;
    const { files, version } = zipImages(zip);
    pickedFirmware = files;
    set({ fwUpdate: { phase: 'ready', offer: { version, url: '', md5: '', size: zip.length, fromFile: true } } });
  } catch (e) {
    set({ fwUpdate: { phase: 'failed', error: message(e) } });
  }
}

/** MOOP firmware only: what the band's other bank holds (an intact image and its version), null when the band cannot say. */
export async function otherBank(): Promise<{ valid: boolean; version: string } | null> {
  if (!band?.connected || !isMoopFirmware(state.data.band.firmware)) return null;
  const r = await band.ask(otaFrames.other(), { timeoutMs: 5_000, tries: 1 });
  const e = r?.events.find((x) => x.type === 'otaOther');
  return e && e.type === 'otaOther' ? { valid: e.valid, version: e.version } : null;
}

/** MOOP firmware only: the band starts its other bank's firmware (it checks it first) and comes back with it; false when it
 * refused or did not come back in 2 minutes. */
async function restartInto(version: string): Promise<boolean> {
  if (!band?.connected) return false;
  const r = await band.ask(otaFrames.switchBank(), { timeoutMs: 8_000, tries: 1 });
  const e = r?.events.find((x) => x.type === 'otaSwitch');
  if (!e || e.type !== 'otaSwitch' || e.result !== 0) { note(`switching to the other bank refused (${e?.type === 'otaSwitch' ? e.result : 'no answer'})`); return false; }
  note(`switched to the other bank (${version})`);
  for (const until = Date.now() + 120_000; Date.now() < until;) {
    await wait(3_000);
    if (state.data.band.firmware === version && state.conn === 'on') return true;
    if (state.conn === 'off') void autoConnect();
  }
  return false;
}

/** MOOP firmware only: start the other bank's firmware; the band checks it first and then restarts into it. */
export async function switchBank(version: string) {
  if (!band?.connected) return set({ fwUpdate: { phase: 'failed', error: 'Connect the band first.' } });
  const offer = { version, url: '', md5: '', size: 0 };
  set({ fwUpdate: { phase: 'restarting', offer } });
  if (await restartInto(version)) return set({ fwUpdate: { phase: 'done', offer } });
  set({ fwUpdate: { phase: 'failed', offer, error: state.data.band.firmware === version ? 'The band has not come back with the new version yet.' : 'The band could not switch.' } });
}

// ── Measuring ──

export async function measure(kind: SpotKind) {
  await act(async (b) => {
    set({ measure: { kind, startedAt: Date.now() } });
    await b.tell(cmd.measure(kind, true));
  });
}
export async function stopMeasure() {
  const m = state.measure;
  set({ measure: null });
  if (m && !m.value && band) await act((b) => b.tell(cmd.measure(m.kind, false)));
}

// ── Settings of the band ──

const TIMING_SET: Record<TimingKind, number> = { hr: CRP.TIMING_HR, hrv: CRP.TIMING_HRV, spo2: CRP.TIMING_SPO2, stress: CRP.TIMING_STRESS };
const TIMING_STATE: Record<TimingKind, number> = { hr: CRP.STATE_HR, hrv: CRP.STATE_HRV, spo2: CRP.STATE_SPO2, stress: CRP.STATE_STRESS };

/** All-day measuring: `n` is the interval in units of 5 minutes (6 = every 30 minutes), 0 turns it off. */
export const setTiming = (kind: TimingKind, n: number) =>
  act(async (b) => {
    update((d) => ({ ...d, band: { ...d.band, timingWanted: { ...d.band.timingWanted, [kind]: n } } }));
    await b.tell(timing(TIMING_SET[kind] as Parameters<typeof timing>[0], n));
    const r = await b.ask(queryTimingState(TIMING_STATE[kind] as Parameters<typeof queryTimingState>[0]), { tries: 1 });
    if (!r) update((d) => ({ ...d, band: { ...d.band, timing: { ...d.band.timing, [kind]: n } } }));
  });

/** Skin temperature measured through the day (on) or only in sleep / not at all, as the band allows. */
export const setTempTiming = (on: boolean) =>
  act(async (b) => {
    await b.tell(cmd.setTempTiming(on));
    if (!(await b.ask(cmd.tempState(), { tries: 1 }))) update((d) => ({ ...d, band: { ...d.band, tempMode: on ? 2 : 0 } }));
  });

/** Whether the band has an all-day temperature switch: it answered with off (0) or all day (2), not sleep only (1). */
export const dayTemp = (band: Data['band']) => band.tempMode === 0 || band.tempMode === 2;

/** Intervals in 5-minute units (0 = off) and the temperature switch of each measuring profile. */
export const MEASURE_PROFILES = {
  off: { hr: 0, hrv: 0, spo2: 0, stress: 0, temp: false },
  saver: { hr: 6, hrv: 0, spo2: 12, stress: 0, temp: false },
  balanced: { hr: 2, hrv: 6, spo2: 12, stress: 6, temp: true },
  max: { hr: 1, hrv: 2, spo2: 2, stress: 2, temp: true },
} as const;
export type MeasureProfile = keyof typeof MEASURE_PROFILES;

/** The profile the band's current settings match, or null when the owner set them their own way. */
export function measureProfileOf(band: Data['band']): MeasureProfile | null {
  if (!Object.keys(band.timing).length && !dayTemp(band)) return null;
  for (const [name, p] of Object.entries(MEASURE_PROFILES) as [MeasureProfile, (typeof MEASURE_PROFILES)[MeasureProfile]][]) {
    const kinds = (['hr', 'hrv', 'spo2', 'stress'] as const).filter((k) => band.timing[k] !== undefined && band.timing[k] !== 255);
    if (kinds.every((k) => band.timing[k] === p[k]) && (!dayTemp(band) || (band.tempMode === 2) === p.temp)) return name;
  }
  return null;
}

/** Sets every all-day measurement the band answered to; heart rate the band measures continuously stays as it is. */
export async function applyMeasureProfile(name: MeasureProfile) {
  const p = MEASURE_PROFILES[name];
  const b = state.data.band;
  for (const k of ['hr', 'hrv', 'spo2', 'stress'] as const) {
    if (b.timing[k] !== undefined && b.timing[k] !== 255) await setTiming(k, p[k]);
  }
  if (dayTemp(b)) await setTempTiming(p.temp);
}

const setAndRead = (write: Uint8Array, read: Uint8Array, optimistic: (d: Data) => Data) =>
  act(async (b) => {
    await b.tell(write);
    if (!(await b.ask(read, { tries: 1 }))) update(optimistic);
  });
const patchBand = (patch: Partial<Data['band']>) => (d: Data): Data => ({ ...d, band: { ...d.band, ...patch } });

export const setHrAlert = (on: boolean, bpm: number) => setAndRead(cmd.setHrAlert(on, bpm), cmd.hrAlert(), patchBand({ hrAlert: { on, bpm } }));
export const setReminder = (r: Reminder) => setAndRead(cmd.setReminder(r), cmd.reminder(), patchBand({ reminder: r }));
export const setVibration = (level: number) => setAndRead(cmd.setVibration(level), cmd.vibration(), patchBand({ vibration: level }));
export const setSos = (on: boolean) => setAndRead(cmd.setSos(on), cmd.sos(), patchBand({ sos: on }));
export const setShutter = (on: boolean) => setAndRead(cmd.setShutter(on), cmd.shutter(), patchBand({ shutter: on }));
export const setRfPower = (high: boolean) => setAndRead(cmd.setRfPower(high), cmd.rfPower(), patchBand({ rfPower: high ? 4 : 0 }));
export const setBrightness = (v: number) => setAndRead(cmd.setBrightness(v), cmd.brightness(), patchBand({ brightness: v }));
export const setAutoLock = (s: number) => setAndRead(cmd.setAutoLock(s), cmd.autoLock(), patchBand({ autoLock: s }));
export const setDisplay = (features: number[]) => setAndRead(cmd.setDisplay(features), cmd.display(), patchBand({ display: features }));

export const saveAlarm = (a: Alarm) =>
  setAndRead(cmd.setAlarm(a), cmd.alarms(), (d) => patchBand({ alarms: [...(d.band.alarms ?? []).filter((x) => x.id !== a.id), a].sort((x, y) => x.id - y.id) })(d));
export const deleteAlarm = (id: number) =>
  setAndRead(cmd.deleteAlarm(id), cmd.alarms(), (d) => patchBand({ alarms: (d.band.alarms ?? []).filter((x) => x.id !== id) })(d));

/** The goals are kept here and written to the band now and at every sync from now on. */
/** The habit journal (data/habits.ts): one habit on or off for a day, or the day marked as logged with none of them. */
/** The question of the day on screen, answered, put off or switched off (data/questions.ts). */
export function questionShown(q: Question, today: string) {
  const s = state.data.questions ?? FRESH;
  const next = shownQ(s, q, today);
  if (next !== s) update((d) => ({ ...d, questions: next }));
}
export function answerQuestion(q: Question, today: string, habits: { day: string; ids: string[] } | null, off = false) {
  update((d) => {
    let out = d;
    if (habits) {
      out = habits.ids.length ? habits.ids.reduce((x, id) => toggleHabit(x, habits.day, id, true), out) : markLogged(out, habits.day);
      // asked only after a bad morning: such days would make every habit look worse, so the analysis leaves them out
      const entry = out.tags[habits.day];
      if (entry && q.kind === 'causes') out = { ...out, tags: { ...out.tags, [habits.day]: { ...entry, asked: true } } };
    }
    return { ...out, questions: answeredQ(out.questions ?? FRESH, q, today, off) };
  });
}
export const putOffQuestion = (q: Question, today: string) => update((d) => ({ ...d, questions: laterQ(d.questions ?? FRESH, q, today) }));

/** The day's migraine: 1 light, 2 moderate, 3 severe, 0 none, below 0 not filled in (data/migraine.ts). */
export const setMigraine = (key: string, level: number) => update((d) => setMigraineLevel(d, key, level));

export const setHabit = (key: string, habit: string, on: boolean) => update((d) => toggleHabit(d, key, habit, on));
/** Deletes a wrong night or workout for good (model.ts removeEntry). */
/**
 * One short buzz of the band, for guided breathing: a message of the kind "other" (or SMS where the band lists no "other").
 * False when no band is connected, so the screen can buzz the phone instead.
 */
export async function pulse(): Promise<boolean> {
  if (!band?.connected || state.demo) return false;
  const kinds = state.data.band.messageTypes ?? [];
  await band.tell(cmd.message(kinds.includes(128) || !kinds.length ? 128 : 1)).catch(() => {});
  return true;
}

/** A breathing session, saved when it ends; `patch` adds what comes later (the heart rate after). */
export const saveRelax = (r: RelaxSession) => update((d) => ({ ...d, relax: [...(d.relax ?? []).filter((x) => x.at !== r.at), r].slice(-500) }));
export const patchRelax = (at: number, patch: Partial<RelaxSession>) => update((d) => ({ ...d, relax: (d.relax ?? []).map((x) => (x.at === at ? { ...x, ...patch } : x)) }));

export const deleteEntry = (kind: 'sleep' | 'workout', start: number) => update((d) => removeEntry(d, kind, start));
/** Adds a sport to the favourites or takes it out. */
export const toggleFavouriteSport = (type: number) => update((d) => ({ ...d, sports: toggleSport(d.sports, type) }));
export const setEffortRules = (rules: { reserve: number; minutes: number }) => update((d) => ({ ...d, effortRules: rules }));
/** Adds a workout by hand (`old` null) or changes one: its sport, and for one added by hand or named, its times. */
export const saveWorkout = (old: Workout | null, type: number, start: number, end: number) => update((d) => saveManualWorkout(d, old, type, start, end));
/**
 * Carries out a change the AI assistant proposed and the owner confirmed (ai/actions.ts). Null when done, else why not (an
 * English text to translate).
 */
export function applyAiAction(a: AiAction): string | null {
  const at = actionStart(a as { date: string; start: string });
  const near = (w: Workout) => Math.abs(w.start - at) < 3 * 60_000;
  if (a.kind === 'add') {
    const end = at + a.minutes * 60_000;
    if (!Number.isFinite(at) || a.minutes < 5 || a.minutes > 600) return 'The proposal has no valid time.';
    if (end > Date.now()) return 'The workout cannot end in the future.';
    let type = a.type ?? resolveSport(a.sport, state.data.customSports);
    if (type === null) { update((d) => addCustomSport(d, a.sport)); type = resolveSport(a.sport, state.data.customSports); }
    if (type === null) return 'The proposal has no valid sport.';
    const kind = type;
    update((d) => saveManualWorkout(d, null, kind, at, end));
    return null;
  }
  if (a.kind === 'goals') {
    void saveGoals({ ...state.data.goals, ...(a.steps ? { steps: a.steps } : {}), ...(a.kcal ? { kcal: a.kcal } : {}), ...(a.minutes ? { minutes: a.minutes } : {}) });
    return null;
  }
  if (a.kind === 'sport' || a.kind === 'delete') {
    const w = state.data.workouts.find(near);
    if (!w) return 'No workout starts then.';
    if (a.kind === 'delete') { update((d) => removeEntry(d, 'workout', w.start)); return null; }
    let type = a.type ?? resolveSport(a.sport, state.data.customSports);
    if (type === null) { update((d) => addCustomSport(d, a.sport)); type = resolveSport(a.sport, state.data.customSports); }
    if (type === null) return 'The proposal has no valid sport.';
    const kind = type;
    update((d) => setWorkoutSport(d, w.start, kind));
    return null;
  }
  return null;
}
export const setTodayLayout = (layout: TodayLayout) => update((d) => ({ ...d, todayLayout: layout }));
export const setSportIcon = (type: number, icon: string) => update((d) => ({ ...d, sportIcons: { ...d.sportIcons, [String(type)]: icon } }));
export const addOwnSport = (name: string) => update((d) => addCustomSport(d, name));
export const hideSport = (type: number) => update((d) => removeSport(d, type));
export const showSport = (type: number) => update((d) => restoreSport(d, type));
export const changeWorkoutSport = (start: number, type: number) => update((d) => setWorkoutSport(d, start, type));
/** The owner named a stretch of raised heart rate: it becomes a workout of that kind. */
export const confirmEffort = (e: Effort, type: number) => update((d) => putWorkout(d, effortWorkout(d, e, type)));
/** The owner said the stretch was no workout: it is not asked about again. */
export const dismissEffort = (e: Effort) => update((d) => ({ ...d, dismissed: [...(d.dismissed ?? []), { start: e.start, end: e.end }] }));
export const logNoHabits = (key: string) => update((d) => markLogged(d, key));
/** The journal's "none of them" chip: on clears the day's habits and logs it, off un-logs the day. */
export const setNoneOfThem = (key: string, on: boolean) => update((d) => noneOfThem(d, key, on));

export async function saveGoals(goals: Goals) {
  update((d) => ({ ...d, goals, managed: true }));
  if (band) await setAndRead(cmd.setGoals(goals), cmd.goals(), patchBand({ goals }));
}
export async function saveProfile(profile: Profile) {
  update((d) => ({ ...d, profile, managed: true }));
  if (band) {
    await act((b) => b.tell(setUserInfo({
      heightCm: profile.heightCm, weightKg: profile.weightKg, age: Math.max(1, new Date().getFullYear() - profile.birthYear), male: profile.male, strideCm: profile.strideCm,
    })));
  }
}

export async function find(on: boolean) {
  set({ finding: on });
  await act((b) => b.tell(cmd.find(on)));
}

/** The band's buzzing on or off at a strength (1–3), for the vibration rhythms; false without a connected band. */
export async function vibe(on: boolean, level?: number): Promise<boolean> {
  if (!band?.connected) return false;
  if (level !== undefined) await band.tell(cmd.setVibration(level)).catch(() => {});
  await band.tell(cmd.find(on)).catch(() => {});
  return true;
}

export const power = (what: 'restart' | 'shutdown' | 'reset') => act((b) => b.tell(cmd[what]()));

/** One notification type to the band's light or motor (no text): for trying it out, a web page sees no phone notifications. */
export const sendMessage = (type: number) => act((b) => b.tell(cmd.message(type)));

// ── Workouts ──

/** Starts a workout on the band; a sport the band does not know is started as its stand-in kind and filed under its own name. */
export async function startTraining(type: number, goalType = 0xff, goal = 0) {
  await act(async (b) => {
    await b.tell(cmd.training(bandKind(type), goalType, goal));
    const at = Date.now();
    if (bandKind(type) !== type) update((d) => ({ ...d, relabel: [...(d.relabel ?? []), { at, type }] }));
    set({ training: { type, state: 'running', startedAt: at, pausedMs: 0, hr: [], startSteps: state.data.live?.steps ?? 0 } });
  });
}
export async function pauseTraining(pause: boolean) {
  const t = state.training;
  if (!t) return;
  await act(async (b) => {
    await b.tell(cmd.training(pause ? 0xfe : 0xfd));
    set({ training: pause ? { ...t, state: 'paused', pausedAt: Date.now() } : { ...t, state: 'running', pausedMs: t.pausedMs + (Date.now() - (t.pausedAt ?? Date.now())), pausedAt: undefined } });
  });
}
export async function endTraining() {
  await act(async (b) => {
    await b.tell(cmd.training(0xff));
    set({ training: null });
  });
  // the band files the record; read it
  setTimeout(() => void sync('full'), 1_500);
}

// ── Data kept only here ──

export const saveTag = (key: string, tag: DailyTag) => update((d) => ({ ...d, tags: { ...d.tags, [key]: tag } }));
export const dismiss = () => set({ error: null, notice: null });
/** Shows a notice in the banner of every screen until it is closed. */
export const notify = (text: string) => set({ notice: text });
export const today = () => dayKey(Date.now());

/** Everything the app keeps, as JSON text (for the owner's own copy). */
export function exportData(): string {
  const { band: b, ...rest } = state.data;
  return JSON.stringify({ exportedAt: new Date().toISOString(), app: 'moop', band: { ...b, silent: undefined }, ...rest }, null, 1);
}

/** Adds what a backup holds and this device lacks (data/backup.ts); throws BackupError for a file that is not a MOOP backup. */
export function restoreBackup(text: string) {
  if (state.demo) throw new BackupError('The demo cannot restore a backup.');
  const backup = parseBackup(text, Date.now());
  update((d) => mergeBackup(d, backup));
  return Object.keys(state.data.days).length;
}

export async function deleteAllData() {
  disconnect();
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  await AsyncStorage.multiRemove(keys).catch(() => {});
  saved = emptyData();
  set({ data: saved, demo: false });
}

/** The communication log; first the freezes kept across starts of the app (stall.ts), the reason to share it after one. */
export const bandLog = () => {
  const lines = state.log.map((l) => `${new Date(l.at).toISOString().slice(11, 23)} ${l.dir === 'out' ? '>' : l.dir === 'in' ? '<' : '#'} ${l.text}`);
  const stalls = stallLines();
  return [...(stalls.length ? ['# freezes (the last 40, also from earlier starts)', ...stalls, '# the log'] : []), ...lines].join('\n');
};
