// Wallpaper colours exist only on Android 12 and newer (material.android.ts).
export type Material = Record<string, string>;
export const materialAvailable = false;
export const materialColors = (_dark: boolean): Material | null => null;
