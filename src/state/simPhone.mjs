// A pretend phone and band for the tests of the store (updateByItself.test.mjs): the real store runs in node, over stand-ins of
// the phone's modules, a clock that jumps from timer to timer, and a band with two firmware banks that outlives the app.
import { registerHooks } from 'node:module';

import { zipSync } from 'fflate';

import { BANK_BASE, crc16, imageInfo, md5 } from '../crp/ota.ts';
import { frame } from '../crp/protocol.ts';
import { SimBand } from '../crp/sim.ts';

// ── The clock ──

const RealDate = Date;
const realImmediate = setImmediate;
let now = 0;
let timers = [];
let timerId = 1;
const add = (fn, ms, every, args) => { const t = { id: timerId++, at: now + Math.max(0, Number(ms) || 0), fn: () => fn(...args), every }; timers.push(t); return t.id; };
const drop = (id) => { timers = timers.filter((t) => t.id !== id); };
globalThis.setTimeout = (fn, ms, ...args) => add(fn, ms, 0, args);
globalThis.setInterval = (fn, ms, ...args) => add(fn, ms, Math.max(1, ms), args);
globalThis.clearTimeout = drop;
globalThis.clearInterval = drop;
globalThis.Date = class extends RealDate {
  constructor(...a) { super(...(a.length ? a : [now])); }
  static now() { return now; }
};
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => realImmediate(r)); };

/** Runs until `p` settles (or, given a number, for so many ms); a wait of over two hours is a hang. */
export async function run(p) {
  let ended = typeof p === 'number' ? null : false;
  let value, error;
  if (ended === false) p.then((v) => { value = v; ended = true; }, (e) => { error = e; ended = true; });
  const end = now + (ended === null ? p : 2 * 3_600_000);
  for (;;) {
    await settle();
    if (ended) { if (error) throw error; return value; }
    const next = timers.reduce((a, b) => (!a || b.at < a.at ? b : a), null);
    if (!next || next.at > end) {
      if (ended === null) { now = end; return undefined; }
      throw new Error('the store hangs');
    }
    now = Math.max(now, next.at);
    if (next.every) next.at = now + next.every;
    else drop(next.id);
    next.fn();
  }
}
export const setClock = (h, m = 0, day = 26) => { now = new RealDate(2026, 11, day, h, m).getTime(); };
/** Time passes while the system keeps the app frozen, as Android does off the screen; overdue timers run with the next `run`. */
export const later = async (minutes) => { now += minutes * 60_000; };

// ── The band ──

const MTU_PACKET_MS = 40;
/** An app image for `bank` as the build makes it, `version` readable at its start. */
function image(bank, version, size = 60_000) {
  const bin = new Uint8Array(size + 48);
  for (let i = 0; i < size; i++) bin[i] = i < version.length ? version.charCodeAt(i) : i === version.length ? 0 : (i * 31 + 7) & 0xff;
  const v = new DataView(bin.buffer);
  v.setUint16(size, 0x4744, true);
  v.setUint32(size + 4, size, true);
  v.setUint32(size + 8, bin.subarray(0, size).reduce((a, b) => (a + b) >>> 0, 0), true);
  v.setUint32(size + 12, BANK_BASE[bank], true);
  for (let i = 0; i < 12; i++) bin[size + 28 + i] = 'ble_app_band'.charCodeAt(i);
  return bin;
}

/** The band itself: it goes on whatever the app does. */
export function makeBand(over = {}) {
  return {
    banks: { A: 'MOOP-I7W3-0.7.14', B: 'MOY-I7W3-1.3.2' }, runs: 'A', battery: 80, awayUntil: 0, near: true,
    /** Faults to play: the link ends after so many packets, a switch is refused, a new firmware does not start. */
    dropAfter: null, refuses: false, broken: null,
    link: null, transfer: null,
    /** What happened to it, and what the phone asked it for: [firmware, group/command]. */
    history: [], asked: [],
    get firmware() { return this.banks[this.runs]; },
    restart(bank) {
      this.runs = bank;
      this.transfer = null;
      this.awayUntil = now + 8_000;
      this.history.push(`starts ${this.firmware}`);
      this.link?.disconnect();
      // three failed starts: back to the bank it knows
      if (this.firmware === this.broken) { this.runs = bank === 'A' ? 'B' : 'A'; this.awayUntil += 20_000; this.history.push(`gives up, starts ${this.firmware}`); }
    },
    ...over,
  };
}

