// Apple Health on the iPhone (@kingstinct/react-native-healthkit), with the same exports as Health Connect on Android
// (connect.android.ts). It takes the Health Connect records of records.ts and writes each as Apple Health samples, with the record's
// id as the sync identifier, so a day sent again replaces itself there too. Apple Health has no RMSSD (only SDNN) and keeps skin
// temperature to Apple's own watch, so HRV and temperature stay out. Written for the iOS build, which is not published yet.
import {
  isHealthDataAvailable, requestAuthorization, saveCategorySample, saveQuantitySample, saveWorkoutSample,
} from '@kingstinct/react-native-healthkit';
import type { HealthConnectRecord } from 'react-native-health-connect';
import { Linking } from 'react-native';

import { HEALTH_TYPES, type HealthType } from './records.ts';

export type HealthStatus = 'ok' | 'missing' | 'update';

export const healthAvailable = isHealthDataAvailable();
export const healthName = 'Apple Health';

const WRITES = [
  'HKQuantityTypeIdentifierStepCount', 'HKQuantityTypeIdentifierDistanceWalkingRunning', 'HKQuantityTypeIdentifierActiveEnergyBurned',
  'HKQuantityTypeIdentifierHeartRate', 'HKQuantityTypeIdentifierOxygenSaturation', 'HKCategoryTypeIdentifierSleepAnalysis', 'HKWorkoutTypeIdentifier',
] as const;
/** The Health Connect types this side can write. */
const SUPPORTED: HealthType[] = ['Steps', 'Distance', 'ActiveCaloriesBurned', 'HeartRate', 'OxygenSaturation', 'SleepSession', 'ExerciseSession'];

// Health Connect sleep stages → CategoryValueSleepAnalysis (awake 2, asleep core 3, deep 4, REM 5, asleep unspecified 1)
const SLEEP: Record<number, number> = { 1: 2, 4: 3, 5: 4, 6: 5, 2: 1 };
// Health Connect exercise types → HKWorkoutActivityType (walking 52, running 37, cycling 13, hiking 24, yoga 57, strength 50,
// HIIT 63, swimming 46, elliptical 16, rowing 35, other 3000)
const WORKOUT: Record<number, number> = { 79: 52, 56: 37, 57: 37, 8: 13, 9: 13, 37: 24, 83: 57, 70: 50, 81: 50, 36: 63, 74: 46, 25: 16, 54: 35 };

export const healthStatus = async (): Promise<HealthStatus> => (healthAvailable ? 'ok' : 'missing');

/** iOS shows its own sheet; it never says which types were allowed, so every supported type counts as allowed. */
export async function askHealth(): Promise<HealthType[]> {
  return (await requestAuthorization({ toShare: WRITES as never })) ? SUPPORTED : [];
}
export const grantedHealth = async (): Promise<HealthType[]> => (healthAvailable ? HEALTH_TYPES.filter((t) => SUPPORTED.includes(t)) : []);

const sync = (r: HealthConnectRecord, part = '') => ({
  HKMetadataKeySyncIdentifier: `${r.metadata?.clientRecordId ?? ''}${part}`, HKMetadataKeySyncVersion: r.metadata?.clientRecordVersion ?? 1,
}) as never;

async function writeOne(r: HealthConnectRecord) {
  const span = (x: { startTime: string; endTime: string }) => [new Date(x.startTime), new Date(x.endTime)] as const;
  switch (r.recordType) {
    case 'Steps': return saveQuantitySample('HKQuantityTypeIdentifierStepCount', 'count' as never, r.count, ...span(r), sync(r));
    case 'Distance': return saveQuantitySample('HKQuantityTypeIdentifierDistanceWalkingRunning', 'm' as never, r.distance.value, ...span(r), sync(r));
    case 'ActiveCaloriesBurned': return saveQuantitySample('HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal' as never, r.energy.value, ...span(r), sync(r));
    case 'HeartRate':
      for (const s of r.samples) await saveQuantitySample('HKQuantityTypeIdentifierHeartRate', 'count/min' as never, s.beatsPerMinute, new Date(s.time), new Date(s.time), sync(r, `@${s.time}`));
      return;
    case 'OxygenSaturation': return saveQuantitySample('HKQuantityTypeIdentifierOxygenSaturation', '%' as never, r.percentage / 100, new Date(r.time), new Date(r.time), sync(r));
    case 'SleepSession':
      for (const s of r.stages ?? []) await saveCategorySample('HKCategoryTypeIdentifierSleepAnalysis', (SLEEP[s.stage] ?? 1) as never, ...span(s), sync(r, `@${s.startTime}`));
      return;
    case 'ExerciseSession': return saveWorkoutSample((WORKOUT[r.exerciseType] ?? 3000) as never, [], ...span(r), undefined, sync(r));
  }
}

/** Writes the records one by one; a type Apple Health refuses comes back in `failed`, the others are written. */
export async function writeHealth(records: HealthConnectRecord[]): Promise<{ written: number; failed: string[] }> {
  let written = 0;
  const failed = new Set<string>();
  for (const r of records) {
    if (!SUPPORTED.includes(r.recordType as HealthType) || failed.has(r.recordType)) continue;
    try {
      await writeOne(r);
      written++;
    } catch {
      failed.add(r.recordType);
    }
  }
  return { written, failed: [...failed] };
}

export const openHealthSettings = () => { void Linking.openURL('x-apple-health://'); };
