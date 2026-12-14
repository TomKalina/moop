// Notifications to the band exist only on Android (forward.android.ts).
import type { GroupId } from '../notify/forward.ts';

export type ForwardState = { on: boolean; groups: GroupId[]; listener: boolean };
export const forwardAvailable = false;
const off: ForwardState = { on: false, groups: [], listener: false };
export const useForward = () => off;
export const loadForward = async () => {};
export const setForward = async (_on: boolean) => {};
export const setGroup = (_id: GroupId, _on: boolean) => {};
export const openListenerSettings = async () => {};
