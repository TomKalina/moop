// The vendor's firmware server, asked only when the owner taps "Look for an update" or "Update". The question carries the
// band's model and firmware version and a placeholder in place of the band's address (the server answers the same for any
// address); the answer names a zip on the vendor's own download server and its MD5. The zip holds the image for each bank.
import { unzipSync } from 'fflate';

import { compareVersions, parseFirmware } from '../data/firmware.ts';
import { md5 } from './ota.ts';

const API = 'https://api.moyoung.com/v2/upgrade/factory';
/** A locally administered placeholder: no band has it, and the server needs only some address in this form. */
const ANY_ADDRESS = '02:00:00:00:00:00';
/** Downloads only from the vendor's own servers. */
const VENDOR = /^https:\/\/[a-z0-9-]+\.moyoung\.com\//i;
/** A firmware zip is about half a megabyte; anything far larger is not one. */
const MAX_BYTES = 8 * 1024 * 1024;

export type Offer = { version: string; url: string; md5: string; size: number };
type Get = (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'json' | 'arrayBuffer'>>;

/** The newer firmware the vendor offers for a band on `current` ("MOY-I7W3-1.3.1"), or null when it is the newest. */
export async function findUpdate(current: string, get: Get = fetch): Promise<Offer | null> {
  const cur = parseFirmware(current);
  if (!cur) throw new Error('The band has not told its firmware version yet.');
  const r = await get(`${API}?version=${encodeURIComponent(current)}&mac=${encodeURIComponent(ANY_ADDRESS)}`);
  if (!r.ok) throw new Error(`The vendor's server answered ${r.status}.`);
  const o = (await r.json()) as Record<string, unknown>;
  // 300012: "Currently the latest version"
  if (o.code !== 0) return null;
  const version = String(o.version ?? '');
  const url = String(o.url ?? o.path ?? '');
  const sum = String(o.md5 ?? '').toLowerCase();
  const next = parseFirmware(version);
  if (!next || next.model !== cur.model || compareVersions(next.version, cur.version) <= 0) return null;
  if (!VENDOR.test(url) || !/^[0-9a-f]{32}$/.test(sum)) throw new Error('The vendor\'s server gave an answer MOOP does not trust.');
  return { version, url, md5: sum, size: Number(o.size) || 0 };
}

/** The offer's zip, checked against its MD5 and unpacked: file name → bytes. Nothing reaches the band from a damaged one. */
export async function downloadUpdate(offer: Offer, get: Get = fetch): Promise<Record<string, Uint8Array>> {
  const r = await get(offer.url);
  if (!r.ok) throw new Error(`The download failed (${r.status}).`);
  const zip = new Uint8Array(await r.arrayBuffer());
  if (zip.length > MAX_BYTES || md5(zip) !== offer.md5) throw new Error('The download is damaged (MD5 does not match); nothing was sent to the band.');
  return unzipSync(zip);
}
