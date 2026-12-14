// Turns what MOOP keeps of the band into Health Connect records (write only). Pure, so the tests run it under node.
// Every record has a fixed `clientRecordId`: writing the same day again replaces it (a higher `clientRecordVersion` wins), so a
// sync can send the last days again without making duplicates.
import type { HealthConnectRecord, RecordType } from 'react-native-health-connect';

import type { Data, Day } from '../data/model.ts';

/** The record types MOOP writes, in the order the permission screen lists them. */
export const HEALTH_TYPES = [
  'Steps', 'Distance', 'ActiveCaloriesBurned', 'HeartRate', 'HeartRateVariabilityRmssd', 'OxygenSaturation', 'SkinTemperature',
  'SleepSession', 'ExerciseSession',
] as const satisfies readonly RecordType[];
export type HealthType = (typeof HEALTH_TYPES)[number];

const FIVE_MIN = 5 * 60_000;
const HALF_HOUR = 30 * 60_000;
const MINUTE = 60_000;

// Health Connect's enum values (DeviceType.TYPE_FITNESS_BAND, RecordingMethod.RECORDING_METHOD_AUTOMATICALLY_RECORDED,
// SleepStageType, ExerciseType), written out so this file needs nothing native
const FITNESS_BAND = 6;
const AUTOMATIC = 2;
const ACTIVE = 1;
const STAGE: Record<string, number> = { a: 1, l: 4, d: 5, r: 6 };
const EXERCISE: Record<number, number> = {
  0: 79, 25: 79, 26: 79, 252: 79, 1: 56, 20: 56, 251: 56, 27: 57, 2: 8, 17: 9, 4: 2, 5: 5, 6: 64, 7: 74, 8: 37, 9: 76, 12: 83,
  13: 13, 14: 16, 16: 25, 18: 0, 19: 54, 21: 61, 23: 81, 24: 13, 60: 13, 62: 48, 64: 71, 65: 70, 78: 36, 99: 78, 101: 38, 102: 75,
  110: 39, 1001: 36, 1002: 44, 1003: 11, 1004: 44,
};

const iso = (ms: number) => new Date(ms).toISOString();
const midnight = (date: string) => new Date(`${date}T00:00:00`).getTime();

type Context = { version: number; device: { manufacturer: string; model: string; type: number } };
const meta = (c: Context, id: string, active = false) => ({
  clientRecordId: `moop-${id}`, clientRecordVersion: c.version, device: c.device, recordingMethod: active ? ACTIVE : AUTOMATIC,
});

/** The days to send: the last `days` calendar days that were read from the band. */
export function recentDays(data: Pick<Data, 'days'>, now: number, days = 7): Day[] {
  const from = now - days * 24 * 3_600_000;
  return Object.values(data.days).filter((d) => d.syncedAt && midnight(d.date) + 24 * 3_600_000 > from).sort((a, b) => a.date.localeCompare(b.date));
}

