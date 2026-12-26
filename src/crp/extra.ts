// The rest of the CRP ring protocol as Da Halo 2.0.2 uses it (docs/PROTOCOL.md): the commands and replies beyond the history
// that protocol.ts already reads. Derived from how the vendor's app talks to the band; what the WOWME Vital really answers is only known for the
// frames in vital.test.mjs, so every decoder is tolerant and every question may stay unanswered.
import { decodeOta, type OtaEvent } from './ota.ts';
import { type CrpEvent, decodeFrame, frame, fromDeviceSeconds, isFrameStart, toDeviceSeconds } from './protocol.ts';

const HEADER = 6;
const SLOT_MS = 5 * 60_000;
const HALF_HOUR_MS = 30 * 60_000;
const MAX_DAY = 14;

export type SpotKind = 'hr' | 'hrv' | 'spo2' | 'stress' | 'temp' | 'bp';
export type TimingKind = 'hr' | 'hrv' | 'spo2' | 'stress';
export type SeriesKind = 'temp' | 'strength' | 'kcal' | 'active';

export type Alarm = {
  id: number;
  on: boolean;
  hour: number;
  minute: number;
  /** 0 once (on `date`), 1 every day, 2 the days of `days`. */
  mode: 0 | 1 | 2;
  /** Bits: Sunday 1, Monday 2 … Saturday 64. */
  days: number;
  /** For a single alarm: its calendar day. */
  date?: { year: number; month: number; day: number };
};

export type Goals = { steps: number; kcal: number; minutes: number; distanceM: number };
export type Reminder = { on: boolean; startHour: number; endHour: number; period: number; steps: number };

export type Training = {
  id: number;
  start: number;
  end: number;
  seconds: number;
  type: number;
  steps: number;
  distanceM: number;
  kcal: number;
  goalType: number;
  goalValue: number;
};

export type DetectedActivity = { id: number; type: number; start: number; end: number; steps: number; kcal: number; hr: number | null };

export type ExtraEvent =
  | OtaEvent
  | { type: 'battery'; percent: number; mv: number | null }
  | { type: 'timing'; kind: TimingKind; n: number }
  | { type: 'tempState'; state: number; mode: number }
  | { type: 'spo2Type'; mode: 0 | 1 | 2 }
  /** 2/13: the band's totals of a day; kcal and metres already scaled (the band sends kcal × 10 000 and centimetres). */
  | { type: 'dayTotals'; day: number; steps: number; kcal: number; seconds: number; distance: number }
  | { type: 'sample'; kind: SeriesKind; at: number; value: number }
  | { type: 'seriesPart'; kind: 'temp' | 'strength'; day: number; part: number; next: number | null }
  | { type: 'seriesDay'; kind: 'kcal' | 'active'; day: number }
  | { type: 'restingHrSupport'; supported: boolean }
  | { type: 'restingHr'; day: number; bpm: number }
  /** 7/16 [1, day]: breaths a minute at rest in the night that ended on the day (GoMore's on bands that have it). */
  | { type: 'breaths'; day: number; rate: number; confidence: number }
  | { type: 'spots'; kind: 'hr' | 'hrv' | 'spo2' | 'stress'; items: { at: number; value: number }[] }
  | { type: 'spot2'; kind: 'temp'; value: number }
  | { type: 'spot2'; kind: 'bp'; value: number; value2: number }
  | { type: 'goals'; goals: Goals }
  | { type: 'hrAlert'; on: boolean; bpm: number }
  | { type: 'reminder'; reminder: Reminder }
  | { type: 'alarms'; alarms: Alarm[] }
  | { type: 'vibration'; level: number }
  | { type: 'findStopped' }
  | { type: 'measuring'; busy: boolean }
  | { type: 'trainingState'; state: number; trainingType: number | null }
  | { type: 'trainingList'; items: { id: number; start: number; type: number }[] }
  | { type: 'training'; training: Training }
  | { type: 'trainingHr'; id: number; next: number | null; bpm: number[] }
  | { type: 'trainingTypes'; types: number[] }
  | { type: 'detectedList'; ids: number[] }
  | { type: 'detected'; activity: DetectedActivity }
  | { type: 'detectedZones'; id: number; minutes: [number, number, number, number, number] }
  | { type: 'detectedHr'; id: number; offset: number; bpm: number[] }
  | { type: 'gomore'; supported: boolean; kind: number }
  | { type: 'gomoreKey'; saved: boolean }
  /** MOOP firmware's 0x20/8: this link must pair first (the band keeps a phone), it is encrypted, a request waits for the band's
   * button, and whether the band keeps a paired phone at all (undefined where it does not say). */
  | { type: 'pairing'; needed: boolean; encrypted: boolean; waiting: boolean; bonded?: boolean }
  /** MOOP firmware's 0x20/1: minutes it recorded, oldest first, with the arm's largest angle change in degrees. */
  | { type: 'minutes'; items: { at: number; steps: number; angle: number; worn: boolean; charging: boolean }[] }
  /** MOOP firmware's 0x20/4 (0.7.14): a part of one recording of the light and the arm; `at` when it ended (0: there is none),
   * `total` its whole length in bytes. */
  | { type: 'recording'; at: number; total: number; from: number; bytes: number[] }
  | { type: 'sleepState'; asleep: boolean }
  | { type: 'sleepEnd'; ok: boolean }
  | { type: 'chronotype'; state: number; chronotype: number; confident: boolean; bedtime: number }
  | { type: 'sos'; on: boolean }
  | { type: 'shutterState'; on: boolean }
  | { type: 'shutter' }
  | { type: 'rfPower'; power: number }
  | { type: 'autoLock'; seconds: number }
  | { type: 'brightness'; value: number }
  | { type: 'displaySupport'; features: number[] }
  | { type: 'display'; features: number[] }
  | { type: 'messageTypes'; types: number[] }
  | { type: 'goalReached'; goal: number }
  | { type: 'sedentary' }
  | { type: 'hash'; hash: string }
  | { type: 'realtimeHr'; bpm: number };

