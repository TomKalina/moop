// A firmware update over Bluetooth, the way the vendor's app does it for bands on a Goodix chip (the WOWME Vital and its
// sisters). The band keeps two banks, A and B, and runs one of them; the image built for the other one goes to fdd5 one packet
// at a time, each packet asked for by the band (4/1). At the end the band reports the CRC of what it received; only when it
// matches does the phone confirm, the band checks the image once more, switches to it and restarts. The running bank is never
// written, so a broken transfer leaves the band as it was. Pure: the Bluetooth is passed in, so the whole exchange runs in the
// tests against a simulated band.
import { frame } from './protocol.ts';

/** Where each bank's image runs from: an image is built for one of them and only fits there. */
export const BANK_BASE = { A: 0x01002000, B: 0x01066000 } as const;
export type Bank = keyof typeof BANK_BASE;
/** The name every app image of these bands carries in its image info; the band refuses others. */
const IMAGE_NAME = 'ble_app_band';
const INFO_LENGTH = 48;
/** The most the band waits between packets before it gives up is short: the phone answers every request at once. */
const REQUEST_TIMEOUT_MS = 20_000;

export type OtaEvent =
  /** 4/0: `bank` 1 when the band runs bank A, 2 when it runs B. */
  | { type: 'otaState'; active: number; bank: number }
  /** 4/1: the band asks for packet `index`. */
  | { type: 'otaRequest'; index: number }
  /** 4/1 after the last packet: the CRC of everything the band received. */
  | { type: 'otaEnd'; crc: number }
  /** 4/0x10, MOOP firmware only: whether the other bank holds an intact image, and its version text. */
  | { type: 'otaOther'; valid: boolean; version: string }
  /** 4/0x11, MOOP firmware only: 0 switched (the band restarts), 1 no intact image there, 2 the switch failed. */
  | { type: 'otaSwitch'; result: number }
  /** 4/0x12, MOOP firmware only: the firmware knows the phone talks to it, so it stays (1). */
  | { type: 'otaConfirmed'; ok: boolean }
  /**
   * 4/0x13, MOOP firmware only: whether it sleeps deeply between its work, and since 0.7.13 how that goes: failures, seconds since
   * its start, of them in deep sleep, and how often it woke. `reason`, `pc`: why the run before ended, and where.
   */
  | { type: 'power'; deep: boolean; fails: number | null; upS: number | null; deepS: number | null; wakes: number | null; reason: number; pc: number }
  /** 4/0x15, MOOP firmware from 0.7.14: its own note about how a run ended (0 the last one, then the failures), kept as it came. */
  | { type: 'runNote'; index: number; data: string };

const HEADER = 6;

/** The band's group 4 answers, or null for anything else. */
export function decodeOta(fr: Uint8Array): OtaEvent | null {
  if (fr.length < HEADER || fr[4] !== 4) return null;
  const p = fr.subarray(HEADER);
  if (fr[5] === 0 && p.length >= 2) return { type: 'otaState', active: p[0], bank: p[1] };
  if (fr[5] === 0x10 && p.length >= 1) return { type: 'otaOther', valid: p[0] === 1, version: String.fromCharCode(...p.subarray(1)) };
  if (fr[5] === 0x11 && p.length >= 1) return { type: 'otaSwitch', result: p[0] };
  if (fr[5] === 0x12 && p.length >= 1) return { type: 'otaConfirmed', ok: p[0] === 1 };
  if (fr[5] === 0x13 && p.length >= 15) {
    const word = (i: number) => (p[i] | (p[i + 1] << 8) | (p[i + 2] << 16) | (p[i + 3] << 24)) >>> 0;
    const u32 = (i: number) => (p.length >= 28 ? word(i) : null);
    return { type: 'power', deep: p[1] === 1, fails: p.length >= 28 ? p[15] : null, upS: u32(16), deepS: u32(20), wakes: u32(24), reason: p[0], pc: word(2) };
  }
  if (fr[5] === 0x15 && p.length >= 2) return { type: 'runNote', index: p[0], data: Array.from(p.subarray(1), (b) => b.toString(16).padStart(2, '0')).join('') };
  if (fr[5] !== 1) return null;
  if (p.length >= 4 && p[0] === 0xff && p[1] === 0xff) return { type: 'otaEnd', crc: (p[2] << 8) | p[3] };
  if (p.length >= 2) return { type: 'otaRequest', index: (p[0] << 8) | p[1] };
  return null;
}

