// The state of the app and everything it does with the band. One band at a time; the data lives on the device only (AsyncStorage).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import Constants from 'expo-constants';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppState, Platform } from 'react-native';

import * as ble from '../ble/ble';
import type { Found } from '../ble/types.ts';
import { Band, type LogLine } from '../crp/band.ts';
import { BandLink, type Conn, type Target } from '../crp/link.ts';
import { type Alarm, type BandEvent, cmd, type Goals, type Reminder, type SpotKind, type TimingKind } from '../crp/extra.ts';
import { identityResults, PROBES, type ProbeResult, probeReport, probeResult } from '../crp/probe.ts';
import { CRP, frame, queryTimingState, setHonestHrv, setUserInfo, timing, toHex } from '../crp/protocol.ts';
import { otaFrames, runOta } from '../crp/ota.ts';
import { SimBand } from '../crp/sim.ts';
import { downloadUpdate, findOfficial, findUpdate, type Offer, zipImages } from '../crp/vendorUpdate.ts';
import { findMoop, holdsVersion } from '../crp/moopFeed.ts';
import { isMoopFirmware } from '../data/firmware.ts';
import { syncBand, type SyncMode } from '../crp/sync.ts';
import { type DailyTag, type Data, dayKey, emptyData, readMode, fold, type Profile, putWorkout, type RelaxSession, removeEntry, toggleSport, setWorkoutSport, addCustomSport, removeSport, restoreSport } from '../data/model.ts';
import { bandKind, sportName } from '../data/sportNames.ts';
import type { TodayLayout } from '../data/today.ts';
import { actionStart, type AiAction, resolveSport } from '../ai/actions.ts';
import { type Effort, effortWorkout, heartRateText, saveManualWorkout } from '../data/efforts.ts';
import { calm, chosenOfficial, cutShort, decide, failed, givenUp, looks, seen, tried, underWay } from '../data/autoUpdate.ts';
import { withoutAddress } from '../data/share.ts';
import type { Workout } from '../data/model.ts';
import { markLogged, noneOfThem, toggleHabit } from '../data/habits.ts';
import { afterSync, healthBusy, loadHealth } from './health.ts';
import { autoUpdate, changeAuto, loadAuto } from './autoUpdate.ts';
import { enableShare, forgetShare, loadShare, sendShare, shareWanted } from './share.ts';
import { disconnectIntervals, intervalsAfterSync, intervalsBusy, loadIntervals } from './intervals.ts';
import { success } from '../ui/haptics.ts';
import { loadNotify, notifyAfterSync } from './notify';
import { updateWidget } from '../widget';
import { busy, busyIfIdle, done, stallLines, startSettled, watchStalls } from './stall.ts';
import { answered as answeredQ, FRESH, later as laterQ, type Question, shown as shownQ } from '../data/questions.ts';
import { fromStored, storedChanges } from '../data/stored.ts';
import { setMigraineLevel } from '../data/migraine.ts';
import { BackupError, mergeBackup, parseBackup } from '../data/backup.ts';

/** `live`: the heart rate the band streams while it measures (standard heart rate service), before the result comes. */
export type Measure = { kind: SpotKind; startedAt: number; value?: number; value2?: number; failed?: boolean; live?: number };
export type TrainingNow = { type: number; state: 'running' | 'paused'; startedAt: number; pausedMs: number; pausedAt?: number; hr: number[]; startSteps: number };

