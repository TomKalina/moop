// The Bluetooth protocol of MoYoung "CRP ring" wearables, which the WOWME Vital band of Alza
// speaks with its app Da Halo (docs/PROTOCOL.md). Framing, the commands the app sends and the decoders of the replies;
// no Bluetooth here, so protocol.test.mjs runs it under node. The native side (scan, connect, notify) comes with the store
// build that adds a BLE library.
//
// The layout follows PulseLoop for Android (github.com/foureight84/PulseLoopAndroid, CRPProtocol.kt and CRPDecoder.kt,
// CC BY 4.0, (c) the PulseLoop authors), itself read from the vendor app "Da Rings"; the test vectors are their hardware captures
// of a Colmi R11. Nothing of it is confirmed on the Vital yet.

/** The proprietary service and its characteristics: commands are written to `write`, every framed reply comes on `reply`. */
export const CRP_UUID = {
  service: '0000fdda-0000-1000-8000-00805f9b34fb',
  /** Current steps, distance and calories pushed by the band (not framed). */
  steps: '0000fdd1-0000-1000-8000-00805f9b34fb',
  write: '0000fdd2-0000-1000-8000-00805f9b34fb',
  /** Framed replies; subscribe before the first command, else the replies are lost. */
  reply: '0000fdd3-0000-1000-8000-00805f9b34fb',
  /** Firmware update and recordings; not used. */
  data: '0000fdd6-0000-1000-8000-00805f9b34fb',
  batteryService: '0000180f-0000-1000-8000-00805f9b34fb',
  battery: '00002a19-0000-1000-8000-00805f9b34fb',
} as const;

/** Groups and commands (group 1 sets and measures, 2 reads the stored history, 3 is the device). */
export const CRP = {
  SET: 1,
  HISTORY: 2,
  DEVICE: 3,
  SET_USER_INFO: 0,
  SET_TIME: 1,
  TIMING_HR: 6,
  TIMING_HRV: 7,
  TIMING_SPO2: 8,
  TIMING_STRESS: 39,
  MEASURE_HR: 9,
  MEASURE_HRV: 10,
  MEASURE_SPO2: 11,
  MEASURE_STRESS: 14,
  /**
   * Group 1, a PIN: `[0]` asks whether one is set, `[1, length, …pin]` sets it (the Gadgetbridge fork for the Pebble Qore Vox sends
   * an 8-digit PIN of its own before the clock; PulseLoop sends none). Only the question is sent: a new PIN may bind the band to
   * this app and lock Da Halo out.
   */
  AUTH: 41,
  SLEEP: 14,
  HISTORY_HR: 15,
  HISTORY_HRV: 16,
  HISTORY_SPO2: 17,
  HISTORY_STRESS: 47,
  SUPPORT_SPO2: 37,
  STATE_HR: 6,
  STATE_HRV: 7,
  STATE_SPO2: 8,
  STATE_STRESS: 45,
  FIRMWARE: 3,
  BATTERY: 6,
  WEAR_STATE: 7,
  /** Group 2: steps of a day in 30-minute slots, `[day, u16 × 48]`. */
  STEPS: 18,
  /**
   * Group 7, sleep sessions: bands that run the GoMore algorithm (the WOWME Vital, firmware MOY-I7W3) do not answer 2/14 and keep
   * sleep as sessions: 7/4 their start times, 7/5 [id] one session, 7/6 [id] its stages.
   */
  SLEEP_GROUP: 7,
  SLEEP_SESSIONS: 4,
  SLEEP_DETAILS: 5,
  SLEEP_STAGES: 6,
} as const;

const HEADER = 6;

/** `FD DA 10 <length> <group> <command> <payload>`; the length counts the header and has a 9th bit in bit 0 of byte 2. */
export function frame(group: number, cmd: number, payload: readonly number[] = []): Uint8Array {
  const total = payload.length + HEADER;
  return Uint8Array.from([0xfd, 0xda, 0x10 | ((total >> 8) & 1), total & 0xff, group, cmd, ...payload]);
}

export const isFrameStart = (b: Uint8Array) => b.length >= 2 && b[0] === 0xfd && b[1] === 0xda;

