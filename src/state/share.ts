// Sending the last week's data to a server of the owner's own, by itself after a read of the band: off until the owner pastes the
// server's address with its key. The key is in the system's keystore. The server may answer with a note, which is shown as plain
// text. What is sent is put together in the store (weekReport there).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { type Note, noteOf, parseShareAddress, shareDue } from '../data/share.ts';
import { getSecret, setSecret } from './secret';
import { busy, done } from './stall.ts';

export type ShareState = { on: boolean; busy: boolean; url?: string; lastAt?: number; note?: Note; error?: string };

const KEY = 'moop-share';
const SECRET = 'moop-share-key';
const TIMEOUT_MS = 30_000;
let state: ShareState = { on: false, busy: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<ShareState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
  const { on, url, lastAt, note } = state;
  void AsyncStorage.setItem(KEY, JSON.stringify({ on, url, lastAt, note })).catch(() => {});
};

export const loadShare = () =>
  AsyncStorage.getItem(KEY).then((v) => { if (v) { state = { ...state, ...JSON.parse(v), busy: false }; listeners.forEach((fn) => fn()); } }).catch(() => {});

export const useShare = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);

/** Whether the data goes out after this read. */
export const shareWanted = (now: number) => state.on && !state.busy && shareDue(state.lastAt, now);

/** Sends the text; the note in the answer, or an English text of what went wrong. */
async function post(url: string, key: string, text: string): Promise<{ note: Note | null } | { error: string }> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'text/plain; charset=utf-8' }, body: text, signal: stop.signal });
    if (!r.ok) return { error: 'The server did not take the data. Check the address.' };
    return { note: noteOf(await r.json().catch(() => null)) };
  } catch {
    return { error: 'The server could not be reached.' };
  } finally {
    clearTimeout(timer);
  }
}

async function send(url: string, key: string, text: string): Promise<boolean> {
  set({ busy: true, error: undefined });
  busy('sending the data');
  const at = Date.now();
  const r = await post(url, key, text).finally(() => done('sending the data'));
  if ('error' in r) { set({ busy: false, error: r.error }); return false; }
  set({ busy: false, lastAt: at, note: r.note ?? undefined });
  return true;
}

/** Turns it on with the pasted address, once the server has taken the data. */
export async function enableShare(address: string, text: () => string) {
  if (state.busy) return;
  const to = parseShareAddress(address);
  if (!to) { set({ error: 'This is not an address with a key.' }); return; }
  if (!(await send(to.url, to.key, text()))) return;
  await setSecret(SECRET, to.key);
  set({ on: true, url: to.url });
}

/** Sends now. */
export async function sendShare(text: () => string) {
  if (!state.on || state.busy || !state.url) return;
  const key = await getSecret(SECRET).catch(() => null);
  if (!key) { set({ on: false, error: 'The key is gone from this phone. Paste the address again.' }); return; }
  await send(state.url, key, text());
}

/** Stops sending and forgets the address, its key and the note. */
export async function forgetShare() {
  set({ on: false, url: undefined, lastAt: undefined, note: undefined, error: undefined });
  await setSecret(SECRET, '').catch(() => {});
}