export type State = {
  ready: boolean;
  data: Data;
  conn: Conn;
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
  phase: 'looking' | 'latest' | 'ready' | 'reading' | 'switching' | 'downloading' | 'sending' | 'restarting' | 'done' | 'failed';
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
  const { puts, deletes } = storedChanges(saved, d);
  saved = d;
  try {
    if (puts.length) await AsyncStorage.multiSet(puts.map(([k, v]): [string, string] => [PREFIX + k, v]));
    if (deletes.length) await AsyncStorage.multiRemove(deletes.map((k) => PREFIX + k));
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
  saved = data;
  if (!demo) {
    try {
      const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
      const all = new Map((await AsyncStorage.multiGet(keys)).map(([k, v]) => [k.slice(PREFIX.length), v === null ? null : JSON.parse(v)] as const));
      const stored = fromStored(all, Date.now());
      data = stored.data;
      saved = stored.saved;
      setHonestHrv(isMoopFirmware(data.band.firmware));
    } catch (e) {
      console.warn('load failed', e);
    }
    await Promise.all([loadShare(), loadAuto()]);
  }
  busy('first draw of the screens');
  set({ data, ready: true, demo });
  void afterInteractions().then(() => { done('first draw of the screens'); startSettled(note); });
  // the home screen widget shows the stored numbers at once, not only after the next read of the band
  // the widget keeps its last picture; it is brought up to date once the app has settled, not while the first screen draws
  if (!demo) setTimeout(() => void afterInteractions().then(() => { busy('widget'); return updateWidget(state.data); }).finally(() => done('widget')).catch(() => {}), 8_000);
  if (demo) await connectDemo();
  else {
    tellAuto();
    // the screens first: the band is reached once the first screen has drawn and settled, so the menu answers at once
    setTimeout(() => void afterInteractions().then(() => autoConnect()), 1_200);
    // the vendor's app reconnects when it comes to the foreground; so does this one
    AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      tellAuto();
      // as at the start: the screens come back and answer first, the band is reached after that
      busy('back from the background');
      setTimeout(() => void afterInteractions().then(() => { done('back from the background'); return autoConnect(); }), 1_200);
    });
    void ble.onTurnedOn(() => { if (AppState.currentState === 'active') void autoConnect(); }).catch(() => {});
  }
}

// ── The band ──

/** The connected band; kept up by `link` (crp/link.ts). */
let band: Band | null = null;
let stopSync = false;
let stopProbe = false;
/** The owner tapped Odpojit: no automatic reconnect in this page until a tap connects again. */
let userOff = false;

const log = (l: LogLine) => { state = { ...state, log: [...state.log.slice(-399), l] }; };
const note = (text: string) => log({ at: Date.now(), dir: 'note', text });
/** A line in the communication log from elsewhere in the app (the AI assistant's calls: model and outcome, never the key or data). */
export const logNote = note;

/** The self-test's wait for one measurement (measureFor): settled by what the band sends, at once. */
let awaited: { kind: SpotKind; settle: (value: string | null) => void } | null = null;
/** Whether the band's refusal is about the measurement under way. */
const refuses = (e: { group: number; cmd: number }, kind: SpotKind) => { const f = cmd.measure(kind, false); return f[4] === e.group && f[5] === e.cmd; };