/** The declared total length of a frame from its header, 0 when the header is not complete. */
export const frameLength = (b: Uint8Array) => (b.length < 4 ? 0 : ((b[2] & 1) << 8) | b[3]);

/**
 * The band's clock. The vendor encodes the wall clock as if the zone were GMT+8 with a zone byte of 8, so the band keeps the local
 * time whatever the phone's zone; done the same, so the history is stamped as the vendor app would stamp it.
 */
export function setTime(now: Date): Uint8Array {
  const epoch = toDeviceSeconds(now);
  return frame(CRP.SET, CRP.SET_TIME, [epoch & 0xff, (epoch >>> 8) & 0xff, (epoch >>> 16) & 0xff, (epoch >>> 24) & 0xff, 8]);
}

/**
 * Height, weight, age, sex and stride for the band's step and calorie counts. Da Halo sends 0 for a man and 1 for a woman
 * (PulseLoop, read from Da Rings, has it the other way round); the Vital is Da Halo's band.
 */
export function setUserInfo(u: { heightCm: number; weightKg: number; age: number; male: boolean; strideCm?: number }): Uint8Array {
  const byte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return frame(CRP.SET, CRP.SET_USER_INFO, [byte(u.heightCm), byte(u.weightKg), byte(u.age), u.male ? 0 : 1, byte(u.strideCm ?? u.heightCm * 0.43)]);
}

/** All-day measuring every `minutes` (0 turns it off); a new band measures nothing until told. */
export const timing = (cmd: typeof CRP.TIMING_HR | typeof CRP.TIMING_HRV | typeof CRP.TIMING_SPO2 | typeof CRP.TIMING_STRESS, minutes: number) =>
  frame(CRP.SET, cmd, [Math.max(0, Math.min(255, minutes))]);

export type HistoryKind = 'hr' | 'hrv' | 'spo2' | 'stress';
const HISTORY_CMD: Record<HistoryKind, number> = { hr: CRP.HISTORY_HR, hrv: CRP.HISTORY_HRV, spo2: CRP.HISTORY_SPO2, stress: CRP.HISTORY_STRESS };

/** One part of a day's stored values (`day` 0 today, 1 yesterday…); the reply names the part, the next one is asked after it. */
export const queryHistory = (kind: HistoryKind, day = 0, part = 0) => frame(CRP.HISTORY, HISTORY_CMD[kind], [day, part]);
export const querySleep = (daysAgo = 0) => frame(CRP.HISTORY, CRP.SLEEP, [daysAgo]);
export const queryAuth = () => frame(CRP.SET, CRP.AUTH, [0]);
export const querySteps = (day = 0) => frame(CRP.HISTORY, CRP.STEPS, [day]);
export const querySleepSessions = () => frame(CRP.SLEEP_GROUP, CRP.SLEEP_SESSIONS);
export const querySleepDetails = (id: number) => frame(CRP.SLEEP_GROUP, CRP.SLEEP_DETAILS, [id]);
export const querySleepStages = (id: number) => frame(CRP.SLEEP_GROUP, CRP.SLEEP_STAGES, [id]);

/** An instant as the band's clock has it (see setTime). */
export function toDeviceSeconds(at: Date): number {
  return Math.floor(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes(), at.getSeconds()) / 1000) - 8 * 3600;
}
/** A time of the band (seconds of its wall clock written as GMT+8, see setTime) as an instant of the phone's local time. */
export function fromDeviceSeconds(seconds: number): number {
  const w = new Date((seconds + 8 * 3600) * 1000);
  return new Date(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate(), w.getUTCHours(), w.getUTCMinutes(), w.getUTCSeconds()).getTime();
}
export const queryFirmware = () => frame(CRP.DEVICE, CRP.FIRMWARE);
export const queryBattery = () => frame(CRP.DEVICE, CRP.BATTERY);
export const querySpo2Support = () => frame(CRP.HISTORY, CRP.SUPPORT_SPO2);
export const queryTimingState = (cmd: typeof CRP.STATE_HR | typeof CRP.STATE_HRV | typeof CRP.STATE_SPO2 | typeof CRP.STATE_STRESS) => frame(CRP.HISTORY, cmd);

