// What the app keeps of the band (in the browser only, data/store.ts): one entry per calendar day, the sleep sessions, the single
// measurements, the workouts, and what is known of the band and its settings. Pure, so the tests run it under node.
import type { Alarm, BandEvent, DetectedActivity, Goals, Reminder, TimingKind, Training } from '../crp/extra.ts';
import type { SleepStage } from '../crp/protocol.ts';
import { isMoopFirmware } from './firmware.ts';
import { CUSTOM_FROM, type CustomSport } from './sportNames.ts';
import type { QuestionState } from './questions.ts';
import type { TodayLayout } from './today.ts';

export type DayTotals = { steps: number; kcal: number; seconds: number; distance: number };

/** 288 five-minute slots of each value (0 no reading) and 48 half-hours of steps, energy and active minutes. */
export type Day = {
  date: string;
  hr: number[];
  hrv: number[];
  spo2: number[];
  stress: number[];
  temp: number[];
  strength: number[];
  steps: number[];
  kcal: number[];
  active: number[];
  totals?: DayTotals;
  restingHr?: number;
  /** Breaths a minute at rest in the night that ended on this day, when the band gives it (7/16). */
  breaths?: number;
  /** When the day was read from the band last; a past day read after its end is complete. */
  syncedAt?: number;
};

/** One stage a minute from `start`: a awake, l light, d deep, r REM. */
export type Sleep = { start: number; end: number; stages: string; nap: boolean; bandScore?: number | null; bandEfficiency?: number | null };

export type Spot = { kind: 'hr' | 'hrv' | 'spo2' | 'stress' | 'temp' | 'bp'; at: number; value: number; value2?: number };

/**
 * `detected`: the band found it by itself; `fromHeartRate`: the owner named a stretch of raised heart rate or long movement;
 * `manual`: the owner added it by hand (both data/efforts.ts, from the all-day readings).
 */
export type Workout = Omit<Training, 'id'> & { hr: number[]; detected?: boolean; fromHeartRate?: boolean; manual?: boolean; zones?: number[]; avgHr?: number | null };

export type Profile = { heightCm: number; weightKg: number; birthYear: number; male: boolean; strideCm: number };

/** `asked`: filled in from the question of the day, i.e. only because the morning after looked bad; left out of the habit analysis. */
export type DailyTag = { mood: number; tags: string[]; note: string; asked?: boolean };

/** `percent` as the band gives it: over 100 while it charges. */
export type BatteryReading = { at: number; percent: number; mv: number | null };

/** A start of the band `at`: why the run before it ended, and where; `notes` the firmware's own (4/0x15), as they came. */
export type Restart = { at: number; firmware?: string; reason: number; pc: number; notes?: string[] };

export type BandInfo = {
  id?: string;
  name?: string;
  firmware?: string;
  battery?: number;
  batteryMv?: number | null;
  batteryAt?: number;
  /** The readings of the last week, for the export: how fast the battery runs down. */
  batteryLog?: BatteryReading[];
  /** How the MOOP firmware saves the battery (crp/ota.ts), as of `at`. */
  power?: { at: number; deep: boolean; fails: number | null; upS: number | null; deepS: number | null; wakes: number | null };
  /** The last starts of the MOOP firmware, for the export: a restart nobody asked for says where to look. */
  restarts?: Restart[];
  worn?: boolean;
  lastSync?: number;
  /** Set once the wrongly remembered silences of the day histories were cleared (crp/sync.ts, 0.5.26). */
  seriesFix?: boolean;
  /** When a full read (every day not yet complete, workouts, settings) ended last; light reads in between take today only. */
  fullSyncAt?: number;
  /** The MOOP firmware whose nights are stored: another version may work the stages out in another way, so all nights are read again. */
  sleepFirmware?: string;
  /** When this app set the band's clock last, and the zone offset (minutes) it used. */
  clockSetAt?: number;
  clockZone?: number;
  /** What the band says of itself and its settings; a missing key means "not asked or no answer". */
  timing: Partial<Record<TimingKind, number>>;
  /** The intervals the owner chose (setTiming): sent again when the band reports others, as after a firmware update that erased
   * its settings. */
  timingWanted?: Partial<Record<TimingKind, number>>;
  /** When this app set the heart rate interval last (data/heartWatch.ts gives the band time to measure). */
  hrSetAt?: number;
  spo2Mode?: 0 | 1 | 2;
  tempMode?: number;
  restingHr?: boolean;
  gomore?: boolean;
  gomoreKey?: boolean;
  chronotype?: { state: number; chronotype: number; confident: boolean; bedtime: number };
  hrAlert?: { on: boolean; bpm: number };
  reminder?: Reminder;
  goals?: Goals;
  alarms?: Alarm[];
  vibration?: number;
  sos?: boolean;
  shutter?: boolean;
  rfPower?: number;
  autoLock?: number;
  brightness?: number;
  display?: number[];
  displaySupport?: number[];
  messageTypes?: number[];
  trainingTypes?: number[];
  /** Questions the band left unanswered ("group/command"), with the time: they are not asked again for a week. */
  silent: Record<string, number>;
};