function onEvents(events: BandEvent[]) {
  const now = Date.now();
  update((d) => fold(d, events, now));
  for (const e of events) {
    if ((e.type === 'spot' || e.type === 'spot2') && state.measure && e.kind === state.measure.kind) {
      const value2 = 'value2' in e ? e.value2 : undefined;
      set({ measure: { ...state.measure, value: e.value, value2 } });
      if (awaited?.kind === e.kind) awaited.settle(`${e.value}${value2 !== undefined ? `/${value2}` : ''}`);
      void band?.tell(cmd.measure(e.kind, false)).catch(() => {});
    } else if (e.type === 'rejected' && state.measure && !state.measure.value && refuses(e, state.measure.kind)) {
      set({ measure: { ...state.measure, failed: true } });
      awaited?.settle(null);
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
    else if (e.type === 'worn' && !e.worn && state.measure && !state.measure.value) { set({ measure: { ...state.measure, failed: true } }); awaited?.settle(null); }
    else if (e.type === 'trainingState') {
      // 0 idle, 1 running, 2 paused: a workout started or ended on the band itself
      if (e.state === 0 && state.training) set({ training: null });
    }
  }
}

/** What the error banner says when the band did not let this phone pair. */
const PAIR_REFUSED = 'The band did not let this phone pair. Connect again and press the band\'s button while it buzzes and flashes.';
/** What it says when the remembered band cannot be reached for a while. */
const AWAY = 'The band is not reachable now. MOOP keeps trying while it is open.';
const NO_BLUETOOTH = 'Turn Bluetooth on.';
let bluetoothOff = false;

const link = new BandLink({
  firmware: () => state.data.band.firmware,
  attended: () => AppState.currentState === 'active',
  note,
  prepare(b) {
    b.log = log;
    b.subscribe(onEvents);
    if (state.demo) b.gapMs = 5;
  },
  conn: (conn) => set({ conn }),
  pairing: (on) => set({ pairing: on ? 'waiting' : null }),
  ready(b, info) {
    band = b;
    update((d) => ({ ...d, band: { ...d.band, id: info.id, name: info.name } }));
    set({ error: null });
    // an update goes through the official firmware for a moment, which would give the days it last measured as today's: the
    // days are read once the new firmware runs
    void sync(updating() ? 'version' : readMode(state.data, Date.now()));
  },
  closed(b) {
    if (band !== b) return;
    band = null;
    // a value that came stays on its screen
    set({ sync: null, measure: state.measure?.value !== undefined ? state.measure : null, finding: false, liveHr: null });
    awaited?.settle(null);
  },
  problem(p) {
    if (p === 'away') set({ error: bluetoothOff ? NO_BLUETOOTH : AWAY });
    else if (p === 'refused') set({ error: PAIR_REFUSED });
    // closing the browser's chooser is not an error
    else set({ error: /cancel|chooser/i.test(p.message) ? null : p.message || 'The band could not be connected.' });
  },
});

/** A firmware update runs: it follows the band's restarts by itself. */
const updating = () => ['reading', 'switching', 'downloading', 'sending', 'restarting'].includes(state.fwUpdate?.phase ?? '');

const target = (d: Found): Target => ({
  id: d.id,
  name: d.name || state.data.band.name || '',
  known: d.id === state.data.band.id,
  async open(b, stop) {
    bluetoothOff = ble.BLE === 'native' && !(await ble.available().catch(() => false));
    if (bluetoothOff) throw new Error(NO_BLUETOOTH);
    const t = await ble.open(d, b.handlers, stop);
    b.transport = t;
    return { id: t.id, name: t.name || d.name };
  },
  bonded: () => ble.bonded(d.id),
  forget: () => ble.forget(d.id),
});

async function connectDevice(d: Found) {
  userOff = false;
  set({ error: null });
  await link.connect(target(d));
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
  // without a screen the root layout never ran: load the Health Connect and Intervals.icu choices here
  await Promise.all([init(), loadHealth(), loadIntervals(), loadNotify()]);
  const id = state.data.band.id;
  if (state.demo || !id || id === 'sim' || updating()) return 'skipped';
  // a finished read stamps `lastSync`; the connect below starts one by itself, an open connection gets one asked for
  const began = Date.now();
  const before = state.data.band.lastSync;
  const n = reads;
  const read = () => state.data.band.lastSync !== before;
  const ended = () => reads !== n && (read() || cutShort(autoUpdate(), state.data.band.firmware));
  const settle = async () => {
    await extras;
    await waitFor(() => !healthBusy() && !intervalsBusy(), 60_000);
    await flushSave();
  };
  try {
    if (state.conn === 'on') void sync('full');
    else void autoConnect();
    await waitFor(() => state.conn === 'on' || read(), 90_000);
    if (state.conn !== 'on' && !read()) return 'skipped';
    await waitFor(() => ended() || state.conn === 'off', 180_000);
    await settle();
    // Android ends the work after some 10 minutes, and an update takes about 4
    if (Date.now() - began < UPDATE_START_MS) {
      await updateByItself();
      await waitFor(() => !state.sync, 120_000);
      await settle();
    }
    return read() ? 'read' : 'skipped';
  } finally {
    // the band holds one connection: it is let go however this ended, also an attempt still under way
    if (AppState.currentState !== 'active') await Promise.race([link.stop(), wait(10_000)]);
  }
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
  const id = state.data.band.id;
  if (state.demo || userOff || !id || id === 'sim') return;
  // a read or an update under way finds out by itself when the band stops answering
  if (state.conn === 'connecting' || (state.conn === 'on' && (state.sync || updating()))) return;
  const d = await ble.known(id).catch(() => null);
  if (!d || userOff) return;
  if (state.conn === 'off') note('reconnecting the remembered band');
  await link.wake(target(d));
}

/** The remembered band where it can be reached without asking, else the chooser or the scan. Call it from a tap. */
export async function connectAny(): Promise<'ok' | 'scan'> {
  return (await connectKnown()) ? 'ok' : connect();
}

export const scanBands = ble.scan;
export const canRemember = ble.canRemember;
export const BLE_KIND = ble.BLE;

export async function connectDemo() {
  set({ demo: true, error: null });
  await link.connect({
    id: 'sim', name: 'SimBand', known: false,
    async open(b) {
      const t = new SimBand(b.handlers);
      b.transport = t;
      return { id: t.id, name: t.name };
    },
  });
}

export function disconnect() {
  userOff = true;
  stopSync = true;
  void link.stop();
}

/** The notification and widget work of the last sync; a background read waits for it before the app is put away. */
let extras: Promise<unknown> = Promise.resolve();
/** Counts the reads that ended, however they did. */
let reads = 0;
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
  const read = (what: SyncMode) => syncBand(b, {
    data: () => state.data,
    put: update,
    progress: (n, total, label) => { busy(`reading the band: ${label}`); set({ sync: { done: n, total, label } }); },
    stopped: () => stopSync,
    optionalMs: state.demo ? 300 : undefined,
    endSleep: AppState.currentState === 'active',
  }, what);
  let cut = false;
  try {
    // an update cut short left the band on the official firmware: what that one holds is not the owner's last days
    const under = state.demo ? undefined : autoUpdate().started;
    if (mode !== 'version' && under && !under.sent) {
      await read('version');
      cut = cutShort(autoUpdate(), state.data.band.firmware);
      if (cut) return note('an update was cut short: the days are read once it is finished');
    }
    await read(mode);
    if (mode === 'version') return;
    if (!state.demo) {
      void changeAuto((a) => seen(a, state.data.band.firmware, Date.now()));
      tellAuto();
    }
    await restoreTiming(b);
    // the made-up data of the demo never goes to Health Connect, Intervals.icu, notifications or the widget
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
        intervalsAfterSync(data);
        if (shareWanted(Date.now())) await sendShare(weekReport).catch(() => {});
      })();
    }
  } catch (e) {
    set({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    // felt only when the owner watches: not for a read in the background
    if (AppState.currentState === 'active' && state.conn === 'on' && !state.error && mode !== 'version' && Date.now() - started > 3000) success();
    busy('drawing the read data');
    set({ sync: null });
    void afterInteractions().then(() => done('drawing the read data'));
    note(`read took ${Date.now() - started} ms`);
    // the last questions got no answer: whether the band is still there is found out now, not at the next tap
    if (b.connected && b.silent >= 3) void link.check();
    if (mode !== 'version') reads++;
    // in the background the read that asked for this one goes on with it
    if (cut && AppState.currentState === 'active') void updateByItself();
  }
}

/** The log's newest part that goes to the owner's server with the week. */
const LOG_SENT = 60_000;
/** What goes to the owner's own server (state/share.ts): the week's export and the communication log, no name and no band address. */
const weekReport = () => withoutAddress([
  heartRateText(state.data, today(), Date.now(), { version: Constants.expoConfig?.version ?? '?', sport: (x) => sportName(x, state.data.customSports), band: true }),
  '',
  '# log',
  bandLog(LOG_SENT),
].join('\n'), state.data.band.id);
export const shareTo = (address: string) => enableShare(address, weekReport);
export const shareNow = () => sendShare(weekReport);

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

/** One measurement the owner would start by hand: a value, a refusal, or nothing in `ms`. The band's answer itself ends the wait:
 * a look every half second missed an HRV that came before the phone slept and the link ended (0.5.53). */
async function measureFor(kind: SpotKind, ms: number): Promise<string | null> {
  const answer = new Promise<string | null>((settle) => { awaited = { kind, settle }; });
  await measure(kind);
  if (!state.measure) awaited?.settle(null);
  // the second after it: a phone that woke up gets its timers before what the band sent meanwhile
  const value = await Promise.race([answer, wait(ms).then(() => wait(1_000)).then(() => null)]);
  awaited = null;
  if (value === null) await stopMeasure();
  else set({ measure: null });
  return value;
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
  // some minutes without a touch: a phone that sleeps stops its timers and lets the band go
  await activateKeepAwakeAsync('selftest').catch(() => {});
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
        // what follows is for finding faults: kept raw, as the battery's
        const extra = r && r.frame.length > 9 ? ` · ${toHex(r.frame.subarray(9))}` : '';
        return e && e.type === 'pairing' ? { ok: !e.needed, text: `${e.needed ? 'must pair' : 'allowed'}, ${e.encrypted ? 'encrypted' : 'not encrypted'}${extra}` } : { ok: null, text: 'no answer (before 0.7.0)' };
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
    await step('hr', 'Heart rate', async () => { const v = await measureFor('hr', 110_000); return { ok: !!v, text: v ? `${v} bpm` : 'no value' }; });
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
    void deactivateKeepAwake('selftest').catch(() => {});
    note('self-test ends');
    set({ selftest: { running: false, steps: [...steps] } });
  }
}
export const cancelSelfTest = () => { stopTest = true; if (awaited) awaited.settle(null); else void stopMeasure().catch(() => {}); };