/** Joins the parts of a framed reply that came in several notifications. One per connection. */
export class FrameAssembler {
  private buffer: number[] = [];
  private expected = 0;

  /** A notification; the whole frame when its last part came, else null. A part without a started frame is dropped. */
  append(chunk: Uint8Array): Uint8Array | null {
    if (chunk.length === 0) return null;
    if (isFrameStart(chunk)) {
      this.expected = frameLength(chunk);
      this.buffer = [];
    }
    if (this.expected <= 0) return null;
    this.buffer.push(...chunk);
    if (this.buffer.length < this.expected) return null;
    const out = Uint8Array.from(this.buffer.slice(0, this.expected));
    this.buffer = [];
    this.expected = 0;
    return out;
  }
}

export type SleepStage = 'awake' | 'light' | 'deep' | 'rem';

export type CrpEvent =
  | { type: 'activity'; steps: number; distanceM: number; kcal: number }
  | { type: 'spot'; kind: 'hr' | 'hrv' | 'spo2' | 'stress'; value: number }
  | { type: 'rejected'; group: number; cmd: number }
  | { type: 'sample'; kind: HistoryKind | 'steps'; at: number; value: number }
  /** 7/4: the stored sleep sessions (their ids; an empty slot is left out). */
  | { type: 'sleepSessions'; ids: number[] }
  /** 7/5: one session; a nap is `nap`. `score` is the band's sleep score, when it gives one. */
  | { type: 'sleepDetails'; id: number; nap: boolean; start: number; end: number; score: number | null }
  /** 7/6: the stage records of a session, without a date: SleepSync dates them from its 7/5. */
  | { type: 'sleepStages'; id: number; records: [number, number, number][] }
  /** The end of one part of a day's history: `next` is the part to ask for, null when the day is complete. */
  | { type: 'historyPart'; kind: HistoryKind; day: number; part: number; next: number | null }
  /** One sleep bout; `stages` has one entry per minute from `start`. */
  | { type: 'sleep'; start: number; stages: SleepStage[] }
  | { type: 'firmware'; version: string }
  | { type: 'spo2Support'; supported: boolean }
  | { type: 'worn'; worn: boolean }
  | { type: 'ack'; group: number; cmd: number };

const le3 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);

/** The steps push: little-endian 3-byte steps, distance (m) and kcal; only the steps may come. */
export function decodeSteps(b: Uint8Array): CrpEvent[] {
  if (b.length === 0 || b.length % 3 !== 0) return [];
  return [{ type: 'activity', steps: le3(b, 0), distanceM: b.length >= 6 ? le3(b, 3) : 0, kcal: b.length >= 9 ? le3(b, 6) : 0 }];
}

/**
 * The lowest HRV taken as a reading. The official firmware sends nothing below 25 and fills gaps with 25–29 (as its data show),
 * so from it only 30 ms and more count; MOOP firmware measures RMSSD itself, which is often below 30. The heart rate likewise: 40
 * and more from the official firmware, 30 and more from MOOP's, as a sleeper's falls under 40 (store.ts sets both by the firmware).
 */
let hrvFloor = 30;
let hrFloor = 40;
export const setHonestHrv = (honest: boolean) => { hrvFloor = honest ? 10 : 30; hrFloor = honest ? 30 : 40; };
const floorOf = (r: { kind: string; min: number }) => (r.kind === 'hrv' ? hrvFloor : r.kind === 'hr' ? hrFloor : r.min);

const SPOT: Record<number, { kind: 'hr' | 'hrv' | 'spo2' | 'stress'; min: number; max: number }> = {
  [CRP.MEASURE_HR]: { kind: 'hr', min: 40, max: 200 },
  [CRP.MEASURE_HRV]: { kind: 'hrv', min: 30, max: 254 },
  [CRP.MEASURE_SPO2]: { kind: 'spo2', min: 70, max: 100 },
  [CRP.MEASURE_STRESS]: { kind: 'stress', min: 1, max: 100 },
};

