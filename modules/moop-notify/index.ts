// The JavaScript side of MOOP's own Android notifications (android/…/MoopNotifyModule.kt): local only, no Firebase, no
// Google Play Services. Used by src/state/notify.android.ts and workoutNotice.android.ts; iOS keeps expo-notifications.
import { requireNativeModule } from 'expo-modules-core';

type MoopNotify = {
  /** A channel; `low` is quiet (no sound, no vibration). */
  channel(id: string, name: string, low: boolean): void;
  granted(): Promise<boolean>;
  /** Asks for the permission where Android has one (13+); true when notifications may be shown. */
  request(): Promise<boolean>;
  /** Shows or replaces notification `id`; a tap opens `url` (a moop:// link) or the app. */
  show(id: string, channel: string, title: string, body: string, url: string | null, ongoing: boolean): void;
  dismiss(id: string): void;
  /** Every day at `hour`:`minute` until cancelled; kept across restarts. */
  daily(id: string, channel: string, title: string, body: string, hour: number, minute: number): void;
  cancelDaily(id: string): void;
};

export default requireNativeModule<MoopNotify>('MoopNotify');
