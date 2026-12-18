import type { Transport, TransportHandlers } from '../crp/band.ts';

export type Found = { id: string; name: string; rssi: number };
export type { Transport, TransportHandlers };

export const UUID = {
  service: '0000fdda-0000-1000-8000-00805f9b34fb',
  steps: '0000fdd1-0000-1000-8000-00805f9b34fb',
  write: '0000fdd2-0000-1000-8000-00805f9b34fb',
  reply: '0000fdd3-0000-1000-8000-00805f9b34fb',
  /** Firmware data during an update. */
  ota: '0000fdd5-0000-1000-8000-00805f9b34fb',
  batteryService: '0000180f-0000-1000-8000-00805f9b34fb',
  battery: '00002a19-0000-1000-8000-00805f9b34fb',
  heartService: '0000180d-0000-1000-8000-00805f9b34fb',
  heart: '00002a37-0000-1000-8000-00805f9b34fb',
} as const;
