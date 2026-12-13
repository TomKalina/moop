// The colours of the owner's wallpaper (Material You, Android 12 and newer), for the "From the wallpaper" scheme. Other systems
// have material.ts, which has none.
import { getMaterialColors, isDynamicColorAvailable } from '@expo/ui/jetpack-compose';

export type Material = ReturnType<typeof getMaterialColors>;

export const materialAvailable = isDynamicColorAvailable;

/** The wallpaper's palette for a light or dark screen, or null where the phone has none. */
export function materialColors(dark: boolean): Material | null {
  if (!isDynamicColorAvailable) return null;
  try { return getMaterialColors({ scheme: dark ? 'dark' : 'light' }); } catch { return null; }
}