class BandLinkSim extends SimBand {
  mtu = 247;
  constructor(band, handlers) {
    super(handlers);
    this.b = band;
    this.id = globalThis.sim.address;
    this.name = 'WOWME Vital';
    this.firmware = band.firmware;
    band.link = this;
  }
  get moop() { return this.firmware.startsWith('MOOP'); }
  async write(f) {
    const [g, c] = [f[4], f[5]];
    this.b.asked.push([this.firmware, `${g}/${c}`]);
    const p = f.subarray(6);
    const answer = (...payload) => { this.h.reply(frame(g, c, payload)); };
    const soon = (fn, ms = 20) => setTimeout(() => { if (this.b.link === this) fn(); }, ms);
    if (g === 3 && c === 6) return void soon(() => answer(this.b.battery, 0x6e, 0x0f));
    if (g === 0x20 && this.moop && c === 8) return void soon(() => answer(0, 1, 0, 1));
    if (g === 0x20) return;
    if (g !== 4) return super.write(f);
    const b = this.b;
    const other = b.runs === 'A' ? 'B' : 'A';
    if (c === 0) return void soon(() => answer(0, b.runs === 'A' ? 1 : 2));
    if (c === 1) {
      const ends = p.every((x) => x === 0xff);
      if (ends) { b.transfer = null; return; }
      if (p.every((x) => x === 0)) {
        const got = b.transfer ? Uint8Array.from(b.transfer.got) : null;
        if (!got || got.length !== b.transfer.total || imageInfo(got)?.load !== BANK_BASE[other]) { b.history.push('commit refused'); return; }
        b.banks[other] = String.fromCharCode(...got.subarray(0, got.indexOf(0)));
        return void soon(() => b.restart(other), 1_500);
      }
      b.transfer = { total: (p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3], got: [], packets: 0 };
      b.banks[other] = 'half written';
      return void soon(() => answer(0, 0));
    }
    if (!this.moop) return;
    if (c === 0x10) { const v = b.banks[other]; return void soon(() => answer(v === 'half written' ? 0 : 1, ...Buffer.from(v))); }
    if (c === 0x11) {
      if (b.refuses) return void soon(() => answer(2));
      return void soon(() => { answer(0); soon(() => b.restart(other), 500); });
    }
    if (c === 0x12) return void soon(() => answer(1));
  }
  async writeData(bytes) {
    const b = this.b;
    const t = b.transfer;
    if (!t || b.link !== this) throw new Error('The band is not connected.');
    t.got.push(...bytes);
    t.packets++;
    setTimeout(() => {
      if (b.link !== this || b.transfer !== t) return;
      if (b.dropAfter !== null && t.packets >= b.dropAfter) { b.dropAfter = null; b.transfer = null; b.awayUntil = now + (b.dropFor ?? 5_000); this.disconnect(); return; }
      if (t.got.length < t.total) return this.h.reply(frame(4, 1, [t.packets >> 8, t.packets & 0xff]));
      const crc = crc16(Uint8Array.from(t.got));
      this.h.reply(frame(4, 1, [0xff, 0xff, crc >> 8, crc & 0xff]));
    }, MTU_PACKET_MS);
  }
  async readBattery() { return this.b.battery; }
  disconnect() { if (this.b.link === this) this.b.link = null; super.disconnect(); }
}

// ── The servers ──

/** The firmware server with `version`; `auto`: it may go in by itself; `damaged`: its zip does not fit its checksum. */
export function serve(version, { auto = true, damaged = false } = {}) {
  const zip = zipSync({ [`${version}_gr-A.bin`]: image('A', version), [`${version}_gr-B.bin`]: image('B', version) }, { level: 0 });
  Object.assign(globalThis.sim, {
    feed: { I7W3: { version, file: `${version}.zip`, md5: damaged ? '0'.repeat(32) : md5(zip), size: zip.length, notes: { en: 'x' }, ...(auto ? { auto } : {}) } }, zip,
  });
}
const answer = (status, body) => ({
  ok: status < 400, status, json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
});
globalThis.fetch = async (url, options) => {
  const s = globalThis.sim;
  s.requests.push([url, options]);
  await new Promise((r) => setTimeout(r, 300));
  if (s.offline) throw new TypeError('Network request failed');
  if (url === 'https://moop-fw.kaln.cz/latest.json') return answer(200, s.feed);
  if (url.startsWith('https://moop-fw.kaln.cz/')) return answer(200, s.zip);
  if (url === 'https://data.example.com/') return answer(s.shareStatus ?? 200, { note: { at: now, text: 'Baterie drží.' } });
  throw new Error(`a request nobody expected: ${url}`);
};