export type Live = { steps: number; distanceM: number; kcal: number; at: number };

export type Data = {
  days: Record<string, Day>;
  sleep: Sleep[];
  spots: Spot[];
  workouts: Workout[];
  tags: Record<string, DailyTag>;
  band: BandInfo;
  profile: Profile;
  goals: Goals;
  live?: Live;
  /**
   * True once the owner saved a profile or goals here: from then on every sync writes them to the band, as Da Halo does at each
   * connect. Until then a sync only sets the band's clock.
   */
  managed?: boolean;
  /** The layout of the stored data; 2 since the day totals are scaled (10. 12. 2026), 3 without the official firmware's HRV fillers, 4 without its copied HRV days, 5 without its copied heart rates and overlapping sleep. */
  schema?: number;
  /**
   * Starts of the nights and workouts the owner deleted. The band keeps about a week of them and every sync reads them again,
   * so a deleted one is remembered here and not taken back; pruned after a month.
   */
  removed?: number[];
  /** Guided breathing sessions (app/relax.tsx): when, which rhythm, how long, heart rate before and after when measured. */
  relax?: RelaxSession[];
  /** The owner's favourite sports, in the order they picked them: offered first wherever a sport is chosen (app/sports.tsx). */
  sports?: number[];
  /** Sports the owner made up (numbers from CUSTOM_FROM), and the ones they took off the lists (restorable). */
  customSports?: CustomSport[];
  hiddenSports?: number[];
  /**
   * Workouts started on the band as a stand-in kind (the band knows no CrossFit): when the band's record of that start comes in,
   * it is filed under the sport the owner picked. Pruned after a month.
   */
  relabel?: { at: number; type: number }[];
  /** How "Was it a workout?" finds an effort (data/efforts.ts): the share of the heart rate reserve in %, the shortest in minutes. */
  effortRules?: { reserve: number; minutes: number };
  /** The icon the owner picked for a sport, by its number (data/sportIcons.ts). */
  sportIcons?: Record<string, string>;
  /** Which cards Today shows and in what order (data/today.ts). */
  todayLayout?: TodayLayout;
  /** Migraine by day: 1 light, 2 moderate, 3 severe (data/migraine.ts). */
  migraine?: Record<string, number>;
  /** How the arm moved, minute by minute, over the last two days (MOOP firmware): what the band tells sleep by; in the week's export. */
  moves?: Moves;
  /** What the band's sensors saw in the last movements (MOOP firmware), base64: only for the owner's own export, to find out why a
   * heart rate came out wrong. */
  recordings?: Recording[];
  /** The question of the day: how often to ask, what was answered (data/questions.ts). */
  questions?: QuestionState;
  /** Stretches of raised heart rate the owner said were no workout (data/efforts.ts): not asked about again; pruned after a month. */
  dismissed?: { start: number; end: number }[];
};

export type RelaxSession = { at: number; rhythm: string; seconds: number; hrBefore?: number; hrAfter?: number };

