// No notifications in the browser; the phone has notify.native.ts with the same exports.
import type { Data } from '../data/model.ts';

export type NotifyState = { morning: boolean; bedtime: boolean; weekly?: boolean; lastMorning?: string; lastWeek?: string; bedtimeAt?: string; bedtimeId?: string };
export const notifyAvailable = false;
const off: NotifyState = { morning: false, bedtime: false };
export const loadNotify = async () => {};
export const useNotify = () => off;
export const setMorning = async (_on: boolean) => false;
export const setBedtime = async (_on: boolean, _data: Data) => false;
export const setWeekly = async (_on: boolean) => false;
export const notifyAfterSync = async (_data: Data) => {};