function dayRecords(d: Day, c: Context, usualTemp: number | null, now: number): HealthConnectRecord[] {
  const t0 = midnight(d.date);
  const out: HealthConnectRecord[] = [];
  const upTo = Math.min(t0 + 24 * 3_600_000, now);
  d.steps.forEach((n, i) => {
    const start = t0 + i * HALF_HOUR;
    if (n > 0 && start < upTo) out.push({ recordType: 'Steps', count: Math.round(n), startTime: iso(start), endTime: iso(start + HALF_HOUR), metadata: meta(c, `steps-${d.date}-${i}`) });
  });
  d.kcal.forEach((k, i) => {
    const start = t0 + i * HALF_HOUR;
    if (k > 0 && start < upTo) out.push({ recordType: 'ActiveCaloriesBurned', energy: { value: k, unit: 'kilocalories' }, startTime: iso(start), endTime: iso(start + HALF_HOUR), metadata: meta(c, `kcal-${d.date}-${i}`) });
  });
  if (d.totals && d.totals.distance > 0 && upTo > t0) {
    out.push({ recordType: 'Distance', distance: { value: d.totals.distance, unit: 'meters' }, startTime: iso(t0), endTime: iso(upTo), metadata: meta(c, `distance-${d.date}`) });
  }
  const hr = d.hr.flatMap((v, i) => (v > 0 && v <= 300 ? [{ time: iso(t0 + i * FIVE_MIN), beatsPerMinute: v, at: t0 + i * FIVE_MIN }] : []));
  if (hr.length) {
    out.push({ recordType: 'HeartRate', samples: hr.map(({ time, beatsPerMinute }) => ({ time, beatsPerMinute })), startTime: iso(hr[0].at), endTime: iso(hr[hr.length - 1].at + 1000), metadata: meta(c, `hr-${d.date}`) });
  }
  d.hrv.forEach((v, i) => {
    // Health Connect accepts 1–200 ms
    if (v >= 1 && v <= 200) out.push({ recordType: 'HeartRateVariabilityRmssd', heartRateVariabilityMillis: v, time: iso(t0 + i * FIVE_MIN), metadata: meta(c, `hrv-${d.date}-${i}`) });
  });
  d.spo2.forEach((v, i) => {
    if (v >= 70 && v <= 100) out.push({ recordType: 'OxygenSaturation', percentage: v, time: iso(t0 + i * FIVE_MIN), metadata: meta(c, `spo2-${d.date}-${i}`) });
  });
  // skin temperature goes in as changes against the owner's usual value, the way Health Connect keeps it
  const temp = d.temp.flatMap((v, i) => (v > 0 ? [{ at: t0 + i * FIVE_MIN, v }] : []));
  if (temp.length && usualTemp !== null) {
    out.push({
      recordType: 'SkinTemperature', baseline: { value: usualTemp, unit: 'celsius' }, measurementLocation: 3,
      deltas: temp.map(({ at, v }) => ({ time: iso(at), delta: { value: Math.round((v - usualTemp) * 100) / 100, unit: 'celsius' } })),
      startTime: iso(temp[0].at), endTime: iso(temp[temp.length - 1].at + 1000), metadata: meta(c, `temp-${d.date}`),
    });
  }
  return out;
}

/** The average night skin temperature of the days before `date` (at least 3), or null. */
function usualTemp(days: Day[], date: string): number | null {
  const avgs = days.filter((d) => d.date < date).map((d) => d.temp.filter((v) => v > 0)).filter((v) => v.length).map((v) => v.reduce((a, b) => a + b, 0) / v.length);
  const last = avgs.slice(-7);
  return last.length >= 3 ? Math.round((last.reduce((a, b) => a + b, 0) / last.length) * 100) / 100 : null;
}

/**
 * Everything of the last `days` days, as Health Connect records of the given types. With `changedAfter`, only the days read from
 * the band since then (and the sleep and workouts of the last day before it): after each read that is today, not a whole week of
 * thousands of records.
 */
export function healthRecords(data: Data, now: number, allowed: readonly HealthType[], days = 7, changedAfter?: number): HealthConnectRecord[] {
  const c: Context = { version: Math.floor(now / 1000), device: { manufacturer: 'MoYoung', model: data.band.name ?? 'band', type: FITNESS_BAND } };
  const all = Object.values(data.days).sort((a, b) => a.date.localeCompare(b.date));
  const out = recentDays(data, now, days).filter((d) => !changedAfter || (d.syncedAt ?? 0) > changedAfter).flatMap((d) => dayRecords(d, c, usualTemp(all, d.date), now));
  const from = Math.max(now - days * 24 * 3_600_000, changedAfter ? changedAfter - 24 * 3_600_000 : 0);
  for (const s of data.sleep) {
    if (s.end < from || s.end <= s.start) continue;
    const stages: { startTime: string; endTime: string; stage: number }[] = [];
    for (let i = 0; i < s.stages.length;) {
      let j = i;
      while (j < s.stages.length && s.stages[j] === s.stages[i]) j++;
      stages.push({ startTime: iso(s.start + i * MINUTE), endTime: iso(Math.min(s.end, s.start + j * MINUTE)), stage: STAGE[s.stages[i]] ?? 2 });
      i = j;
    }
    out.push({ recordType: 'SleepSession', title: s.nap ? 'Nap' : undefined, stages: stages.filter((x) => x.startTime < x.endTime), startTime: iso(s.start), endTime: iso(s.end), metadata: meta(c, `sleep-${s.start}`) });
  }
  for (const w of data.workouts) {
    const end = w.end > w.start ? w.end : w.start + w.seconds * 1000;
    if (end < from || end <= w.start) continue;
    out.push({ recordType: 'ExerciseSession', exerciseType: EXERCISE[w.type] ?? 0, startTime: iso(w.start), endTime: iso(end), metadata: meta(c, `workout-${w.start}`, !w.detected) });
  }
  return out.filter((r) => (allowed as readonly string[]).includes(r.recordType));
}