/** 5-minute slots; one byte each (144 a part, 2 parts a day) or, for HRV, two little-endian bytes (72 a part, 4 parts). */
const HISTORY: Record<number, { kind: HistoryKind; wide: boolean; min: number; max: number }> = {
  [CRP.HISTORY_HR]: { kind: 'hr', wide: false, min: 40, max: 200 },
  [CRP.HISTORY_SPO2]: { kind: 'spo2', wide: false, min: 1, max: 100 },
  [CRP.HISTORY_HRV]: { kind: 'hrv', wide: true, min: 30, max: 300 },
  [CRP.HISTORY_STRESS]: { kind: 'stress', wide: false, min: 1, max: 100 },
};
const SLOT_MS = 5 * 60_000;
const MAX_DAY = 14;

const localMidnight = (now: Date, daysAgo: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).getTime();

function decodeHistory(cmd: number, p: Uint8Array, now: Date): CrpEvent[] | null {
  const h = HISTORY[cmd];
  if (!h) return null;
  if (p.length < 2) return [];
  const [day, part] = [p[0], p[1]];
  if (day > MAX_DAY) return [{ type: 'ack', group: CRP.HISTORY, cmd }];
  const perPart = h.wide ? 72 : 144;
  const step = h.wide ? 2 : 1;
  const midnight = localMidnight(now, day);
  const out: CrpEvent[] = [];
  for (let i = 2, slot = 0; i + step - 1 < p.length; i += step, slot++) {
    const value = h.wide ? p[i] | (p[i + 1] << 8) : p[i];
    // 0 is "no reading"; out of the vendor's range is a slot the band never filled
    if (value >= floorOf(h) && value <= h.max) out.push({ type: 'sample', kind: h.kind, at: midnight + (part * perPart + slot) * SLOT_MS, value });
  }
  const last = h.wide ? 3 : 1;
  out.push({ type: 'historyPart', kind: h.kind, day, part, next: part >= last ? null : part + 1 });
  return out;
}

const STAGE: SleepStage[] = ['awake', 'light', 'deep', 'rem'];
/** The band's sleep day turns to the coming night at 20:00. */
const SLEEP_ROLLOVER_HOUR = 20;
/** An awake run this long splits a night from a nap. */
const BOUT_GAP_MIN = 60;
/** The most stage records the band keeps of one night; a longer night's list is cut there. */
const MAX_STAGE_RECORDS = 64;

/** True within 5 minutes of 20:00, when a sleep reply could be filed a day off: the sync then leaves sleep for the next time. */
export const nearSleepRollover = (now: Date) => Math.abs(now.getHours() * 60 + now.getMinutes() - SLEEP_ROLLOVER_HOUR * 60) < 5;

/**
 * Sleep: `[day]` then `[state, hour, minute]` records, each the moment a state begins (0 awake, 1 light, 2 deep, 3 REM), the state
 * running to the next record. The night is anchored on the band's wake day (after 20:00 the coming night is day 0) and starts the
 * evening before when it crosses midnight or begins after 20:00. A final state is not extended to now (a sync in the middle of the
 * night shows the night up to the last change).
 */
function decodeSleep(p: Uint8Array, now: Date): CrpEvent[] {
  if (p.length < 4 || p.length % 3 !== 1) return [];
  const day = p[0];
  if (day > MAX_DAY) return [];
  const { marks, first, last: lastOfDay } = marksOf(records3(p.subarray(1)));
  if (marks.length < 2) return [];
  const eveningBefore = first > lastOfDay || first >= SLEEP_ROLLOVER_HOUR * 60;
  const ringToday = now.getHours() >= SLEEP_ROLLOVER_HOUR ? 1 : 0;
  const wakeDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ringToday - day);
  const anchor = wakeDay.getTime() + (eveningBefore ? first - 1440 : first) * 60_000;

  return boutsOf(marks, anchor);
}

type Mark = { elapsed: number; state: number };

/** `[state, hour, minute]` records as minutes from the first one (a lower hour is the next day); records out of range are skipped. */
function marksOf(records: readonly (readonly [number, number, number])[]): { marks: Mark[]; first: number; last: number } {
  const marks: Mark[] = [];
  let [first, last, elapsed] = [-1, 0, 0];
  let prev = { h: 0, m: 0 };
  for (const [state, h, m] of records) {
    if (h > 23 || m > 59) continue;
    if (marks.length === 0) {
      first = last = h * 60 + m;
      marks.push({ elapsed: 0, state });
    } else {
      const minutes = ((prev.h > h ? h + 24 : h) - prev.h) * 60 + m - prev.m;
      if (minutes < 0 || minutes > 24 * 60) continue;
      elapsed += minutes;
      last = h * 60 + m;
      marks.push({ elapsed, state });
    }
    prev = { h, m };
  }
  return { marks, first, last };
}

