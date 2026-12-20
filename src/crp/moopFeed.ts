// MOOP firmware from the owner's own server (a Cloudflare Worker), asked only when the owner taps "Look for MOOP firmware" and
// only with the key the owner set (a link with the key sets it): without the key the server answers nothing. Its manifest
// names, per model code, the newest version, its zip and the zip's MD5; the zip holds the image for each bank, as the vendor's.
import { firmwareCode, isMoopFirmware } from '../data/firmware.ts';
import type { Offer } from './vendorUpdate.ts';

export const FEED = 'https://moop-fw.kaln.cz';

type Get = (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'json' | 'arrayBuffer'>>;

/** Requests that carry the key, for the manifest and the zip. */
export const feedGet = (key: string): Get => (url) => fetch(url, { headers: { Authorization: `Bearer ${key}` } });

/** The newest MOOP firmware for the band's model, and whether the band runs it already; null when the server has none for it. */
export async function findMoop(current: string, get: Get): Promise<{ offer: Offer; installed: boolean } | null> {
  const code = firmwareCode(current);
  if (!code) throw new Error('The band has not told its firmware version yet.');
  const r = await get(`${FEED}/latest.json`);
  // the server answers a wrong key as it answers an unknown address
  if (r.status === 404) throw new Error('The MOOP firmware server did not accept the key.');
  if (!r.ok) throw new Error(`The MOOP firmware server answered ${r.status}.`);
  const o = ((await r.json()) as Record<string, Record<string, unknown> | undefined>)[code];
  if (!o) return null;
  const version = String(o.version ?? '');
  const file = String(o.file ?? '');
  const sum = String(o.md5 ?? '').toLowerCase();
  if (!isMoopFirmware(version) || firmwareCode(version) !== code || !/^[\w.-]+\.zip$/.test(file) || !/^[0-9a-f]{32}$/.test(sum)) {
    throw new Error('The MOOP firmware server gave an answer MOOP does not trust.');
  }
  return { offer: { version, url: `${FEED}/${file}`, md5: sum, size: Number(o.size) || 0 }, installed: version === current };
}

/** Whether unpacked zip files hold both banks' images of `version` (as the build names them: "<version>_gr-A.bin"). */
export const holdsVersion = (files: Record<string, Uint8Array>, version: string) =>
  ['A', 'B'].every((bank) => Object.keys(files).some((n) => n.replace(/^.*\//, '') === `${version}_gr-${bank}.bin`));