/**
 * One character a minute from `from`: `.` still (worn, no step, turned by 5° or less), 1–9 the largest turn in tens of degrees,
 * `+` steps, `c` charging, `_` not worn or not recorded.
 */
export type Moves = { from: number; marks: string };

export type Recording = { at: number; data: string };

export const KEEP_DAYS = 400;

export const defaultProfile = (): Profile => ({ heightCm: 175, weightKg: 75, birthYear: new Date().getFullYear() - 35, male: true, strideCm: 75 });
export const defaultGoals = (): Goals => ({ steps: 8000, kcal: 400, minutes: 30, distanceM: 6000 });
export const SCHEMA = 5;
export const emptyData = (): Data => ({ days: {}, sleep: [], spots: [], workouts: [], tags: {}, band: { timing: {}, silent: {} }, profile: defaultProfile(), goals: defaultGoals(), schema: SCHEMA });

/** The first day a band ran MOOP firmware: before it every HRV came from the official one. */
const FIRST_MOOP_DAY = '2026-12-20';

/** Data stored by an older version brought to the current layout; a day nothing changes stays the same object. */
export function migrate(data: Data): Data {
  const from = data.schema ?? 1;
  if (from >= SCHEMA) return data;
  const moop = isMoopFirmware(data.band.firmware);
  const days = Object.fromEntries(Object.entries(data.days).map(([k, day]) => {
    let d = day;
    // schema 1 kept the day totals unscaled (kcal × 10 000, centimetres): drop them and read the days again. Up to 0.5.52 the
    // version was not stored, so scaled totals come here too: those stay.
    if (from < 2 && d.totals && (d.totals.kcal >= 10_000 || d.totals.distance >= 200_000)) { const { totals: _t, syncedAt: _s, ...rest } = d; d = rest; }
    // schema 2 still held the official firmware's HRV fillers (25–29 at random, up to 0.5.38); MOOP firmware's 25–29 are real
    if (from < 3 && (!moop || k < FIRST_MOOP_DAY) && d.hrv.some((v) => v >= 25 && v < 30)) d = { ...d, hrv: d.hrv.map((v) => (v >= 25 && v < 30 ? 0 : v)) };
    return [k, d];
  }));
  return { ...data, days: Object.fromEntries(Object.entries(days).map(([k, d]) => [k, withoutCopies(days, k) ?? d])), sleep: withoutOverlaps(data.sleep), schema: SCHEMA };
}

/** How many equal readings in the same slots make a day's HRV a copy: two measured nights share one or two by chance. */
const COPIED_HRV = 6;
/** The same for the heart rate, which two still nights share more often: a stretch this long proves a copy, then shorter ones go too. */
const COPIED_HR = 14;
const COPIED_HR_TOO = 6;
const DAY_SERIES = ['hr', 'hrv', 'spo2', 'stress', 'temp', 'strength'] as const;

type Stretch = { from: number; to: number; count: number };

/** Stretches in which `a` repeats `b`: an equal reading counts 1, a differing one (measured since) takes 2 away. */
function repeats(a: readonly number[], b: readonly number[]): Stretch[] {
  const found: Stretch[] = [];
  let count = 0;
  for (let i = 0; i < a.length; i++) {
    if (!a[i] || !b[i]) continue;
    const before = count;
    count = Math.max(0, count + (a[i] === b[i] ? 1 : -2));
    if (!count) continue;
    if (!before) found.push({ from: i, to: i, count });
    else if (count > found[found.length - 1].count) Object.assign(found[found.length - 1], { to: i, count });
  }
  return found;
}

/**
 * The day `key` without readings that belong to a day of the week before it; null when it holds none. The official firmware,
 * started for the moment an update goes through it (22. and 24. 12. 2026), gives the last day it measured as today's: it fills
 * the slots MOOP firmware left empty.
 */
