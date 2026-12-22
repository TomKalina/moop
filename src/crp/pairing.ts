// Whether a fresh connection may talk to the band, and what to do when it may not (MOOP firmware from 0.7.0 answers only the
// phone it keeps, over an encrypted link). Kept apart from the store so that every way it can end is tested (link.test.mjs).
//
// The rule behind it: a pairing is dropped only when it is known not to fit. Dropping one that fits costs a press of the band's
// button, and until 0.5.52 a lost link or a phone that slept through the questions was enough for it.
import { isMoopFirmware } from '../data/firmware.ts';
import type { Band } from './band.ts';
import { cmd } from './extra.ts';
import { otaFrames } from './ota.ts';
import { frame } from './protocol.ts';

export type LinkVerdict =
  /** The band answers this phone. */
  | 'ready'
  /** The connection ended meanwhile. */
  | 'lost'
  /** The phone slept in the middle (an app that is not on screen gets no timers), so silence says nothing. */
  | 'slept'
  /** A live link, and not even the version came. */
  | 'silent'
  /** The band keeps a phone, this one keeps a pairing too, and the link did not become encrypted. */
  | 'locked'
  /** The phone keeps a pairing with a band that keeps no phone: it cannot fit. */
  | 'unfit'
  /** The band must be paired, and nobody is there to press its button. */
  | 'later'
  /** The pairing was tried and the band did not let this phone in. */
  | 'refused';

export type LinkOptions = {
  name: string;
  /** The firmware the band had last time: used when it does not answer. */
  firmware?: string;
  /** Whether somebody may be asked to press the band's button: the app is on screen, and they were not asked in vain just now. */
  attended: () => boolean;
  note: (text: string) => void;
  /** The screens ask for the press while it waits. */
  waiting: (on: boolean) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

export const isMoop = (firmware: string | undefined, name: string) => isMoopFirmware(firmware) || /^MOOP/i.test(name);

/** How long the phone gets to encrypt the link with the pairing it keeps; the band asks it to at once (firmware 0.7.4). */
const ENCRYPT_MS = 8_000;
/** A question that took this much longer than its time: the phone slept. */
const SLEPT_MS = 5_000;

export async function settleLink(b: Band, o: LinkOptions): Promise<LinkVerdict> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  let slept = false;
  const ask = async (f: Uint8Array, timeoutMs: number, tries: number) => {
    const from = now();
    const r = await b.ask(f, { timeoutMs, tries }).catch(() => null);
    if (!r && now() - from > timeoutMs * tries + SLEPT_MS) slept = true;
    return r;
  };
  const state = async (timeoutMs: number, tries: number) => {
    const e = (await ask(cmd.pairingState(), timeoutMs, tries))?.events.find((x) => x.type === 'pairing');
    return e?.type === 'pairing' ? e : null;
  };

  // what the band runs, asked first: right after an update the stored version is still the one before
  const v = (await ask(frame(3, 3), 2_000, 3))?.events.find((x) => x.type === 'firmware');
  if (!b.connected) return 'lost';
  // a band that told its version once tells it always (MOOP firmware to anyone); one never read may not know the question
  if (!v && (o.firmware || /^MOOP/i.test(o.name))) return slept ? 'slept' : 'silent';
  if (!isMoop(v?.type === 'firmware' ? v.version : undefined, v ? '' : o.name)) return 'ready';
  let s = await state(2_000, 2);
  if (!b.connected) return 'lost';
  // before 0.7.0 there is nothing to settle
  if (!s) return slept ? 'slept' : 'ready';

  // a new MOOP firmware answers any phone until one confirms it (else it goes back to the official one after 60 s): confirmed
  // before anything that takes time
  if (!s.needed) await ask(otaFrames.confirm(), 3_000, 1);
  if (!s.encrypted && (await b.transport?.bonded?.().catch(() => false))) {
    // the band says it keeps no phone: the pairing this one keeps is of another time. A band that answers anyway is read when
    // nobody is there to pair it anew
    if (s.bonded === false) return !b.connected ? 'lost' : !s.needed && !o.attended() ? 'ready' : 'unfit';
    // the phone encrypts by itself with the pairing it keeps, but not before the first questions. Where the band does not find
    // its keys, Android pairs anew by itself: the band buzzes for its button, and a pairing under way is waited for
    let anew = false;
    try {
      for (let until = now() + ENCRYPT_MS; !s.encrypted && b.connected && now() < until;) {
        if (s.waiting || (s.bonded === false && !anew)) {
          until = now() + ENCRYPT_MS;
          if (!anew) { anew = true; o.note('the phone pairs anew: waiting for the band\'s button'); o.waiting(true); }
        }
        await sleep(500);
        s = (await state(1_500, 1)) ?? s;
      }
    } finally {
      if (anew) o.waiting(false);
    }
    if (!b.connected) return 'lost';
    if (!s.encrypted) {
      if (slept) return 'slept';
      // nobody pressed: the band is not made to buzz again by the next try
      if (anew) return o.attended() ? 'refused' : 'later';
      // one that keeps a phone may keep this one, and the encryption failed only this time
      return 'locked';
    }
    o.note(anew ? 'paired anew' : 'encrypted with the pairing the phone keeps');
  }
  if (!b.connected) return 'lost';
  if (s.encrypted) return 'ready';
  if (!b.transport?.bond) return s.needed ? 'refused' : 'ready';
  // nobody on the other side of the screen: a band that answers anyway is read, the pairing waits for the owner
  if (!o.attended()) return s.needed ? 'later' : 'ready';

  o.note(s.needed ? 'the band asks to pair: waiting for its button' : 'pairing the band: waiting for its button');
  o.waiting(true);
  try {
    // a press that came late (after the band's 25 s) still opens 30 s in which the band lets a phone in at once: one more try
    for (let i = 0; i < 2 && b.connected; i++) {
      if (i) o.note('pairing: one more try');
      try {
        await Promise.race([b.transport.bond(), b.gone.then(() => { throw new Error('the connection ended'); })]);
        if ((await state(3_000, 2))?.encrypted) { o.note('paired'); return 'ready'; }
      } catch (e) {
        o.note(`pairing failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    o.waiting(false);
  }
  o.note('not paired');
  if (!b.connected) return s.needed ? 'refused' : 'lost';
  return s.needed ? 'refused' : 'ready';
}

/** Doubts about the phone's pairing with MOOP firmware at which it goes, and the next connection pairs anew. */
export const DOUBTS = 9;
/** Android's reasons of an end that speak of the range, not of the pairing: timeouts (8, 34, 147), never established (62), any (133). */
const RANGE = new Set([8, 34, 62, 133, 147]);

/**
 * How much a connection that came to nothing speaks against the phone's pairing. One that does not fit shows itself on the phone
 * in several ways: the band says it keeps no phone (known at once), or the link stays closed, answers nothing or drops as soon as
 * it is up. The last three happen with a good pairing as well, so they count only when they repeat, and an end that looks like
 * the edge of the range counts little.
 */
export const doubt = (v: LinkVerdict, status?: number) =>
  v === 'unfit' ? DOUBTS : v === 'silent' || v === 'locked' ? 3 : v === 'lost' ? (status !== undefined && RANGE.has(status) ? 1 : 3) : 0;