/** What a message or a chat takes in one piece: 20 000 characters at most, the result and the survey before the log included. */
const LOG_SHARED = 14_000;
/** The self-test's result and then the newest part of the communication log, for the owner to send. */
export const selfTestReport = () => [
  `MOOP ${Constants.expoConfig?.version ?? '?'} · ${state.data.band.firmware ?? '?'} · ${new Date().toISOString()}`,
  ...state.selftest.steps.map((s) => `${s.status === 'ok' ? '✓' : s.status === 'failed' ? '✗' : s.status === 'info' ? '·' : '…'} ${s.name}: ${s.text}`),
  ...(state.probe.results.length ? ['', probeReport(state.probe.results)] : []),
  '',
  bandLog(LOG_SHARED),
].join('\n');

const need = () => { if (!band) throw new Error('The band is not connected.'); return band; };
/** Runs a command and shows its failure instead of throwing into the screen. */
async function act(run: (b: Band) => Promise<void>) {
  try { await run(need()); } catch (e) { set({ error: e instanceof Error ? e.message : String(e) }); }
}

// ── Firmware update ──

/** The least battery an update may start with: the band must not switch off while it rewrites its start record. */
export const UPDATE_BATTERY = 50;
/** The least for finishing one that was cut short: the band is on the official firmware, which nobody chose. */
const FINISH_BATTERY = 30;
/** A read in the background starts an update only this soon after its own start. */
const UPDATE_START_MS = 180_000;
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