export type BandEvent = CrpEvent | ExtraEvent;

// ── Commands ──

const u16 = (n: number) => [n & 0xff, (n >>> 8) & 0xff];
const u32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

/** Group/command numbers beside those of protocol.ts `CRP`. */
export const X = {
  GOALS_SET: [1, 2], GOALS: [2, 2],
  REMINDER_SET: [1, 4], REMINDER: [2, 4],
  HR_ALERT_SET: [1, 5], HR_ALERT: [2, 5],
  TRAINING: [1, 12], TRAINING_TYPES: [2, 12], TRAINING_STATE: [2, 23], TRAINING_HISTORY: [2, 20],
  TEMP_TIMING_SET: [1, 13], TEMP_STATE: [2, 21], TEMP_HISTORY: [2, 22], TEMP_MEASURE: [1, 32],
  SOS_SET: [1, 22], SOS: [2, 32],
  BP_MEASURE: [1, 25],
  SHUTTER_SET: [1, 33], SHUTTER: [2, 38], SHUTTER_PRESSED: [3, 23],
  RF_SET: [1, 34], RF: [2, 39],
  AUTOLOCK_SET: [1, 36], AUTOLOCK: [2, 41],
  BRIGHTNESS_SET: [1, 37], BRIGHTNESS: [2, 42],
  DISPLAY_SET: [1, 38], DISPLAY_SUPPORT: [2, 43], DISPLAY: [2, 44],
  MESSAGE: [1, 18], MESSAGE_TYPES: [2, 29],
  SPOTS_HR: [2, 9], SPOTS_HRV: [2, 10], SPOTS_SPO2: [2, 11], SPOTS_STRESS: [2, 25],
  DAY_TOTALS: [2, 13], KCAL: [2, 55], ACTIVE: [2, 56],
  MEASURING: [2, 24],
  SLEEP_STATE: [2, 48], RESTING_SUPPORT: [2, 51], RESTING: [2, 52],
  /** MOOP firmware's own: the recorded minutes, the recordings of the light and the arm (0.7.14), the pairing state (0.7.0). */
  MINUTES: [0x20, 1], RECORDING: [0x20, 4], PAIRING: [0x20, 8],
  RESET: [3, 0], SHUTDOWN: [3, 1], HASH: [3, 4], BATTERY: [3, 6], GOAL_REACHED: [3, 9], SEDENTARY: [3, 10], RESTART: [3, 14],
  GOMORE: [7, 0], GOMORE_KEY: [7, 1], CHRONOTYPE: [7, 7], DETECTED_LIST: [7, 8], DETECTED: [7, 9], SLEEP_STATE_G: [7, 10],
  SLEEP_END: [7, 11], STRENGTH: [7, 14], BREATHS: [7, 16], DETECTED_HR: [7, 20], DETECTED_ZONES: [7, 21],
  VIBRATION: [9, 0], ALARM: [9, 1], FIND: [9, 2],
} as const;

