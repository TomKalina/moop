// The parts of sending the week's data to the owner's own server (state/share.ts) that need no phone. Pure.

export type Note = { at: number; text: string };

/** Sent at most this often. */
const EVERY_MS = 3 * 3_600_000;
const NOTE_MAX = 2_000;

/** The address the owner pastes, "https://server/#key": where to send and the key; null for anything else, also without https. */
export function parseShareAddress(text: string): { url: string; key: string } | null {
  const m = /^(https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?(?:\/[\w./-]*)?)#([\w-]{20,200})$/i.exec(text.trim());
  return m ? { url: m[1].includes('/', 8) ? m[1] : `${m[1]}/`, key: m[2] } : null;
}

export const shareHost = (url: string) => url.replace(/^https:\/\//, '').replace(/\/.*$/, '');

/** Whether the last sending is long enough ago; one "in the future" (the phone's clock was moved) counts as none. */
export const shareDue = (lastAt: number | undefined, now: number) => lastAt === undefined || now < lastAt || now - lastAt >= EVERY_MS;

/** The note in the server's answer, as plain text of a limited length; null when there is none. */
export function noteOf(answer: unknown): Note | null {
  const n = (answer as { note?: unknown } | null)?.note as { at?: unknown; text?: unknown } | null | undefined;
  if (!n || typeof n.text !== 'string' || typeof n.at !== 'number' || !Number.isFinite(n.at) || !n.text.trim()) return null;
  return { at: n.at, text: n.text.trim().slice(0, NOTE_MAX) };
}

/** The text without the band's Bluetooth address: as Android writes it, and as bytes in the log's frames, either way round. */
export function withoutAddress(text: string, id: string | undefined): string {
  let out = text.replace(/\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, '…');
  const bytes = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(id ?? '') ? id!.split(':') : null;
  if (bytes) for (const b of [bytes, [...bytes].reverse()]) out = out.replace(new RegExp(b.join('[ :-]?'), 'gi'), '…');
  return out;
}
