// Health Connect on Android (react-native-health-connect); iOS has connect.ios.ts (Apple Health), the browser connect.ts, with the
// same exports.
import { Platform } from 'react-native';
import {
  getGrantedPermissions, getSdkStatus, initialize, insertRecords, openHealthConnectSettings, requestPermission, SdkAvailabilityStatus,
  type HealthConnectRecord,
} from 'react-native-health-connect';

import { HEALTH_TYPES, type HealthType } from './records.ts';

export type HealthStatus = 'ok' | 'missing' | 'update';

export const healthAvailable = Platform.OS === 'android';
export const healthName = 'Health Connect';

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

/**
 * Writes the records one type at a time and in batches: one call takes records of a single type, and only so many. A type that
 * fails (an older Health Connect without skin temperature, say) does not stop the others; it comes back in `failed`.
 */
export async function writeHealth(records: HealthConnectRecord[]): Promise<{ written: number; failed: string[] }> {
  await initialize();
  const byType = new Map<string, HealthConnectRecord[]>();
  for (const r of records) {
    const list = byType.get(r.recordType);
    if (list) list.push(r); else byType.set(r.recordType, [r]);
  }
  let written = 0;
  const failed: string[] = [];
  for (const [type, list] of byType) {
    try {
      for (let i = 0; i < list.length; i += 500) await insertRecords(list.slice(i, i + 500));
      written += list.length;
    } catch {
      failed.push(type);
    }
  }
  return { written, failed };
}

export const openHealthSettings = () => openHealthConnectSettings();
