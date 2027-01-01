// Turns what MOOP keeps of the band into Intervals.icu wellness entries, and decides which values may be written. Pure (the
// network is passed in), so the tests run it under node.
import { addDays, type Data, dayKey } from '../data/model.ts';
import { duringSleep, scoreOfDay, sleepOf, stageMinutes, summarize } from '../data/scores.ts';

/** No HRV: Intervals' field is RMSSD, and the band's value is not one (see health/records.ts). */
export const FIELDS = ['steps', 'restingHR', 'avgSleepingHR', 'sleepSecs', 'sleepScore', 'spO2'] as const;
export type Field = (typeof FIELDS)[number];
export type Wellness = { id: string } & Partial<Record<Field, number>>;
/** What MOOP wrote last, per day: a value on the server that still equals it is MOOP's own and may be brought up to date. */
export type Sent = Record<string, Partial<Record<Field, number>>>;
export type ServerDay = { id: string; locked?: boolean | null } & Partial<Record<Field, number | null>>;

const API = 'https://intervals.icu/api/v1/athlete/0';
const TIMEOUT = 20_000;

/** One entry per day read from the band, oldest first; only fields with a real value. */
export function wellnessEntries(data: Data, now: number, days = 7): Wellness[] {
  const today = dayKey(now);
  const out: Wellness[] = [];
  for (let n = days - 1; n >= 0; n--) {
    const id = addDays(today, -n);
    const day = data.days[id];
    if (!day?.syncedAt) continue;
    const s = summarize(data, day, today);
    const { night } = sleepOf(data, id);
    const e: Wellness = { id };
    const put = (field: Field, v: number | null | undefined) => { if (v && Number.isFinite(v) && v > 0) e[field] = Math.round(v); };
    put('steps', s.steps);
    // the resting heart rate comes from the night; without one it would only be a low moment of the day
    if (night) {
      put('restingHR', s.restingHr);
      put('avgSleepingHR', duringSleep(data, night, 'hr'));
      put('sleepSecs', stageMinutes(night).asleep * 60);
      put('sleepScore', scoreOfDay(data, id)?.score);
      const spo2 = duringSleep(data, night, 'spo2');
      if (spo2 && spo2 >= 70 && spo2 <= 100) put('spO2', spo2);
    }
    if (Object.keys(e).length > 1) out.push(e);
  }
  return out;
}

/** Only what may be written: empty fields, MOOP's own earlier values, and steps that have grown. Locked days stay as they are. */
export function toWrite(entries: readonly Wellness[], server: readonly ServerDay[], sent: Sent): Wellness[] {
  const byDay = new Map(server.map((d) => [d.id, d]));
  return entries.flatMap((e) => {
    const there = byDay.get(e.id);
    if (there?.locked) return [];
    const w: Wellness = { id: e.id };
    for (const f of FIELDS) {
      const v = e[f];
      if (v === undefined) continue;
      const old = there?.[f];
      if (old === v) continue;
      const free = old === undefined || old === null || old === -1 || old === 0;
      if (free || old === sent[e.id]?.[f] || (f === 'steps' && v > old)) w[f] = v;
    }
    return Object.keys(w).length > 1 ? [w] : [];
  });
}

/** Remembers what was written, for the last 30 days only. */
export function remember(sent: Sent, written: readonly Wellness[], now: number): Sent {
  const from = addDays(dayKey(now), -30);
  const out: Sent = Object.fromEntries(Object.entries(sent).filter(([day]) => day >= from));
  for (const { id, ...values } of written) out[id] = { ...out[id], ...values };
  return out;
}

/** An error the owner can act on; the text is a key of the translations. Never holds the key. */
export class IntervalsError extends Error {}

const problem = (status: number) => new IntervalsError(
  status === 401 || status === 403 ? 'Intervals.icu did not accept the key. Copy it again from Settings → Developer Settings.'
    : status === 429 ? 'Intervals.icu asks to wait a little. MOOP tries again after the next read.'
      : 'Intervals.icu did not take the data. MOOP tries again after the next read.');

async function call(fetcher: typeof fetch, key: string, path: string, body?: unknown): Promise<unknown> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  try {
    const r = await fetcher(`${API}${path}`, {
      method: body ? 'PUT' : 'GET',
      headers: { Authorization: `Basic ${btoa(`API_KEY:${key}`)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: stop.signal,
    });
    if (!r.ok) throw problem(r.status);
    return body ? null : await r.json();
  } catch (e) {
    if (e instanceof IntervalsError) throw e;
    throw new IntervalsError('Intervals.icu cannot be reached. MOOP tries again after the next read.');
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the days from Intervals.icu, writes what may be written and returns it. */
export async function upload(data: Data, now: number, key: string, sent: Sent, fetcher: typeof fetch = fetch): Promise<Wellness[]> {
  // a key with other characters was not copied whole, and btoa would refuse it
  if (!/^[\x21-\x7e]+$/.test(key)) throw problem(401);
  const entries = wellnessEntries(data, now);
  // also without data: this is how a new key is tested
  const oldest = entries[0]?.id ?? dayKey(now);
  const server = await call(fetcher, key, `/wellness?oldest=${oldest}&newest=${dayKey(now)}`);
  if (!Array.isArray(server)) throw problem(0);
  const out = toWrite(entries, server as ServerDay[], sent);
  if (out.length) await call(fetcher, key, '/wellness-bulk', out);
  return out;
}
