// Whether a band's firmware is older than the newest official one known for its model. This asks no server: the newest versions
// come with each release of the app. The vendor's server is asked only on a tap (crp/vendorUpdate.ts), and only MOOP's own
// firmware may update by itself, where the owner allowed it (data/autoUpdate.ts). Pure.

/** The newest firmware known for each model code (the three letters after "MOY-"), and when it was last checked. */
export const NEWEST_FIRMWARE: Record<string, string> = { I7W: '1.3.2' };
export const CHECKED = '2026-12-18';

/** "MOY-I7W3-1.3.1" → model I7W, version 1.3.1; null for anything else. */
export function parseFirmware(text: string | undefined): { model: string; version: string } | null {
  const m = /^MOY-([A-Z0-9]{3})[A-Z0-9]*-(\d+(?:\.\d+)*)$/.exec(text?.trim() ?? '');
  return m ? { model: m[1], version: m[2] } : null;
}

/** MOOP's own firmware ("MOOP-I7W3-0.1.0") rather than the band maker's. */
export const isMoopFirmware = (text: string | undefined) => !!text && /^MOOP-[A-Z0-9]{3}\d-/.test(text);

/** The model and platform code of a firmware text, "I7W3" for "MOY-I7W3-1.3.1" and "MOOP-I7W3-0.1.0", or null. */
export function firmwareCode(text: string | undefined): string | null {
  const m = /^(?:MOY|MOOP)-([A-Z0-9]{3}\d)-/.exec(text ?? '');
  return m ? m[1] : null;
}

/** -1, 0 or 1 as `a` is older than, the same as, or newer than `b` (1.10 is newer than 1.9). */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** The newer firmware known for this band, or null when it has the newest known (or its model is not known). */
export function firmwareUpdate(firmware: string | undefined, newest: Record<string, string> = NEWEST_FIRMWARE): string | null {
  const f = parseFirmware(firmware);
  const latest = f ? newest[f.model] : undefined;
  return f && latest && compareVersions(f.version, latest) < 0 ? latest : null;
}