/** The sleep bouts of `marks` from `anchor` (the instant of the first record): an awake run of an hour or more splits them. */
function boutsOf(marks: readonly Mark[], anchor: number): CrpEvent[] {
  const out: CrpEvent[] = [];
  let stages: SleepStage[] = [];
  let boutStart = 0;
  const emit = () => {
    if (stages.some((s) => s !== 'awake')) out.push({ type: 'sleep', start: anchor + boutStart * 60_000, stages });
  };
  for (let i = 0; i < marks.length - 1; i++) {
    const minutes = marks[i + 1].elapsed - marks[i].elapsed;
    if (minutes <= 0) continue;
    const stage = STAGE[marks[i].state] ?? 'awake';
    if (stage === 'awake' && minutes >= BOUT_GAP_MIN) {
      emit();
      stages = [];
      continue;
    }
    if (stages.length === 0) boutStart = marks[i].elapsed;
    for (let k = 0; k < minutes; k++) stages.push(stage);
  }
  emit();
  return out;
}

/**
 * The stages of one sleep session (7/6) dated from its start (7/5): the first record is put on the date of the start, moved a
 * day back or ahead when it lies more than 12 hours from it.
 */
export function sessionSleep(records: readonly (readonly [number, number, number])[], startMs: number, endMs?: number): CrpEvent[] {
  const { marks, first } = marksOf(records);
  if (marks.length === 0) return [];
  const start = new Date(startMs);
  let anchor = new Date(start.getFullYear(), start.getMonth(), start.getDate(), Math.floor(first / 60), first % 60).getTime();
  if (anchor > startMs + 12 * 3_600_000) anchor -= 86_400_000;
  if (anchor < startMs - 12 * 3_600_000) anchor += 86_400_000;
  // the band writes no record when the night ends: the last stage runs until the session's end (7/5). A list cut at the band's
  // limit has lost the changes after its last record, so the rest of the night counts as light sleep and keeps its length.
  const last = marks[marks.length - 1];
  const end = endMs === undefined ? null : Math.round((endMs - anchor) / 60_000);
  if (end !== null && end > last.elapsed && end - last.elapsed <= 16 * 60) {
    if (records.length >= MAX_STAGE_RECORDS) marks[marks.length - 1] = { ...last, state: 1 };
    marks.push({ elapsed: end, state: 0 });
  }
  if (marks.length < 2) return [];
  return boutsOf(marks, anchor);
}

/**
 * A firmware string ("MOY-R1K3-2.1.6"): printable ASCII after the NUL and space padding is trimmed, else null (binary is no version).
 * By hand, not TextDecoder, which the phone's JavaScript engine may lack.
 */
function decodeFirmware(p: Uint8Array): string | null {
  let [from, to] = [0, p.length];
  while (from < to && (p[from] === 0 || p[from] === 0x20)) from++;
  while (to > from && (p[to - 1] === 0 || p[to - 1] === 0x20)) to--;
  if (from === to) return null;
  const bytes = Array.from(p.subarray(from, to));
  return bytes.every((b) => b > 0x20 - 1 && b < 0x7f) ? String.fromCharCode(...bytes) : null;
}

const records3 = (b: Uint8Array): [number, number, number][] => {
  const out: [number, number, number][] = [];
  for (let i = 0; i + 2 < b.length; i += 3) out.push([b[i], b[i + 1], b[i + 2]]);
  return out;
};
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + b[i + 3] * 2 ** 24;