export function withoutCopies(days: Data['days'], key: string): Day | null {
  let d = days[key];
  if (!d) return null;
  for (let back = 1; back <= 7; back++) {
    const old = days[addDays(key, -back)];
    if (!old) continue;
    const both = d.hrv.map((v, i) => (v && old.hrv[i] ? (v === old.hrv[i] ? 1 : -1) : 0));
    const same = both.filter((x) => x > 0).length;
    if (same >= COPIED_HRV && both.filter((x) => x < 0).length * 4 <= same) d = { ...d, hrv: d.hrv.map((v, i) => (both[i] > 0 ? 0 : v)) };
    const pieces = repeats(d.hr, old.hr);
    if (!pieces.some((p) => p.count >= COPIED_HR)) continue;
    const copied = pieces.filter((p) => p.count >= COPIED_HR_TOO);
    // what else the day repeats at those times and half an hour around came with the heart rate; equal steps until its end are
    // no chance either
    const slots = (k: (typeof DAY_SERIES)[number]) => d![k].map((v, i) => (v && v === old[k][i] && copied.some((p) => i >= p.from - 6 && i <= p.to + 6) ? 0 : v));
    const end = Math.max(...copied.map((p) => p.to)) / 6;
    const walked = d.steps.map((v, i) => i <= end && v > 0 && v === old.steps[i]);
    const halfHours = (k: 'steps' | 'kcal' | 'active') => d![k].map((v, i) => (walked[i] && v === old[k][i] ? 0 : v));
    d = {
      ...d, ...Object.fromEntries(DAY_SERIES.map((k) => [k, slots(k)])),
      steps: halfHours('steps'), kcal: halfHours('kcal'), active: halfHours('active'),
    };
  }
  return d === days[key] ? null : d;
}

/** Two sleeps cannot overlap: of two that do, the longer one stays (the band had worked the evening out in another way before). */
export function withoutOverlaps(sleep: Sleep[]): Sleep[] {
  const kept: Sleep[] = [];
  for (const s of [...sleep].sort((a, b) => b.end - b.start - (a.end - a.start))) if (!kept.some((x) => overlap(x, s) > 0)) kept.push(s);
  return kept.length === sleep.length ? sleep : kept.sort((a, b) => a.start - b.start);
}

const pad = (n: number) => String(n).padStart(2, '0');
/** `2026-12-08`, the calendar day of an instant here. */
export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const dayStart = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export const addDays = (key: string, n: number) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n, 12).getTime()); };
/** The start of the next day: on the two days a year the clocks change, a day has 23 or 25 hours, not 86 400 000 ms. */
export const dayEnd = (key: string) => dayStart(addDays(key, 1));
/**
 * The instant of the day's slot `i` of `minutes` (5 for heart rate and HRV, 30 for steps). The band files readings by wall
 * clock, so slot 36 is 03:00 also on the morning the clocks go forward; counting milliseconds from midnight put it an hour off.
 */
export const slotAt = (key: string, i: number, minutes = 5) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 0, i * minutes).getTime(); };
/** The slot of `minutes` an instant falls into on its own day, by wall clock (the inverse of `slotAt`). */
export const slotOfTime = (t: number, minutes = 5) => { const d = new Date(t); return Math.floor((d.getHours() * 60 + d.getMinutes()) / minutes); };
/** The key of the day `daysAgo` before `now` (the band's day index). */
export const dayAgo = (now: Date, daysAgo: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12).getTime());
const minuteOfDay = (ms: number) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };

export const emptyDay = (date: string): Day => ({
  date, hr: new Array(288).fill(0), hrv: new Array(288).fill(0), spo2: new Array(288).fill(0), stress: new Array(288).fill(0),
  temp: new Array(288).fill(0), strength: new Array(288).fill(0), steps: new Array(48).fill(0), kcal: new Array(48).fill(0), active: new Array(48).fill(0),
});

const STAGE_CHAR: Record<SleepStage, string> = { awake: 'a', light: 'l', deep: 'd', rem: 'r' };

/** A sleep session is filed under the day it ends, and under the next day when it ends at 20:00 or later. */
export const sleepDay = (s: Pick<Sleep, 'end'>) => (new Date(s.end).getHours() >= 20 ? addDays(dayKey(s.end), 1) : dayKey(s.end));