/** Asks the MOOP firmware server for its newest firmware for this band (on a tap; by itself see updateByItself). */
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
  const cut = cutShort(autoUpdate(), state.data.band.firmware);
  // The offer may have waited here for hours, and the server keeps only the newest firmware: a newer one is offered instead.
  // The files come first of all, so that a failed download leaves the band as it was.
  let files: Record<string, Uint8Array>;
  try {
    set({ fwUpdate: { phase: 'downloading', offer } });
    if (offer.moop) {
      const newest = await findMoop(state.data.band.firmware ?? '');
      if (newest && newest.offer.version !== offer.version) return void (await lookForMoop());
    }
    files = offer.fromFile ? pickedFirmware ?? {} : await downloadUpdate(offer);
    if (offer.moop && !holdsVersion(files, offer.version)) throw new Error('The downloaded zip is not the firmware the server named.');
  } catch (e) {
    note(`firmware update stopped: ${message(e)}`);
    return set({ fwUpdate: { phase: 'failed', offer, error: message(e) } });
  }
  // An update may erase what the band holds, so what was not read yet (the night, in the morning) is read first. Not where an
  // earlier one was cut short: the days were read before that one.
  if (!state.demo && !cut) {
    set({ fwUpdate: { phase: 'reading', offer } });
    for (const until = Date.now() + 120_000; state.sync && Date.now() < until;) await wait(1_000);
    const before = state.data.band.fullSyncAt;
    await sync('full');
    if (state.data.band.fullSyncAt === before) return set({ fwUpdate: { phase: 'failed', offer, error: 'The band\'s data could not be read first; nothing was changed.' } });
  }
  await band.readDirect().catch(() => {});
  const battery = state.data.band.battery;
  if (battery === undefined || battery < (cut ? FINISH_BATTERY : UPDATE_BATTERY)) return set({ fwUpdate: { phase: 'ready', offer, error: 'battery' } });
  if (byItself) await changeAuto((a) => tried(a, offer.version));
  // MOOP firmware over MOOP firmware: an update goes into the bank the band does not run, and that is where the official
  // firmware waits. So the band first goes back to the official one for a moment and the update is installed from there, into
  // the bank MOOP firmware had: the official firmware stays on the band, the way back always there.
  if (isMoopFirmware(state.data.band.firmware) && (offer.moop || isMoopFirmware(offer.version))) {
    const other = await otherBank();
    if (other?.valid && other.version.startsWith('MOY-')) {
      set({ fwUpdate: { phase: 'switching', offer } });
      // stored before the band leaves its firmware: whatever ends this update, the next read knows about it
      if (!state.demo) await changeAuto((a) => underWay(a, offer.version));
      if (!(await restartInto(other.version))) return set({ fwUpdate: { phase: 'failed', offer, error: 'The band did not go back to the official firmware first; nothing was changed.' } });
      // the read that follows a reconnect first: the update needs the band to itself
      for (const until = Date.now() + 120_000; state.sync && Date.now() < until;) await wait(1_000);
      if (!band?.canUpdate) return set({ fwUpdate: { phase: 'failed', offer, error: 'Connect the band first.' } });
    }
  }
  try {
    await activateKeepAwakeAsync('firmware').catch(() => {});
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
    if (!state.demo) await changeAuto((a) => (isMoopFirmware(offer.version) ? underWay(a, offer.version, true) : chosenOfficial(a)));
    // the band restarts into the new firmware; the usual reconnect reads its version
    for (const until = Date.now() + 180_000; Date.now() < until;) {
      await wait(3_000);
      if (state.data.band.firmware === offer.version && !state.sync) {
        set({ fwUpdate: { phase: 'done', offer } });
        return void sync(readMode(state.data, Date.now()));
      }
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

/** MOOP installs a firmware by itself now. */
let byItself = false;
const BY_ITSELF = 'MOOP is updating the band\'s firmware by itself. Keep the phone near the band for a few minutes.';

/** Tells the owner, once the app is on screen, what became of an update that ran by itself, or that one is under way. */
function tellAuto() {
  if (AppState.currentState !== 'active') return;
  const { tell } = autoUpdate();
  if (byItself && updating()) set({ notice: BY_ITSELF });
  else if (tell) {
    set({ notice: tell });
    void changeAuto(({ tell: _told, ...a }) => a);
  }
}

/**
 * Installs a newer MOOP firmware by itself where the owner allowed it (data/autoUpdate.ts): after a read in the background, and
 * also with the app on screen when an earlier update was cut short and left the band on the official firmware.
 */
async function updateByItself() {
  const fw = state.data.band.firmware;
  const cut = cutShort(autoUpdate(), fw);
  const watched = () => AppState.currentState === 'active';
  const taken = () => updating() || state.fwUpdate?.phase === 'looking' || state.selftest.running || state.probe.running || !band?.canUpdate || state.data.band.firmware !== fw;
  if (state.demo || byItself || !fw || !looks(autoUpdate(), fw, Date.now()) || (watched() && !cut) || taken()) return;
  byItself = true;
  try {
    const found = await findMoop(fw);
    if (taken() || (watched() && !cut)) return;
    const version = found?.offer.version ?? '';
    const free = cut || (!state.training && !state.measure && calm(state.data.days[today()]?.hr, Date.now()));
    const what = found ? decide(autoUpdate(), fw, { version, auto: found.auto }, { battery: state.data.band.battery, least: cut ? FINISH_BATTERY : UPDATE_BATTERY, free }) : 'no';
    note(`firmware by itself: the server has ${version || 'none'}, ${what}`);
    if (what === 'no') return await changeAuto((a) => (cut ? givenUp(a) : { ...a, waits: undefined, lookedAt: Date.now() }));
    if (what === 'wait') return;
    if (what === 'install' && found) {
      set({ fwUpdate: { phase: 'ready', offer: { ...found.offer, moop: true, notes: found.notes }, from: 'moop' }, ...(watched() ? { notice: BY_ITSELF } : {}) });
      await installUpdate();
      const phase = getState().fwUpdate?.phase;
      if (phase === 'done') return;
      if (phase !== 'ready' && phase !== 'latest') return await changeAuto((a) => failed(a, version));
    }
    // the battery is too low
    await changeAuto((a) => ({ ...a, waits: version }));
    if (cut && watched()) set({ notice: 'An update of the band\'s firmware was cut short. Charge the band to at least 30 %; MOOP finishes it at the next read.' });
  } catch (e) {
    note(`firmware by itself: ${message(e)}`);
    if (cut && watched()) set({ notice: 'An update of the band\'s firmware was cut short, and the MOOP firmware server cannot be reached now. MOOP finishes it at the next read.' });
  } finally {
    byItself = false;
    if (!watched() && !updating()) closeUpdate();
    tellAuto();
  }
}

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
  if (!state.demo && !isMoopFirmware(version)) await changeAuto(chosenOfficial);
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
    update((d) => ({ ...d, band: { ...d.band, timingWanted: { ...d.band.timingWanted, [kind]: n }, ...(kind === 'hr' ? { hrSetAt: Date.now() } : {}) } }));
    await b.tell(timing(TIMING_SET[kind] as Parameters<typeof timing>[0], n));
    const r = await b.ask(queryTimingState(TIMING_STATE[kind] as Parameters<typeof queryTimingState>[0]), { tries: 1 });
    if (!r) update((d) => ({ ...d, band: { ...d.band, timing: { ...d.band.timing, [kind]: n } } }));
  });

