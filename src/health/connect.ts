// No health store in the browser; Android has connect.android.ts (Health Connect), iOS connect.ios.ts (Apple Health).
import type { HealthConnectRecord } from 'react-native-health-connect';

import type { HealthType } from './records.ts';

export type HealthStatus = 'ok' | 'missing' | 'update';

export const healthAvailable = false;
export const healthName = '';
export const healthStatus = async (): Promise<HealthStatus> => 'missing';
export const askHealth = async (): Promise<HealthType[]> => [];
export const grantedHealth = async (): Promise<HealthType[]> => [];
export const writeHealth = async (_records: HealthConnectRecord[]): Promise<{ written: number; failed: string[] }> => ({ written: 0, failed: [] });
export const openHealthSettings = () => {};
