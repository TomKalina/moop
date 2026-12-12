// Home screen widgets exist only on Android (index.android.tsx); elsewhere these do nothing.
import type { Data } from '../data/model.ts';

export const widgetAvailable = false;
export const registerWidget = () => {};
export const updateWidget = async (_data: Data) => {};
export const pinWidget = async () => false;