/** Automatic heart rate stays off because the owner says so: not asked about again (data/heartWatch.ts). Nothing goes to the band. */
export const keepHrOff = () => update((d) => ({ ...d, band: { ...d.band, timingWanted: { ...d.band.timingWanted, hr: 0 } } }));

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
  // the recordings only help to find out why a heart rate came out wrong; a backup has no use for them
  const { band: b, recordings: _r, ...rest } = state.data;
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
  // the key lies in the keystore, outside the app's storage cleared below
  await disconnectIntervals(true);
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  await AsyncStorage.multiRemove(keys).catch(() => {});
  await Promise.all([forgetShare(), changeAuto(() => ({ on: false }))]);
  const data = emptyData();
  saved = { ...data, schema: undefined };
  set({ data, demo: false });
}

/** The communication log; first the freezes kept across starts of the app (stall.ts), the reason to share it after one. With
 * `limit` only its newest lines that fit into so many characters, and none of an update's parts. */
export const bandLog = (limit?: number) => {
  let lines = state.log.filter((l) => limit === undefined || !l.text.startsWith('4/1 ')).map((l) => `${new Date(l.at).toISOString().slice(11, 23)} ${l.dir === 'out' ? '>' : l.dir === 'in' ? '<' : '#'} ${l.text}`);
  const stalls = stallLines();
  if (limit !== undefined) {
    let from = lines.length;
    for (let left = limit; from > 0 && (left -= lines[from - 1].length + 1) >= 0;) from--;
    if (from) lines = [`# ${from} older lines left out`, ...lines.slice(from)];
  }
  return [...(stalls.length ? ['# freezes (the last 40, also from earlier starts)', ...stalls, '# the log'] : []), ...lines].join('\n');
};