function putSpot(spots: Spot[], s: Spot): Spot[] {
  // the band's list and the live result of one measurement may differ by seconds
  if (spots.some((x) => x.kind === s.kind && Math.abs(x.at - s.at) < 60_000)) return spots;
  return [...spots, s].sort((a, b) => a.at - b.at);
}

const BATTERY_KEPT_MS = 7 * 86_400_000;
const BATTERY_EVERY_MS = 30 * 60_000;
/** A reading is added when the percent changed or half an hour has passed since the last one. */
function putBattery(log: BatteryReading[], r: BatteryReading): BatteryReading[] {
  const last = log.at(-1);
  if (last && last.percent === r.percent && r.at >= last.at && r.at - last.at < BATTERY_EVERY_MS) return log;
  return [...log.filter((x) => x.at > r.at - BATTERY_KEPT_MS && x.at < r.at), r];
}

const RESTARTS_KEPT = 8;
/** The same run read again has the same start, but for the drift of the band's clock. */
const SAME_START_MS = 3 * 60_000;
function putRestart(log: Restart[], r: Restart): Restart[] {
  const last = log.at(-1);
  return last && Math.abs(last.at - r.at) < SAME_START_MS ? [...log.slice(0, -1), { ...last, at: r.at }] : [...log, r].slice(-RESTARTS_KEPT);
}

const RECORDINGS_KEPT = 24;
/** A recording added; those after it are of a clock put right since. */
export const putRecording = (data: Data, r: Recording): Data => ({ ...data, recordings: [...(data.recordings ?? []).filter((x) => x.at < r.at), r].slice(-RECORDINGS_KEPT) });

/**
 * The events of a sync or of a live notification folded into `data` (a new reading of a slot replaces the old one). `now` dates
 * what the band sends without a time.
 */