// ── The phone ──

const STANDINS = {
  'react-native': `
    const s = globalThis.sim;
    export const Platform = { OS: 'android', Version: 34, select: (o) => o.android ?? o.default };
    export const AppState = { get currentState() { return s.screen; }, addEventListener(_, fn) { s.watchers.push(fn); return { remove() {} }; } };`,
  '@react-native-async-storage/async-storage': `
    const m = globalThis.sim.storage;
    export default {
      async getItem(k) { return m.get(k) ?? null; }, async setItem(k, v) { m.set(k, v); }, async removeItem(k) { m.delete(k); },
      async getAllKeys() { return [...m.keys()]; }, async multiGet(ks) { return ks.map((k) => [k, m.get(k) ?? null]); },
      async multiSet(ps) { for (const [k, v] of ps) m.set(k, v); }, async multiRemove(ks) { for (const k of ks) m.delete(k); },
    };`,
  'expo-constants': `export default { expoConfig: { version: 'test' } };`,
  'expo-keep-awake': `export const activateKeepAwakeAsync = async () => {}; export const deactivateKeepAwake = async () => {};`,
  'expo-haptics': `export const selectionAsync = async () => {}; export const notificationAsync = async () => {}; export const NotificationFeedbackType = {};`,
  'ble': `
    const s = globalThis.sim;
    export const BLE = 'native';
    export const available = async () => true;
    export const onTurnedOn = async () => {};
    export const bonded = async () => true;
    export const forget = async () => { s.forgotten++; };
    export const askPermission = async () => true;
    export const choose = async () => { throw new Error('no chooser'); };
    export const scan = async () => {};
    export const canRemember = () => true;
    export const known = async (id) => (id === s.address ? { id, name: 'WOWME Vital', rssi: 0 } : null);
    export const open = (_f, handlers, stop) => s.open(handlers, stop);`,
};
registerHooks({
  resolve(name, context, next) {
    if (name in STANDINS) return { url: `standin:${name}${new URL(context.parentURL).search}`, shortCircuit: true };
    if (/\/ble\/ble$/.test(name)) return { url: `standin:ble${new URL(context.parentURL).search}`, shortCircuit: true };
    const start = context.parentURL?.startsWith('file:') ? new URL(context.parentURL).search : '';
    if (!name.startsWith('.') || !start) return next(name, context);
    // extensionless: the variant for the web, which does nothing on a phone's behalf
    const file = /\.\w+$/.test(name) ? name : name === '../widget' ? '../widget/index.ts' : `${name}.ts`;
    const r = next(file, context);
    return { ...r, url: `${r.url.replace(/\?.*$/, '')}${start}` };
  },
  load(url, context, next) {
    const name = /^standin:([^?]*)/.exec(url)?.[1];
    return name ? { format: 'module', source: STANDINS[name], shortCircuit: true } : next(url, context);
  },
});

let starts = 0;
/** A new phone with nothing stored, next to `band`. */
export function newPhone(band) {
  timers = [];
  globalThis.sim = {
    address: 'C1:02:A3:04:B5:06', storage: new Map(), screen: 'background', watchers: [], requests: [], feed: {}, forgotten: 0, offline: false, band,
    async open(handlers, stop) {
      let stopped = false;
      void stop?.then(() => { stopped = true; });
      await new Promise((r) => setTimeout(r, 1_200));
      if (stopped) throw new Error('stopped');
      if (!this.band.near || now < this.band.awayUntil || this.band.link) throw new Error('connect: no answer');
      return new BandLinkSim(this.band, handlers);
    },
  };
  return globalThis.sim;
}
/** Starts the app anew over what the phone has stored; one that ran before is gone, with its connection. */
export async function startApp() {
  timers = [];
  const s = globalThis.sim;
  s.watchers = [];
  s.band.link?.disconnect();
  const at = `?run=${++starts}`;
  const store = await import(`./store.ts${at}`);
  return { ...store, auto: await import(`./autoUpdate.ts${at}`), share: await import(`./share.ts${at}`) };
}
/** The app comes to the screen, or leaves it. */
export function showApp(on) {
  const s = globalThis.sim;
  s.screen = on ? 'active' : 'background';
  for (const fn of s.watchers) fn(s.screen);
}
