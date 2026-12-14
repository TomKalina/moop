// Notifications to the band and the magic wand exist only on Android (forward.android.ts).
import type { GroupId } from '../notify/forward.ts';
import type { WandAction } from '../notify/wand.ts';

export type ForwardState = { on: boolean; groups: GroupId[]; listener: boolean; wand: boolean; actions: WandAction[]; hook: string };
export const forwardAvailable = false;
const off: ForwardState = { on: false, groups: [], listener: false, wand: false, actions: [], hook: '' };
export const useForward = () => off;
export const loadForward = async () => {};
export const setForward = async (_on: boolean) => {};
export const setGroup = (_id: GroupId, _on: boolean) => {};
export const openListenerSettings = async () => {};
export const setWand = async (_on: boolean) => {};
export const setWandAction = (_n: 1 | 2 | 3, _action: WandAction) => {};
export const setWandHook = (_hook: string) => {};
export const tryWand = async (_n: number) => {};