export function fold(data: Data, events: readonly BandEvent[], now: number): Data {
  if (events.length === 0) return data;
  const days = { ...data.days };
  const touched = new Set<string>();
  const day = (key: string) => {
    if (!touched.has(key)) {
      const d = days[key] ?? emptyDay(key);
      days[key] = { ...d, hr: [...d.hr], hrv: [...d.hrv], spo2: [...d.spo2], stress: [...d.stress], temp: [...d.temp], strength: [...d.strength], steps: [...d.steps], kcal: [...d.kcal], active: [...d.active] };
      touched.add(key);
    }
    return days[key];
  };
  const today = new Date(now);
  let { sleep, spots, workouts, live, moves } = data;
  const band: BandInfo = { ...data.band, timing: { ...data.band.timing } };

  for (const e of events) {
    switch (e.type) {
      case 'sample': {
        const d = day(dayKey(e.at));
        const m = minuteOfDay(e.at);
        if (e.kind === 'steps' || e.kind === 'kcal' || e.kind === 'active') d[e.kind][Math.floor(m / 30)] = e.value;
        else d[e.kind][Math.floor(m / 5)] = e.value;
        break;
      }
      case 'dayTotals': day(dayAgo(today, e.day)).totals = { steps: e.steps, kcal: e.kcal, seconds: e.seconds, distance: e.distance }; break;
      case 'restingHr': day(dayAgo(today, e.day)).restingHr = e.bpm; break;
      case 'breaths': day(dayAgo(today, e.day)).breaths = Math.round(e.rate * 10) / 10; break;
      case 'activity': live = { steps: e.steps, distanceM: e.distanceM, kcal: e.kcal, at: now }; break;
      case 'sleep': {
        const end = e.start + e.stages.length * 60_000;
        if (data.removed?.includes(e.start)) break;
        const old = sleep.find((s) => s.start === e.start);
        const s: Sleep = { nap: false, ...old, start: e.start, end, stages: e.stages.map((x) => STAGE_CHAR[x]).join('') };
        sleep = putSleep(sleep, s);
        break;
      }
      case 'spot': spots = putSpot(spots, { kind: e.kind, at: now, value: e.value }); break;
      case 'spot2': spots = putSpot(spots, e.kind === 'bp' ? { kind: 'bp', at: now, value: e.value, value2: e.value2 } : { kind: 'temp', at: now, value: e.value }); break;
      case 'spots': for (const i of e.items) spots = putSpot(spots, { kind: e.kind, at: i.at, value: i.value }); break;
      case 'minutes': moves = addMoves(moves, e.items); break;
      case 'firmware':
        // another firmware may answer what the one before did not
        if (band.firmware !== e.version) band.silent = {};
        band.firmware = e.version;
        break;
      case 'battery':
        band.battery = e.percent; band.batteryMv = e.mv; band.batteryAt = now;
        band.batteryLog = putBattery(band.batteryLog ?? [], { at: now, percent: e.percent, mv: e.mv });
        break;
      case 'power':
        band.power = { at: now, deep: e.deep, fails: e.fails, upS: e.upS, deepS: e.deepS, wakes: e.wakes };
        if (e.upS !== null) band.restarts = putRestart(band.restarts ?? [], { at: now - e.upS * 1000, firmware: band.firmware, reason: e.reason, pc: e.pc });
        break;
      case 'runNote': {
        const last = band.restarts?.at(-1);
        if (last) band.restarts = [...band.restarts!.slice(0, -1), { ...last, notes: [...(last.notes ?? []).slice(0, e.index), e.data, ...(last.notes ?? []).slice(e.index + 1)] }];
        break;
      }
      case 'worn': band.worn = e.worn; break;
      case 'timing': band.timing[e.kind] = e.n; break;
      case 'spo2Type': band.spo2Mode = e.mode; break;
      case 'tempState': band.tempMode = e.state > 0 ? e.mode : 0; break;
      case 'restingHrSupport': band.restingHr = e.supported; break;
      case 'gomore': band.gomore = e.supported; break;
      case 'gomoreKey': band.gomoreKey = e.saved; break;
      case 'chronotype': band.chronotype = { state: e.state, chronotype: e.chronotype, confident: e.confident, bedtime: e.bedtime }; break;
      case 'hrAlert': band.hrAlert = { on: e.on, bpm: e.bpm }; break;
      case 'reminder': band.reminder = e.reminder; break;
      case 'goals': band.goals = e.goals; break;
      case 'alarms': band.alarms = e.alarms; break;
      case 'vibration': band.vibration = e.level; break;
      case 'sos': band.sos = e.on; break;
      case 'shutterState': band.shutter = e.on; break;
      case 'rfPower': band.rfPower = e.power; break;
      case 'autoLock': band.autoLock = e.seconds; break;
      case 'brightness': band.brightness = e.value; break;
      case 'display': band.display = e.features; break;
      case 'displaySupport': band.displaySupport = e.features; break;
      case 'messageTypes': band.messageTypes = e.types; break;
      case 'trainingTypes': band.trainingTypes = e.types; break;
      default: break;
    }
  }
  return { ...data, days, sleep, spots, workouts, live, band, ...(moves ? { moves } : {}) };
}

const MOVES_KEPT = 48 * 60;
type Minutes = Extract<BandEvent, { type: 'minutes' }>['items'];
/** The minutes the band recorded added after those kept; the last two days stay. */
export function addMoves(moves: Moves | undefined, items: Minutes): Moves | undefined {
  let { from, marks } = moves ?? { from: items[0]?.at ?? 0, marks: '' };
  for (const m of items) {
    const i = Math.round((m.at - from) / 60_000);
    if (i < marks.length) continue;
    // a gap longer than what is kept: nothing before it is of use
    if (i > marks.length + MOVES_KEPT) { from = m.at; marks = ''; }
    marks = marks.padEnd(Math.round((m.at - from) / 60_000), '_')
      + (m.charging ? 'c' : !m.worn ? '_' : m.steps ? '+' : m.angle <= 5 ? '.' : String(Math.min(9, Math.max(1, Math.round(m.angle / 10)))));
  }
  const over = marks.length - MOVES_KEPT;
  if (over > 0) { from += over * 60_000; marks = marks.slice(over); }
  return marks ? { from, marks } : moves;
}