const f = (gc: readonly [number, number] | readonly number[], payload: readonly number[] = []) => frame(gc[0], gc[1], payload);

export const cmd = {
  goals: () => f(X.GOALS),
  setGoals: (g: Goals) => f(X.GOALS_SET, [...u32(g.steps), ...u16(g.kcal), ...u16(g.minutes), ...u32(g.distanceM)]),
  reminder: () => f(X.REMINDER),
  setReminder: (r: Reminder) => f(X.REMINDER_SET, [r.on ? 1 : 0, clamp(r.startHour, 0, 23), clamp(r.endHour, 0, 23), clamp(r.period, 0, 255), clamp(r.steps, 0, 255)]),
  hrAlert: () => f(X.HR_ALERT),
  setHrAlert: (on: boolean, bpm: number) => f(X.HR_ALERT_SET, [on ? 1 : 0, clamp(bpm, 0, 255)]),
  /** Start `01`, stop `00`; the result comes as a frame of the same group and command. */
  measure: (kind: SpotKind, start: boolean) =>
    frame(1, { hr: 9, hrv: 10, spo2: 11, stress: 14, bp: 25, temp: 32 }[kind], [start ? 1 : 0]),
  measuring: () => f(X.MEASURING),
  spots: (kind: 'hr' | 'hrv' | 'spo2' | 'stress') => f({ hr: X.SPOTS_HR, hrv: X.SPOTS_HRV, spo2: X.SPOTS_SPO2, stress: X.SPOTS_STRESS }[kind]),
  dayTotals: (day: number) => f(X.DAY_TOTALS, [day]),
  kcal: (day: number) => f(X.KCAL, [day]),
  active: (day: number) => f(X.ACTIVE, [day]),
  temp: (day: number, part = 0) => f(X.TEMP_HISTORY, [day, part]),
  tempState: () => f(X.TEMP_STATE),
  strength: (day: number, part = 0) => f(X.STRENGTH, [day, part]),
  restingSupport: () => f(X.RESTING_SUPPORT),
  resting: (day: number) => f(X.RESTING, [day]),
  breaths: (day: number) => f(X.BREATHS, [1, day]),
  battery: () => f(X.BATTERY),
  hash: () => f(X.HASH),
  // workouts
  trainingTypes: () => f(X.TRAINING_TYPES),
  trainingState: () => f(X.TRAINING_STATE),
  /** `state` is the workout type to start it, or 0xFE pause, 0xFD resume, 0xFF end. No goal: type 0xFF. */
  training: (state: number, goalType = 0xff, goal = 0) => f(X.TRAINING, [state & 0xff, goalType & 0xff, ...u32(goalType === 0xff ? 0 : goal)]),
  trainingList: () => f(X.TRAINING_HISTORY, [0]),
  trainingDetails: (id: number) => f(X.TRAINING_HISTORY, [2, id]),
  trainingHr: (id: number, offset: number) => f(X.TRAINING_HISTORY, [4, id, (offset >> 8) & 0xff, offset & 0xff]),
  detectedList: () => f(X.DETECTED_LIST),
  detected: (id: number) => f(X.DETECTED, [id]),
  detectedZones: (id: number) => f(X.DETECTED_ZONES, [id]),
  detectedHr: (id: number, offset: number) => f(X.DETECTED_HR, [id, offset & 0xff]),
  // sleep (GoMore)
  gomore: () => f(X.GOMORE),
  gomoreKey: () => f(X.GOMORE_KEY),
  pairingState: () => f(X.PAIRING),
  /** The minutes recorded after the minute of `at`, up to 24 in one reply. */
  minutes: (at: number) => f(X.MINUTES, u32(Math.floor(toDeviceSeconds(new Date(at)) / 60))),
  /** The oldest recording that ended after `after` (0: of all), from its byte `from` on. */
  recording: (after: number, from: number) => f(X.RECORDING, [...u32(after ? toDeviceSeconds(new Date(after)) : 0), ...u16(from)]),
  sleepState: () => f(X.SLEEP_STATE_G),
  sleepStateOld: () => f(X.SLEEP_STATE),
  sleepEnd: () => f(X.SLEEP_END),
  chronotype: () => f(X.CHRONOTYPE),
  // the band itself
  find: (on: boolean) => f(X.FIND, [on ? 1 : 0]),
  vibration: () => f(X.VIBRATION, [1]),
  setVibration: (level: number) => f(X.VIBRATION, [0, clamp(level, 0, 3)]),
  alarms: () => f(X.ALARM, [3]),
  setAlarm: (a: Alarm) => f(X.ALARM, [0, ...alarmRecord(a)]),
  deleteAlarm: (id: number) => f(X.ALARM, [1, id]),
  sos: () => f(X.SOS),
  setSos: (on: boolean) => f(X.SOS_SET, [on ? 1 : 0]),
  shutter: () => f(X.SHUTTER),
  setShutter: (on: boolean) => f(X.SHUTTER_SET, [on ? 1 : 0]),
  rfPower: () => f(X.RF),
  setRfPower: (high: boolean) => f(X.RF_SET, [high ? 4 : 0]),
  autoLock: () => f(X.AUTOLOCK),
  setAutoLock: (seconds: number) => f(X.AUTOLOCK_SET, [clamp(seconds, 0, 255)]),
  brightness: () => f(X.BRIGHTNESS),
  setBrightness: (value: number) => f(X.BRIGHTNESS_SET, [clamp(value, 0, 255)]),
  displaySupport: () => f(X.DISPLAY_SUPPORT),
  display: () => f(X.DISPLAY),
  setDisplay: (features: readonly number[]) => f(X.DISPLAY_SET, [features.length, ...features]),
  messageTypes: () => f(X.MESSAGE_TYPES),
  /** One type byte, no text: 0 call, 1 SMS, … 128 other. */
  message: (type: number) => f(X.MESSAGE, [type & 0xff]),
  goalDone: (goal: number) => f(X.GOAL_REACHED, [goal & 0xff, 1]),
  setTempTiming: (on: boolean) => f(X.TEMP_TIMING_SET, [on ? 1 : 0]),
  restart: () => f(X.RESTART),
  shutdown: () => f(X.SHUTDOWN),
  /** Factory reset of the band. */
  reset: () => f(X.RESET),
};

