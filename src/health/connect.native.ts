// Health Connect on Android (react-native-health-connect); the browser and iOS have connect.ts with the same exports.
import { Platform } from 'react-native';
import {
  getGrantedPermissions, getSdkStatus, initialize, insertRecords, openHealthConnectSettings, requestPermission, SdkAvailabilityStatus,
  type HealthConnectRecord,
} from 'react-native-health-connect';

import { HEALTH_TYPES, type HealthType } from './records.ts';

export type HealthStatus = 'ok' | 'missing' | 'update';

export const healthAvailable = Platform.OS === 'android';

/** Whether Health Connect is on the phone (built in since Android 14, an app from Google Play before). */
export async function healthStatus(): Promise<HealthStatus> {
  const s = await getSdkStatus();
  if (s === SdkAvailabilityStatus.SDK_AVAILABLE) return 'ok';
  return s === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ? 'update' : 'missing';
}

const allowed = (list: { accessType: string; recordType: string }[]) =>
  HEALTH_TYPES.filter((t) => list.some((p) => p.accessType === 'write' && p.recordType === t));

/** Shows Android's permission screen for writing every type; returns the types the owner allowed. */
export async function askHealth(): Promise<HealthType[]> {
  await initialize();
  return allowed(await requestPermission(HEALTH_TYPES.map((recordType) => ({ accessType: 'write' as const, recordType }))));
}

export async function grantedHealth(): Promise<HealthType[]> {
  await initialize();
  return allowed(await getGrantedPermissions());
}

/** Writes the records in batches (Health Connect takes a limited number per call). */
export async function writeHealth(records: HealthConnectRecord[]) {
  await initialize();
  for (let i = 0; i < records.length; i += 500) await insertRecords(records.slice(i, i + 500));
}

export const openHealthSettings = () => openHealthConnectSettings();