/** A workout read from the band (or a detected activity) added once, by its start; a stand-in kind gets the sport picked. */
export function putWorkout(data: Data, w: Workout): Data {
  if (data.removed?.includes(w.start)) return data;
  const r = !w.detected && !w.fromHeartRate ? data.relabel?.find((x) => Math.abs(x.at - w.start) < 5 * 60_000) : undefined;
  if (r) { w = { ...w, type: r.type }; data = { ...data, relabel: data.relabel!.filter((x) => x !== r) }; }
  return { ...data, workouts: [...data.workouts.filter((x) => x.start !== w.start), w].sort((a, b) => a.start - b.start) };
}

/** The kinds the band gives what it recognised by itself (running, walking, activity): they say nothing about what the owner does. */
const BAND_GUESSES = new Set([251, 252, 255]);
export const isBandGuess = (type: number) => BAND_GUESSES.has(type);

export function detectedWorkout(a: DetectedActivity, hr: number[], zones: number[] | undefined): Workout {
  return {
    start: a.start, end: a.end, seconds: Math.max(0, Math.round((a.end - a.start) / 1000)), type: a.type === 1 ? 252 : a.type === 2 ? 251 : 255,
    steps: a.steps, distanceM: 0, kcal: a.kcal, goalType: 0xff, goalValue: 0, hr, detected: true, zones, avgHr: a.hr,
  };
}

const overlap = (a: Pick<Sleep, 'start' | 'end'>, b: Pick<Sleep, 'start' | 'end'>) => Math.min(a.end, b.end) - Math.max(a.start, b.start);

/**
 * Files a night or nap the band reports. The band may report the same sleep with another start later (MOOP firmware works it out
 * anew from its minutes), so a stored one goes when at least half of it is covered or the new one is longer. But one that lies
 * mostly within a longer stored one is left out: the band may hold only the end of that night any more.
 */
export function putSleep(sleep: readonly Sleep[], s: Sleep): Sleep[] {
  const length = (x: Sleep) => x.end - x.start;
  const rest = sleep.filter((x) => x.start !== s.start && !(overlap(x, s) > 0 && (overlap(x, s) >= length(x) / 2 || length(x) < length(s))));
  if (rest.some((x) => overlap(x, s) > length(s) / 2)) return [...sleep];
  return [...rest, s].sort((a, b) => a.start - b.start);
}

/**
 * The stored sleep without what the band no longer takes for sleep: `listed` are all the sleeps it reports now, worked out anew
 * from its minutes. Only a sleep whose minutes MOOP firmware recorded (`moves`) can go; one of the official firmware's stays.
 */
export function onlyListed(sleep: Sleep[], listed: readonly Pick<Sleep, 'start' | 'end'>[], moves?: Moves): Sleep[] {
  const recorded = (s: Sleep) => {
    if (!moves || s.start < moves.from) return false;
    const marks = moves.marks.slice(Math.round((s.start - moves.from) / 60_000), Math.round((s.end - moves.from) / 60_000));
    return marks.replaceAll('_', '').length * 60_000 >= (s.end - s.start) * 0.9;
  };
  const rest = sleep.filter((s) => listed.some((x) => overlap(x, s) > 0) || !recorded(s));
  return rest.length === sleep.length ? sleep : rest;
}

/** Files a workout under another sport (a band's guess that was wrong, a stand-in kind). */
export const setWorkoutSport = (data: Data, start: number, type: number): Data =>
  ({ ...data, workouts: data.workouts.map((w) => (w.start === start ? { ...w, type } : w)) });

/** A sport of the owner's own: a new number, the name trimmed; an existing name (any case) is not added twice. */
export function addCustomSport(data: Data, name: string): Data {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  const list = data.customSports ?? [];
  if (!clean || list.some((c) => c.name.toLowerCase() === clean.toLowerCase())) return data;
  const id = Math.max(CUSTOM_FROM - 1, ...list.map((c) => c.id)) + 1;
  return { ...data, customSports: [...list, { id, name: clean }], sports: [...(data.sports ?? []), id] };
}