export const otaFrames = {
  /** Which bank the band runs. */
  query: () => frame(4, 0),
  /** Start: the image length, big-endian. */
  start: (length: number) => frame(4, 1, [(length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff]),
  /** The CRC matched: the band checks the image, switches banks and restarts. */
  commit: () => frame(4, 1, [0, 0, 0, 0]),
  abort: () => frame(4, 1, [0xff, 0xff, 0xff, 0xff]),
  /** MOOP firmware: what the other bank holds. */
  other: () => frame(4, 0x10),
  /** MOOP firmware: start the other bank; "SW" so that no stray frame does it. */
  switchBank: () => frame(4, 0x11, [0x53, 0x57]),
  /** MOOP firmware: "this phone talks to you": a new MOOP firmware stays only once it has heard this. */
  confirm: () => frame(4, 0x12, [0x4f, 0x4b]),
  /** MOOP firmware: how it saves the battery. */
  power: () => frame(4, 0x13),
  /** MOOP firmware from 0.7.14: its note about how a run ended. */
  runNote: (index: number) => frame(4, 0x15, [index]),
};

/** CRC-16/CCITT (polynomial 0x1021) from the band's start value 0xFDDA, as the band computes it over what it received. */
export function crc16(bytes: Uint8Array, crc = 0xfdda): number {
  for (const b of bytes) {
    let x = (((crc >> 8) | (crc << 8)) & 0xffff) ^ b;
    x ^= (x & 0xff) >> 4;
    x ^= (x << 12) & 0xffff;
    x ^= ((x & 0xff) << 5) & 0xffff;
    crc = x;
  }
  return crc;
}

export type ImageInfo = { size: number; sum: number; load: number; name: string };

/** The image info the build tools put at the end of an app image (48 bytes from the mark 0x4744), or null. */
export function imageInfo(bin: Uint8Array): ImageInfo | null {
  const at = bin.length - INFO_LENGTH;
  if (at < 0) return null;
  const v = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  if (v.getUint16(at, true) !== 0x4744) return null;
  let name = '';
  for (let i = at + 28; i < at + 44 && bin[i]; i++) name += String.fromCharCode(bin[i]);
  return { size: v.getUint32(at + 4, true), sum: v.getUint32(at + 8, true), load: v.getUint32(at + 12, true), name };
}

/**
 * Why an image must not go to `bank`, or null when it may: it has to be an app image of these bands, built for that bank,
 * complete, and its byte sum has to match its own image info (the band checks the same before it switches).
 */
export function imageProblem(bin: Uint8Array, bank: Bank): string | null {
  const info = imageInfo(bin);
  if (!info || info.name !== IMAGE_NAME) return 'not a firmware image of this band';
  if (info.load !== BANK_BASE[bank]) return 'built for the other bank';
  if (info.size !== bin.length - INFO_LENGTH) return 'incomplete';
  let sum = 0;
  for (let i = 0; i < info.size; i++) sum = (sum + bin[i]) >>> 0;
  return sum === info.sum ? null : 'damaged (checksum)';
}

/** The bank an update goes to: the one the band does not run (its 4/0 answer: 1 A, 2 B). */
export const targetBank = (running: number): Bank | null => (running === 1 ? 'B' : running === 2 ? 'A' : null);

/** The image for `bank` among the files of the vendor's update (named …gr-A.bin and …gr-B.bin). */
export function imageFor(files: Readonly<Record<string, Uint8Array>>, bank: Bank): Uint8Array | null {
  const name = Object.keys(files).find((n) => new RegExp(`gr-${bank}\\.bin$`, 'i').test(n));
  return name ? files[name] : null;
}

/** The largest packet for an MTU: the ATT payload rounded down to whole words, at most 244 bytes. */
export const packetFor = (mtu: number) => Math.max(20, Math.min(244, Math.floor((mtu - 3) / 4) * 4));

export type OtaIo = {
  /** A command frame to fdd2. */
  send(frame: Uint8Array): Promise<void>;
  /** One packet to fdd5, as a single write. */
  writeData(bytes: Uint8Array): Promise<void>;
  /** The band's next group 4 answer, or null after `timeoutMs`. */
  next(timeoutMs: number): Promise<OtaEvent | null>;
};

export type OtaResult = { ok: true; bank: Bank } | { ok: false; error: string };

/**
 * The whole update: asks which bank runs, picks and checks the image for the other one, sends it packet by packet as the band
 * asks, and confirms only when the band's CRC matches. Any surprise aborts the transfer (the band then keeps running what it
 * ran). `onProgress` gets the bytes sent so far.
 */
export async function runOta(io: OtaIo, files: Readonly<Record<string, Uint8Array>>, packet: number, onProgress?: (sent: number, total: number) => void): Promise<OtaResult> {
  await io.send(otaFrames.query());
  const state = await io.next(5_000);
  if (state?.type !== 'otaState') return { ok: false, error: 'The band did not say which firmware bank it runs.' };
  const bank = targetBank(state.bank);
  if (!bank) return { ok: false, error: 'The band reported an unknown firmware bank.' };
  const image = imageFor(files, bank);
  if (!image) return { ok: false, error: `The update has no image for bank ${bank}.` };
  const problem = imageProblem(image, bank);
  if (problem) return { ok: false, error: `The image for bank ${bank} is ${problem}.` };
  const fail = async (error: string): Promise<OtaResult> => { await io.send(otaFrames.abort()).catch(() => {}); return { ok: false, error }; };
  await io.send(otaFrames.start(image.length));
  let offset = 0;
  for (;;) {
    const e = await io.next(REQUEST_TIMEOUT_MS);
    if (!e) return fail('The band stopped asking for data.');
    if (e.type === 'otaRequest') {
      // the band takes packets in the order they come; one out of step would shift everything after it
      if (offset >= image.length || e.index * packet !== offset) return fail(`The band asked for packet ${e.index} out of order.`);
      const chunk = image.subarray(offset, offset + packet);
      await io.writeData(chunk);
      offset += chunk.length;
      onProgress?.(offset, image.length);
    } else if (e.type === 'otaEnd') {
      if (offset < image.length) return fail('The band ended the transfer early.');
      if (e.crc !== crc16(image)) return fail('The band received a different image (CRC); nothing was changed.');
      await io.send(otaFrames.commit());
      return { ok: true, bank };
    }
  }
}

/** MD5 of some bytes as lower-case hex, to check a download against the checksum the vendor's server gives. */
export function md5(bytes: Uint8Array): string {
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const length = bytes.length;
  const padded = new Uint8Array((((length + 8) >> 6) + 1) << 6);
  padded.set(bytes);
  padded[length] = 0x80;
  const bits = length * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bits >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bits / 2 ** 32), true);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let off = 0; off < padded.length; off += 64) {
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const x = (a + f + K[i] + view.getUint32(off + g * 4, true)) >>> 0;
      const s = S[(i >> 4) * 4 + (i % 4)];
      a = d; d = c; c = b;
      b = (b + ((x << s) | (x >>> (32 - s)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map((w) => Array.from({ length: 4 }, (_, i) => ((w >>> (8 * i)) & 0xff).toString(16).padStart(2, '0')).join('')).join('');
}
