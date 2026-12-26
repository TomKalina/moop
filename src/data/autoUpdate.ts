// Whether MOOP firmware updates itself now, by what the owner allowed, what the band runs and what happened before. Pure; the
// store does it (updateByItself there) after a read in the background.
//
// An update goes by way of the official firmware (store installUpdate), so a band on the official firmware is one of three: an
// update cut short on the way (it goes on), a firmware the band itself gave up after failed starts (never that version again),
// or the owner's choice (left alone).
import { compareVersions, isMoopFirmware } from './firmware.ts';

export type AutoUpdate = {
  on: boolean;
  /** The MOOP firmware the band ran at the last read; gone once the owner chose the official firmware. */
  ran?: string;
  /** An update under way, also one started by hand: from the moment the band leaves its firmware until it is read again.
   * `sent`: the band has the whole new firmware and starts it. */
  started?: { version: string; sent?: boolean };
  /** The version the band gave up. */
  bad?: string;
  /** How often MOOP tried a version by itself. */
  tries?: { version: string; n: number };
  /** The newer version that waits for the battery, for the firmware screen. */
  waits?: string;
  /** The last one that MOOP installed by itself. */
  last?: { version: string; at: number };
  /** When the server had nothing to install. */
  lookedAt?: number;
  /** What to tell the owner when the app is next on screen (an English text). */
  tell?: string;
};

export const TRIES = 3;
/** The band buzzes and measures nothing for a few minutes, so not at night. */
const DAY = { from: 9, to: 21 };
const LOOK_MS = 6 * 3_600_000;
/** From this heart rate on in the last 20 minutes it may be a training, which the band's restart would cut. */
const EFFORT_BPM = 100;

export const TOLD = {
  done: 'New MOOP firmware was installed on the band by itself.',
  failed: 'New MOOP firmware could not be installed by itself. Install it by hand: Band → Firmware update.',
  gaveUp: 'The new MOOP firmware did not start properly, so the band went back to the official one. MOOP will not install that version again by itself, only a newer one.',
};

const number = (version: string) => version.slice(version.lastIndexOf('-') + 1);
const newer = (a: string, b: string) => compareVersions(number(a), number(b)) > 0;

/** The owner's switch. Off forgets everything but the last update; on starts from the firmware the band runs. */
export const turned = (a: AutoUpdate, on: boolean, firmware: string | undefined): AutoUpdate =>
  ({ on, last: a.last, ...(on && isMoopFirmware(firmware) ? { ran: firmware } : {}) });

/** What the firmware read from the band says about the updates before; called after every read. */
export function seen(a: AutoUpdate, firmware: string | undefined, now: number): AutoUpdate {
  if (!a.on || !firmware) return a;
  if (isMoopFirmware(firmware)) {
    const byItself = a.started?.version === firmware && a.tries?.version === firmware;
    if (a.ran === firmware && !a.started) return a;
    // an older one put back by hand: the owner does not want the one before
    const putBack = !!a.ran && newer(a.ran, firmware);
    return {
      ...a, ran: firmware, started: undefined, waits: undefined, bad: putBack ? a.ran : a.bad === firmware ? undefined : a.bad,
      ...(byItself ? { last: { version: firmware, at: now }, tries: undefined, tell: TOLD.done } : {}),
    };
  }
  const gaveUp = a.started ? (a.started.sent ? a.started.version : undefined) : a.ran;
  return gaveUp ? { ...a, ran: undefined, started: undefined, waits: undefined, bad: gaveUp, tell: TOLD.gaveUp } : a;
}

/** The band is on the official firmware only on the way to a new one: what it holds now is not the owner's last days. */
export const cutShort = (a: AutoUpdate, firmware: string | undefined) => a.on && !!a.started && !a.started.sent && !!firmware && !isMoopFirmware(firmware);

/** Whether the server is worth asking now: by day every few hours, for an update cut short at once. */
export function looks(a: AutoUpdate, firmware: string | undefined, now: number): boolean {
  if (cutShort(a, firmware)) return true;
  const hour = new Date(now).getHours();
  return a.on && !!firmware && hour >= DAY.from && hour < DAY.to && (isMoopFirmware(firmware) || !!a.bad)
    && (a.lookedAt === undefined || now < a.lookedAt || now - a.lookedAt >= LOOK_MS);
}

/** What to do with the version the server has. `least`: the battery it takes; `free`: no workout and no effort now. */
export function decide(a: AutoUpdate, firmware: string, offer: { version: string; auto: boolean }, band: { battery?: number; least: number; free: boolean }): 'install' | 'charge' | 'wait' | 'no' {
  if (!offer.auto) return 'no';
  if (isMoopFirmware(firmware) && !newer(offer.version, firmware)) return 'no';
  if (a.bad && !newer(offer.version, a.bad)) return 'no';
  if (a.tries?.version === offer.version && a.tries.n >= TRIES) return 'no';
  if (!band.free) return 'wait';
  return band.battery === undefined || band.battery < band.least ? 'charge' : 'install';
}

/** No raised heart rate in the last 20 minutes; `hr`: the day's 5-minute values, 0 where there is none. */
export function calm(hr: number[] | undefined, now: number): boolean {
  const d = new Date(now);
  const slot = d.getHours() * 12 + Math.floor(d.getMinutes() / 5);
  return !(hr ?? []).slice(Math.max(0, slot - 4), slot + 1).some((v) => v >= EFFORT_BPM);
}

/** MOOP starts an update by itself. */
export const tried = (a: AutoUpdate, version: string): AutoUpdate =>
  ({ ...a, waits: undefined, tries: { version, n: a.tries?.version === version ? a.tries.n + 1 : 1 } });

/** The band leaves its firmware for `version`, or (`sent`) has all of it and starts it. */
export const underWay = (a: AutoUpdate, version: string, sent = false): AutoUpdate =>
  (a.on ? { ...a, started: sent ? { version, sent } : { version } } : a);

/** MOOP's own update did not go through. The last try ends it: the band stays with the firmware it has. One that ended before it
 * touched the band is no try, and a firmware the band starts now is judged at the next read (seen). */
export const failed = (a: AutoUpdate, version: string): AutoUpdate =>
  (a.started?.sent || a.tries?.version !== version || a.tries.n < TRIES ? a : givenUp(a));

/** No more of an update that cannot go on. */
export const givenUp = (a: AutoUpdate): AutoUpdate => ({ ...a, ran: undefined, started: undefined, waits: undefined, tell: TOLD.failed });

/** The owner chose the official firmware: nothing goes on and nothing counts as given up. */
export const chosenOfficial = (a: AutoUpdate): AutoUpdate => ({ ...a, ran: undefined, started: undefined, bad: undefined, waits: undefined });