/**
 * Takes a sport off the lists. One of the owner's own that no workout uses is deleted; any other is only hidden (records keep
 * their name) and can come back.
 */
export function removeSport(data: Data, type: number): Data {
  const sports = data.sports?.filter((x) => x !== type);
  if (type >= CUSTOM_FROM && !data.workouts.some((w) => w.type === type)) return { ...data, sports, customSports: data.customSports?.filter((c) => c.id !== type) };
  return { ...data, sports, hiddenSports: [...new Set([...(data.hiddenSports ?? []), type])] };
}
export const restoreSport = (data: Data, type: number): Data => ({ ...data, hiddenSports: data.hiddenSports?.filter((x) => x !== type) });

/** Adds a sport to the favourites (at the end) or takes it out. */
export const toggleSport = (sports: readonly number[] | undefined, type: number): number[] =>
  sports?.includes(type) ? sports.filter((x) => x !== type) : [...(sports ?? []), type];

/** The sports to offer first: the favourites among `allowed` (all when not given), else `fallback`. */
export function sportsFirst(favourites: readonly number[] | undefined, fallback: readonly number[], allowed?: readonly number[]): number[] {
  const fav = (favourites ?? []).filter((x) => !allowed || allowed.includes(x));
  return fav.length ? fav : fallback.filter((x) => !allowed || allowed.includes(x));
}

/** Deletes a night (or nap) or a workout by its start, and remembers it so the next sync does not bring it back. */
export function removeEntry(data: Data, kind: 'sleep' | 'workout', start: number): Data {
  const removed = [...new Set([...(data.removed ?? []), start])];
  return kind === 'sleep'
    ? { ...data, sleep: data.sleep.filter((s) => s.start !== start), removed }
    : { ...data, workouts: data.workouts.filter((w) => w.start !== start), removed };
}

/** Marks the days a full sync read, so that a past day is not asked for again. */
export function markSynced(data: Data, keys: readonly string[], at: number): Data {
  const days = { ...data.days };
  for (const k of keys) days[k] = { ...(days[k] ?? emptyDay(k)), syncedAt: at };
  return { ...data, days };
}

/** A past day that was read after it ended needs no second reading. */
export const dayComplete = (d: Day | undefined) => !!d?.syncedAt && d.syncedAt >= dayEnd(d.date) + 3_600_000;

/** Drops the days older than KEEP_DAYS and what belongs to them. */
export function prune(data: Data, now: number): Data {
  const oldest = dayKey(now - KEEP_DAYS * 86_400_000);
  const from = dayStart(oldest);
  // a deleted entry is past the band's memory (about a week) after a month
  const removedFrom = now - 30 * 86_400_000;
  if (data.removed?.some((t) => t < removedFrom)) data = { ...data, removed: data.removed.filter((t) => t >= removedFrom) };
  if (data.relabel?.some((x) => x.at < removedFrom)) data = { ...data, relabel: data.relabel.filter((x) => x.at >= removedFrom) };
  if (data.dismissed?.some((x) => x.end < removedFrom)) data = { ...data, dismissed: data.dismissed.filter((x) => x.end >= removedFrom) };
  if (!Object.keys(data.days).some((k) => k < oldest)) return data;
  return {
    ...data,
    days: Object.fromEntries(Object.entries(data.days).filter(([k]) => k >= oldest)),
    sleep: data.sleep.filter((s) => s.end >= from),
    spots: data.spots.filter((s) => s.at >= from),
    workouts: data.workouts.filter((w) => w.end >= from),
  };
}

/**
 * How much to read when the app connects or the owner pulls to refresh: a full read when the last one is 4 hours old or
 * yesterday was not read after it ended (the band's evening and the night's end), else only today, which takes a few seconds.
 */
export function readMode(data: Pick<Data, 'days' | 'band'>, now: number): 'full' | 'light' {
  const yesterday = data.days[dayKey(now - 86_400_000)];
  if (!data.band.fullSyncAt || now - data.band.fullSyncAt > 4 * 3_600_000) return 'full';
  return yesterday && !dayComplete(yesterday) ? 'full' : 'light';
}
