// MOOP firmware from its own server (a Cloudflare Worker), asked when the owner taps "Look for MOOP firmware", and by itself only
// where they allowed updates by themselves (data/autoUpdate.ts). Its manifest names, per model code, the newest version, its zip,
// the zip's MD5, notes on what that build does and does not do yet and whether it may go in by itself (`auto`); the zip holds the
// image for each bank, as the vendor's. The app shows a disclaimer before it installs one (app/firmware.tsx).
import { firmwareCode, isMoopFirmware } from '../data/firmware.ts';
import type { Offer } from './vendorUpdate.ts';

export const FEED = 'https://moop-fw.kaln.cz';

type Get = (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'json' | 'arrayBuffer'>>;

/** The newest MOOP firmware for the band's model, its notes (by language), whether the band runs it already and whether it may be
 * installed by itself; null when the server has none for it. */
export async function findMoop(current: string, get: Get = fetch): Promise<{ offer: Offer; notes: Record<string, string>; installed: boolean; auto: boolean } | null> {
  const code = firmwareCode(current);
  if (!code) throw new Error('The band has not told its firmware version yet.');
  const r = await get(`${FEED}/latest.json`);
  if (!r.ok) throw new Error(`The MOOP firmware server answered ${r.status}.`);
  const o = ((await r.json()) as Record<string, Record<string, unknown> | undefined>)[code];
  if (!o) return null;
  const version = String(o.version ?? '');
  const file = String(o.file ?? '');
  const sum = String(o.md5 ?? '').toLowerCase();
  if (!isMoopFirmware(version) || firmwareCode(version) !== code || !/^[\w.-]+\.zip$/.test(file) || !/^[0-9a-f]{32}$/.test(sum)) {
    throw new Error('The MOOP firmware server gave an answer MOOP does not trust.');
  }
  const notes: Record<string, string> = {};
  if (o.notes && typeof o.notes === 'object') for (const [k, v] of Object.entries(o.notes)) if (typeof v === 'string') notes[k] = v.slice(0, 500);
  return { offer: { version, url: `${FEED}/${file}`, md5: sum, size: Number(o.size) || 0 }, notes, installed: version === current, auto: o.auto === true };
}

/** Whether unpacked zip files hold both banks' images of `version` (as the build names them: "<version>_gr-A.bin"). */
export const holdsVersion = (files: Record<string, Uint8Array>, version: string) =>
  ['A', 'B'].every((bank) => Object.keys(files).some((n) => n.replace(/^.*\//, '') === `${version}_gr-${bank}.bin`));