/** Group 7: the session list, one session, the stages of a session. */
function decodeSleepGroup(cmd: number, p: Uint8Array): CrpEvent[] | null {
  if (cmd === CRP.SLEEP_SESSIONS) {
    if (p.length % 4 !== 0) return null;
    const ids: number[] = [];
    // a start of a day or less (since the band's epoch) marks an empty slot, as in the vendor app
    for (let i = 0; i < p.length; i += 4) if (u32(p, i) > 86_400) ids.push(i / 4);
    return [{ type: 'sleepSessions', ids }];
  }
  if (cmd === CRP.SLEEP_DETAILS) {
    if (p.length < 10) return null;
    const score = p.length >= 22 ? new DataView(p.buffer, p.byteOffset + 18, 4).getFloat32(0, true) : NaN;
    return [{ type: 'sleepDetails', id: p[0], nap: p[1] === 2, start: fromDeviceSeconds(u32(p, 2)), end: fromDeviceSeconds(u32(p, 6)), score: Number.isFinite(score) && score > 0 && score <= 100 ? Math.round(score) : null }];
  }
  if (cmd === CRP.SLEEP_STAGES) return p.length >= 1 ? [{ type: 'sleepStages', id: p[0], records: records3(p.subarray(1)) }] : null;
  return null;
}

/** 2/18: `[day, u16 × 48]`, the steps of each 30 minutes from the day's midnight; empty slots are left out. */
function decodeSteps30(p: Uint8Array, now: Date): CrpEvent[] {
  if (p.length < 3 || p.length % 2 !== 1 || p[0] > MAX_DAY) return [];
  const midnight = localMidnight(now, p[0]);
  const out: CrpEvent[] = [];
  for (let i = 1, slot = 0; i + 1 < p.length; i += 2, slot++) {
    const v = p[i] | (p[i + 1] << 8);
    if (v > 0 && v < 0xffff) out.push({ type: 'sample', kind: 'steps', at: midnight + slot * 30 * 60_000, value: v });
  }
  return out;
}

/** A framed reply from `reply`, already joined by FrameAssembler. */
export function decodeFrame(f: Uint8Array, now: Date = new Date()): CrpEvent[] {
  if (f.length < HEADER || !isFrameStart(f)) return [];
  const [group, cmd] = [f[4], f[5]];
  const p = f.subarray(HEADER);
  const ack: CrpEvent = { type: 'ack', group, cmd };
  if (group === CRP.SET) {
    const s = SPOT[cmd];
    if (!s) return [ack];
    const value = p.length ? p[0] : -1;
    return value >= floorOf(s) && value <= s.max ? [{ type: 'spot', kind: s.kind, value }] : [{ type: 'rejected', group, cmd }];
  }
  if (group === CRP.SLEEP_GROUP) return decodeSleepGroup(cmd, p) ?? [ack];
  if (group === CRP.HISTORY) {
    if (cmd === CRP.SLEEP) return decodeSleep(p, now);
    if (cmd === CRP.STEPS) return decodeSteps30(p, now);
    // only 1 (during sleep) and 2 (all day) mean the sensor is there; 0xFF is the band's "no reading"
    if (cmd === CRP.SUPPORT_SPO2) return p.length ? [{ type: 'spo2Support', supported: p[0] === 1 || p[0] === 2 }] : [ack];
    return decodeHistory(cmd, p, now) ?? [ack];
  }
  if (group === CRP.DEVICE) {
    if (cmd === CRP.WEAR_STATE && p.length) return [{ type: 'worn', worn: p[0] !== 0 }];
    if (cmd === CRP.FIRMWARE) {
      const version = decodeFirmware(p);
      if (version) return [{ type: 'firmware', version }];
    }
  }
  return [ack];
}

/** Bytes as lowercase hex, for the diagnostic log. */
export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));

/** One question of a sync and how its reply is recognised: group and command, and for some the first payload bytes. */
export type SyncStep = { frame: Uint8Array; group: number; cmd: number; match?: number[] };

const step = (frame: Uint8Array, match?: number[]): SyncStep => ({ frame, group: frame[4], cmd: frame[5], match });

/** Whether framed reply `f` answers `s`. */
export const answers = (s: SyncStep, f: Uint8Array) =>
  f.length >= HEADER && f[4] === s.group && f[5] === s.cmd && (s.match ?? []).every((b, i) => f[HEADER + i] === b);