function alarmRecord(a: Alarm): number[] {
  let date = 0;
  let repeat = 0x80;
  if (a.mode === 0 && a.date) date = (((a.date.year - 2015) & 0xf) << 12) | ((a.date.month & 0xf) << 8) | (a.date.day & 0xff);
  if (a.mode === 1) repeat = 0x80 + 0x7f;
  if (a.mode === 2) repeat = 0x80 + (a.days & 0x7f);
  return [a.id & 0xff, a.on ? 1 : 0, a.mode, clamp(a.hour, 0, 23), clamp(a.minute, 0, 59), (date >> 8) & 0xff, date & 0xff, repeat & 0xff];
}

// ── Replies ──

const le3 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const le16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const le32 = (b: Uint8Array, i: number) => le3(b, i) + b[i + 3] * 2 ** 24;
const f32 = (b: Uint8Array, i: number) => new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true);
const is = (group: number, c: number, gc: readonly number[]) => group === gc[0] && c === gc[1];
const midnight = (now: Date, daysAgo: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).getTime();
/** A 4-byte count where the band writes FF FF FF FF for "none". */
const count4 = (b: Uint8Array, i: number) => (i + 3 < b.length && le32(b, i) !== 0xffffffff ? le32(b, i) : 0);

function alarmsOf(p: Uint8Array): Alarm[] {
  const out: Alarm[] = [];
  for (let i = 2; i + 7 < p.length; i += 8) {
    const date = (p[i + 5] << 8) | p[i + 6];
    const repeat = p[i + 7] > 128 ? p[i + 7] - 128 : p[i + 7] === 128 ? 0 : p[i + 7];
    const mode = (p[i + 2] === 1 ? 1 : p[i + 2] === 2 ? 2 : 0) as 0 | 1 | 2;
    out.push({
      id: p[i], on: p[i + 1] > 0, mode, hour: p[i + 3], minute: p[i + 4], days: mode === 1 ? 0x7f : repeat,
      ...(mode === 0 && date ? { date: { year: 2015 + (date >> 12), month: (date >> 8) & 0xf, day: date & 0xff } } : {}),
    });
  }
  return out.filter((a) => a.hour < 24 && a.minute < 60);
}