/**
 * One sync with the band, read-only beside Da Halo: one question at a time, the next only after the reply or a timeout (a band
 * that gets many at once answers some of them and drops the rest). The order: firmware, battery, the SpO2
 * sensor, today's and the last `days` days' all-day values (heart rate, HRV, SpO2, stress, steps per 30 minutes), then sleep:
 * the sessions of group 7 and, when the band does not know them, the nightly records of 2/14. Each reply may add questions: the
 * next part of a day, one session, its stages. With `configure` it also sets the clock and turns all-day measuring on; without it
 * the band is not changed at all.
 */
export class CrpSync {
  private queue: SyncStep[] = [];
  private tries = 0;
  private details = new Map<number, number>();
  private readonly days: number;
  private readonly opts: { now: Date; days: number; configure?: boolean; intervalMin?: number; user?: Parameters<typeof setUserInfo>[0] };

  constructor(opts: { now: Date; days: number; configure?: boolean; intervalMin?: number; user?: Parameters<typeof setUserInfo>[0] }) {
    this.opts = opts;
    this.days = Math.max(0, Math.min(MAX_DAY, opts.days));
    const history: SyncStep[] = [];
    for (let day = this.days; day >= 0; day--) {
      for (const kind of ['hr', 'hrv', 'spo2', 'stress'] as const) history.push(step(queryHistory(kind, day, 0), [day, 0]));
      history.push(step(querySteps(day), [day]));
    }
    // no PIN question: the Vital does not answer it (log of 8. 12. 2026) and needs none
    this.queue = [
      ...(opts.configure ? [step(setTime(opts.now)), ...(opts.user ? [step(setUserInfo(opts.user))] : [])] : []),
      step(queryFirmware()),
      step(queryBattery()),
      step(querySpo2Support()),
      ...(opts.configure
        ? [CRP.TIMING_HR, CRP.TIMING_HRV, CRP.TIMING_SPO2, CRP.TIMING_STRESS].map((cmd) => step(timing(cmd, opts.intervalMin ?? 5)))
        : []),
      ...history,
      step(querySleepSessions()),
    ];
  }

  /** The question to send now; null when the sync is done. */
  current(): SyncStep | null {
    return this.queue[0] ?? null;
  }

  /**
   * A framed reply and its decoded events. When it answers the current question the sync moves on (and may add follow-ups) and
   * gives back the events that only the sync can make: the dated sleep of a session. Other replies change nothing.
   */
  onReply(f: Uint8Array, events: readonly CrpEvent[]): { advanced: boolean; extra: CrpEvent[] } {
    const now = this.current();
    if (!now || !answers(now, f)) return { advanced: false, extra: [] };
    this.queue.shift();
    this.tries = 0;
    const extra: CrpEvent[] = [];
    const next: SyncStep[] = [];
    for (const e of events) {
      if (e.type === 'historyPart' && e.next !== null) next.push(step(queryHistory(e.kind, e.day, e.next), [e.day, e.next]));
      if (e.type === 'sleepSessions') {
        if (e.ids.length === 0) next.push(...this.nightly());
        for (const id of e.ids) next.push(step(querySleepDetails(id), [id]));
      }
      if (e.type === 'sleepDetails' && !e.nap && e.start > this.opts.now.getTime() - (this.days + 1) * 86_400_000) {
        this.details.set(e.id, e.start);
        next.push(step(querySleepStages(e.id), [e.id]));
      }
      if (e.type === 'sleepStages') {
        const start = this.details.get(e.id);
        if (start !== undefined) extra.push(...sessionSleep(e.records, start));
      }
    }
    this.queue.unshift(...next);
    return { advanced: true, extra };
  }

  /** No reply in time: the question is asked once more, then skipped. A band without sleep sessions gets the nightly questions. */
  onTimeout(): void {
    const now = this.current();
    if (!now) return;
    if (this.tries < 1) {
      this.tries++;
      return;
    }
    this.queue.shift();
    this.tries = 0;
    if (now.group === CRP.SLEEP_GROUP && now.cmd === CRP.SLEEP_SESSIONS) this.queue.unshift(...this.nightly());
  }

  /** 2/14 for each night, unless it is around 20:00, when the band's sleep day turns (nearSleepRollover). */
  private nightly(): SyncStep[] {
    if (nearSleepRollover(this.opts.now)) return [];
    return Array.from({ length: this.days + 1 }, (_, d) => step(querySleep(d), [d]));
  }
}