function spotsOf(kind: 'hr' | 'hrv' | 'spo2' | 'stress', p: Uint8Array): ExtraEvent {
  const wide = kind === 'hrv';
  const size = wide ? 6 : 5;
  const items: { at: number; value: number }[] = [];
  for (let i = 1; i + size - 1 < p.length; i += size) {
    const value = wide ? le16(p, i) : p[i];
    const t = le32(p, i + (wide ? 2 : 1));
    if (value > 0 && value < (wide ? 1500 : 255) && t > 86_400) items.push({ at: fromDeviceSeconds(t), value });
  }
  return { type: 'spots', kind, items };
}

/** A day of 5-minute values in four parts of 72 two-byte slots, each value a tenth. */
function wideSeries(kind: 'temp' | 'strength', p: Uint8Array, now: Date, min: number, max: number): ExtraEvent[] {
  if (p.length < 2 || p[0] > MAX_DAY) return [];
  const [day, part] = [p[0], p[1]];
  const out: ExtraEvent[] = [];
  const start = midnight(now, day);
  for (let i = 2, slot = 0; i + 1 < p.length; i += 2, slot++) {
    const value = le16(p, i) / 10;
    if (value >= min && value <= max) out.push({ type: 'sample', kind, at: start + (part * 72 + slot) * SLOT_MS, value });
  }
  out.push({ type: 'seriesPart', kind, day, part, next: part >= 3 ? null : part + 1 });
  return out;
}

/** The frames protocol.ts does not read; null when this is not one of them. */
export function decodeExtra(fr: Uint8Array, now: Date = new Date()): ExtraEvent[] | null {
  if (fr.length < HEADER || !isFrameStart(fr)) return null;
  const [g, c] = [fr[4], fr[5]];
  const p = fr.subarray(HEADER);
  const one = (e: ExtraEvent): ExtraEvent[] => [e];

  if (g === 4) { const e = decodeOta(fr); return e ? [e] : []; }
  if (is(g, c, X.PAIRING) && p.length >= 3) return one({ type: 'pairing', needed: p[0] > 0, encrypted: p[1] > 0, waiting: p[2] > 0, ...(p.length > 3 ? { bonded: p[3] > 0 } : {}) });
  if (is(g, c, X.MINUTES) && p.length) {
    const n = Math.min(p[0], Math.floor((p.length - 1) / 11));
    return one({ type: 'minutes', items: Array.from({ length: n }, (_, i) => {
      const r = 1 + 11 * i;
      return { at: fromDeviceSeconds(le32(p, r) * 60), steps: p[r + 4], angle: p[r + 6], worn: (p[r + 8] & 1) > 0, charging: (p[r + 8] & 2) > 0 };
    }) });
  }
  if (is(g, c, X.RECORDING) && p.length >= 8) return one({ type: 'recording', at: le32(p, 0) && fromDeviceSeconds(le32(p, 0)), total: le16(p, 4), from: le16(p, 6), bytes: [...p.subarray(8)] });
  if (g === 1) {
    if (c === 12 && p.length) return one({ type: 'trainingState', state: p[0], trainingType: null });
    if (c === 32 && p.length >= 2) { const v = le16(p, 0) / 10; return v >= 28 && v <= 50 ? one({ type: 'spot2', kind: 'temp', value: v }) : []; }
    if (c === 25 && p.length >= 2) return p[0] === 255 || p[1] === 255 || p[0] === 0 ? [] : one({ type: 'spot2', kind: 'bp', value: p[0], value2: p[1] });
    return null;
  }
  if (g === 2) {
    if (c === 6 && p.length) return one({ type: 'timing', kind: 'hr', n: p[0] });
    if (c === 7 && p.length) return one({ type: 'timing', kind: 'hrv', n: p[0] });
    if (c === 8 && p.length) return one({ type: 'timing', kind: 'spo2', n: p[0] });
    if (c === 45 && p.length) return one({ type: 'timing', kind: 'stress', n: p[0] });
    if (c === 37 && p.length) return one({ type: 'spo2Type', mode: p[0] === 1 ? 1 : p[0] === 2 ? 2 : 0 });
    if (is(g, c, X.TEMP_STATE) && p.length) return one({ type: 'tempState', state: p[0], mode: p.length > 1 ? p[1] : 1 });
    if (is(g, c, X.TEMP_HISTORY)) return wideSeries('temp', p, now, 28, 50);
    if (is(g, c, X.GOALS) && p.length >= 12) return one({ type: 'goals', goals: { steps: le32(p, 0), kcal: le16(p, 4), minutes: le16(p, 6), distanceM: le32(p, 8) } });
    if (is(g, c, X.REMINDER) && p.length >= 5) return one({ type: 'reminder', reminder: { on: p[0] > 0, startHour: p[1], endHour: p[2], period: p[3], steps: p[4] } });
    if (is(g, c, X.HR_ALERT) && p.length >= 2) return one({ type: 'hrAlert', on: p[0] > 0, bpm: p[1] });
    if (is(g, c, X.SPOTS_HR)) return one(spotsOf('hr', p));
    if (is(g, c, X.SPOTS_HRV)) return one(spotsOf('hrv', p));
    if (is(g, c, X.SPOTS_SPO2)) return one(spotsOf('spo2', p));
    if (is(g, c, X.SPOTS_STRESS)) return one(spotsOf('stress', p));
    if (is(g, c, X.DAY_TOTALS) && p.length >= 13 && p[0] <= MAX_DAY) {
      // the Vital, 10. 12. 2026: 3 476 steps, 1 900 000 (190 kcal), 0, 232 892 (2 329 m); the vendor divides by 10 000 and 100 too
      return one({ type: 'dayTotals', day: p[0], steps: count4(p, 1), kcal: Math.round(count4(p, 5) / 10_000), seconds: count4(p, 9), distance: Math.round(count4(p, 13) / 100) });
    }
    if (is(g, c, X.KCAL) && p.length >= 5 && p[0] <= MAX_DAY) {
      const out: ExtraEvent[] = [];
      for (let i = 1, slot = 0; i + 3 < p.length; i += 4, slot++) {
        const v = le32(p, i) / 10_000;
        if (v > 0 && v < 5_000) out.push({ type: 'sample', kind: 'kcal', at: midnight(now, p[0]) + slot * HALF_HOUR_MS, value: Math.round(v * 10) / 10 });
      }
      return [...out, { type: 'seriesDay', kind: 'kcal', day: p[0] }];
    }
    if (is(g, c, X.ACTIVE) && p.length >= 2 && p[0] <= MAX_DAY) {
      const out: ExtraEvent[] = [];
      for (let i = 1; i < p.length; i++) if (p[i] > 0 && p[i] < 255) out.push({ type: 'sample', kind: 'active', at: midnight(now, p[0]) + (i - 1) * HALF_HOUR_MS, value: p[i] });
      return [...out, { type: 'seriesDay', kind: 'active', day: p[0] }];
    }
    if (is(g, c, X.MEASURING) && p.length) return one({ type: 'measuring', busy: p[0] > 0 });
    if (is(g, c, X.TRAINING_STATE) && p.length >= 2) return one({ type: 'trainingState', state: p[1], trainingType: p[0] });
    if (is(g, c, X.TRAINING_TYPES)) return one({ type: 'trainingTypes', types: Array.from(p.subarray(1)) });
    if (is(g, c, X.TRAINING_HISTORY) && p.length) {
      if (p[0] === 1) {
        const items: { id: number; start: number; type: number }[] = [];
        for (let i = 1, id = 0; i + 4 < p.length; i += 5, id++) {
          const t = le32(p, i);
          if (t > 86_400 && t !== 0xffffffff) items.push({ id, start: fromDeviceSeconds(t), type: p[i + 4] });
        }
        return one({ type: 'trainingList', items });
      }
      if (p[0] === 3 && p.length >= 30) {
        return one({
          type: 'training',
          training: {
            id: p[1], start: fromDeviceSeconds(le32(p, 2)), end: fromDeviceSeconds(le32(p, 6)), seconds: le16(p, 10), type: p[13],
            steps: le32(p, 14), distanceM: le32(p, 18), kcal: le16(p, 22), goalType: le16(p, 24), goalValue: le32(p, 26),
          },
        });
      }
      if (p[0] === 5 && p.length >= 4) {
        const next = (p[2] << 8) | p[3];
        return one({ type: 'trainingHr', id: p[1], next: next === 0xffff ? null : next, bpm: Array.from(p.subarray(4)) });
      }
      return [];
    }
    if (is(g, c, X.SLEEP_STATE) && p.length) return one({ type: 'sleepState', asleep: (p.length > 1 ? p[1] : p[0]) > 0 });
    if (is(g, c, X.RESTING_SUPPORT) && p.length) return one({ type: 'restingHrSupport', supported: p[0] !== 0 });
    if (is(g, c, X.RESTING) && p.length >= 2) return p[1] >= 30 && p[1] <= 150 ? one({ type: 'restingHr', day: p[0], bpm: p[1] }) : [];
    if (is(g, c, X.SOS) && p.length) return one({ type: 'sos', on: p[0] === 1 });
    if (is(g, c, X.SHUTTER) && p.length) return one({ type: 'shutterState', on: p[0] > 0 });
    if (is(g, c, X.RF) && p.length) return one({ type: 'rfPower', power: p[0] });
    if (is(g, c, X.AUTOLOCK) && p.length) return one({ type: 'autoLock', seconds: p[0] });
    if (is(g, c, X.BRIGHTNESS) && p.length) return one({ type: 'brightness', value: p[0] });
    if (is(g, c, X.DISPLAY_SUPPORT)) return one({ type: 'displaySupport', features: Array.from(p.subarray(1)) });
    if (is(g, c, X.DISPLAY)) return one({ type: 'display', features: Array.from(p.subarray(1)) });
    if (is(g, c, X.MESSAGE_TYPES)) return one({ type: 'messageTypes', types: Array.from(p) });
    return null;
  }
  if (g === 3) {
    if (is(g, c, X.BATTERY) && p.length) return one({ type: 'battery', percent: p[0], mv: p.length >= 3 ? le16(p, 1) : null });
    if (is(g, c, X.GOAL_REACHED)) return one({ type: 'goalReached', goal: p.length ? p[0] : 0 });
    if (is(g, c, X.SEDENTARY)) return one({ type: 'sedentary' });
    if (is(g, c, X.SHUTTER_PRESSED)) return one({ type: 'shutter' });
    if (is(g, c, X.HASH)) return one({ type: 'hash', hash: String.fromCharCode(...Array.from(p).filter((b) => b >= 0x20 && b < 0x7f)) });
    return null;
  }
  if (g === 7) {
    if (is(g, c, X.GOMORE) && p.length) return one({ type: 'gomore', supported: p[0] > 0, kind: p.length > 1 ? p[1] : 0 });
    if (is(g, c, X.GOMORE_KEY) && p.length) return one({ type: 'gomoreKey', saved: p[0] > 0 });
    if (is(g, c, X.CHRONOTYPE) && p.length >= 4) return one({ type: 'chronotype', state: p[0], chronotype: p[1], confident: p[2] > 0, bedtime: p[3] });
    if (is(g, c, X.SLEEP_STATE_G) && p.length) return one({ type: 'sleepState', asleep: (p.length > 1 ? p[1] : p[0]) > 0 });
    if (is(g, c, X.SLEEP_END) && p.length) return one({ type: 'sleepEnd', ok: p[0] !== 0 });
    if (is(g, c, X.STRENGTH)) return wideSeries('strength', p, now, 0.1, 100);
    if (is(g, c, X.BREATHS) && p.length && p[0] === 1 && p.length >= 10 && p[1] <= MAX_DAY) {
      const rate = f32(p, 2), confidence = f32(p, 6);
      return rate >= 6 && rate <= 36 && confidence > 0 ? one({ type: 'breaths', day: p[1], rate, confidence }) : [];
    }
    if (is(g, c, X.DETECTED_LIST)) {
      const ids: number[] = [];
      for (let i = 0; i + 3 < p.length; i += 4) if (le32(p, i) > 86_400 && le32(p, i) !== 0xffffffff) ids.push(i / 4);
      return one({ type: 'detectedList', ids });
    }
    if (is(g, c, X.DETECTED) && p.length >= 21) {
      const hr = p.length >= 25 ? le32(p, 21) : 0;
      return one({
        type: 'detected',
        activity: { id: p[0], type: le32(p, 1), start: fromDeviceSeconds(le32(p, 5)), end: fromDeviceSeconds(le32(p, 9)), steps: le32(p, 13), kcal: le32(p, 17), hr: hr > 0 && hr < 255 ? hr : null },
      });
    }
    if (is(g, c, X.DETECTED_ZONES) && p.length >= 11) return one({ type: 'detectedZones', id: p[0], minutes: [le16(p, 1), le16(p, 3), le16(p, 5), le16(p, 7), le16(p, 9)] });
    if (is(g, c, X.DETECTED_HR) && p.length >= 3) return one({ type: 'detectedHr', id: p[0], offset: p[1], bpm: Array.from(p.subarray(3, 3 + p[2])) });
    return null;
  }
  if (g === 9) {
    if (is(g, c, X.VIBRATION) && p.length >= 2) return one({ type: 'vibration', level: p[1] });
    if (is(g, c, X.ALARM)) return one({ type: 'alarms', alarms: alarmsOf(p) });
    if (is(g, c, X.FIND) && p.length && p[0] === 0) return one({ type: 'findStopped' });
    return null;
  }
  return null;
}

/** Every framed reply of the band as events. */
export function decodeAll(fr: Uint8Array, now: Date = new Date()): BandEvent[] {
  return decodeExtra(fr, now) ?? decodeFrame(fr, now);
}

/** The sleep-session details the band adds to 7/5 beyond what protocol.ts keeps: minutes asleep and efficiency (%). */
export function sleepDetailsMore(fr: Uint8Array): { minutes: number | null; efficiency: number | null } {
  const p = fr.subarray(HEADER);
  if (fr[4] !== 7 || fr[5] !== 5 || p.length < 22) return { minutes: null, efficiency: null };
  const ok = (v: number, max: number) => (Number.isFinite(v) && v > 0 && v <= max ? Math.round(v) : null);
  return { minutes: ok(f32(p, 10), 24 * 60), efficiency: ok(f32(p, 14), 100) };
}

/** The live heart rate of the standard service (2a37) as the vendor reads it. */
export function decodeRealtimeHr(b: Uint8Array): ExtraEvent[] {
  if (b.length < 2) return [];
  if (b.length >= 4 && le16(b, 2) !== 1024) return [];
  return b[1] >= 30 && b[1] <= 230 ? [{ type: 'realtimeHr', bpm: b[1] }] : [];
}
