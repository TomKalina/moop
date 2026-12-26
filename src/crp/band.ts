// One connected band: the queue of commands and the replies as events. The Bluetooth itself is a Transport (ble/web.ts in the
// browser, crp/sim.ts for the demo and the tests).
//
// Da Halo fires its commands without waiting for the answers. The Vital then drops some (log of 8. 12. 2026: 25 commands in 3 s,
// stress and sleep never answered), so this queue asks one question at a time and waits for its reply or a timeout.
import { type BandEvent, decodeAll, decodeRealtimeHr } from './extra.ts';
import { type OtaEvent, type OtaIo, packetFor } from './ota.ts';
import { decodeSteps, FrameAssembler, toHex } from './protocol.ts';

export type TransportHandlers = {
  /** A notification of fdd3 (framed replies, maybe in parts). */
  reply(bytes: Uint8Array): void;
  /** fdd1: the live steps. */
  steps(bytes: Uint8Array): void;
  /** 2a19: battery percent. */
  battery(percent: number): void;
  /** 2a37: live heart rate. */
  heartRate(bytes: Uint8Array): void;
  /** `status`: Android's reason of the end, where it gives one. */
  disconnected(status?: number): void;
};

/** The connection came up and ended before it could be used. */
export class LinkLost extends Error {
  readonly status?: number;
  constructor(status?: number) {
    super(`The connection ended${status === undefined ? '' : ` (${status})`}.`);
    this.status = status;
  }
}

export interface Transport {
  readonly id: string;
  readonly name: string;
  /** Writes one command frame to fdd2. */
  write(frame: Uint8Array): Promise<void>;
  readBattery(): Promise<number | null>;
  readSteps(): Promise<Uint8Array | null>;
  /** The standard Device Information service (180a), characteristic → bytes; empty where the browser or band gives none. */
  readDeviceInfo?(): Promise<Record<string, Uint8Array>>;
  /** One firmware packet to fdd5, as a single write without response; missing where the band or the browser cannot take one. */
  writeData?(bytes: Uint8Array): Promise<void>;
  /** The negotiated ATT MTU, when known. */
  readonly mtu?: number;
  /** Pairs the phone with the band (MOOP firmware from 0.7.0 answers only the phone it keeps); missing where the platform pairs
   * by itself. Resolves once paired. */
  bond?(): Promise<void>;
  /** Whether the phone keeps a pairing with this band (Android). */
  bonded?(): Promise<boolean>;
  disconnect(): void;
}

export type LogLine = { at: number; dir: 'out' | 'in' | 'note'; text: string };
export type Reply = { frame: Uint8Array; events: BandEvent[] };
type Match = number[] | ((frame: Uint8Array) => boolean);

/** The recorded minutes and the recordings (MOOP firmware) come in dozens of frames, which would push everything else out of the log. */
const unlogged = (frame: Uint8Array) => frame[4] === 0x20 && (frame[5] === 1 || frame[5] === 4);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class Band {
  private assembler = new FrameAssembler();
  private chain: Promise<unknown> = Promise.resolve();
  private waiting: { group: number; cmd: number; match?: Match; done: (r: Reply | null) => void } | null = null;
  private listeners = new Set<(events: BandEvent[], frame: Uint8Array | null) => void>();
  private closed = false;
  private markGone: () => void = () => {};
  /** Resolves when the connection is over: whatever waits for the band (a pairing, a question) can end with it. */
  readonly gone = new Promise<void>((r) => { this.markGone = r; });
  /** Why it ended, where the phone says. */
  goneStatus?: number;
  /** Questions in a row without an answer: a link that only looks alive. */
  silent = 0;
  /** The pause Da Halo's SDK keeps between two frames. */
  gapMs = 60;
  /** The clock that dates the band's day-relative history ("today", "2 days ago"); tests set a fixed one. */
  now = () => new Date();
  transport: Transport | null = null;
  log: (l: LogLine) => void = () => {};
  onClosed: () => void = () => {};

  /** The handlers a transport calls; give them to the transport before it subscribes. */
  readonly handlers: TransportHandlers = {
    reply: (bytes) => {
      const f = this.assembler.append(bytes);
      if (!f) return;
      const events = decodeAll(f, this.now());
      this.silent = 0;
      if (!unlogged(f)) this.log({ at: Date.now(), dir: 'in', text: `${f[4]}/${f[5]} ${toHex(f)}` });
      const w = this.waiting;
      if (w && f[4] === w.group && f[5] === w.cmd && matches(w.match, f)) {
        this.waiting = null;
        w.done({ frame: f, events });
      }
      this.emit(events, f);
    },
    steps: (bytes) => this.emit(decodeSteps(bytes), null),
    battery: (percent) => this.emit([{ type: 'battery', percent, mv: null }], null),
    heartRate: (bytes) => this.emit(decodeRealtimeHr(bytes), null),
    disconnected: (status) => {
      if (this.closed) return;
      this.closed = true;
      this.goneStatus = status;
      // the question under way ends now, not after its time
      const w = this.waiting;
      this.waiting = null;
      w?.done(null);
      this.markGone();
      this.onClosed();
    },
  };

  get connected() { return !!this.transport && !this.closed; }

  /** Every decoded event: the replies to questions and what the band sends by itself. */
  subscribe(fn: (events: BandEvent[], frame: Uint8Array | null) => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit(events: BandEvent[], frame: Uint8Array | null) {
    if (events.length) this.listeners.forEach((fn) => fn(events, frame));
  }

  private run<T>(job: () => Promise<T>): Promise<T> {
    const next = this.chain.then(job, job);
    this.chain = next.catch(() => {});
    return next;
  }

  /**
   * A question: the frame is written and the reply with the same group and command (and, with `match`, the same first payload
   * bytes) is awaited for `timeoutMs`; asked `tries` times, then null.
   */
  ask(frame: Uint8Array, opts: { match?: Match; timeoutMs?: number; tries?: number } = {}): Promise<Reply | null> {
    const { match, timeoutMs = 3_000, tries = 2 } = opts;
    return this.run(async () => {
      for (let i = 0; i < tries && this.connected; i++) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const reply = new Promise<Reply | null>((resolve) => {
          this.waiting = { group: frame[4], cmd: frame[5], match, done: resolve };
          timer = setTimeout(() => resolve(null), timeoutMs);
        });
        if (!unlogged(frame)) this.log({ at: Date.now(), dir: 'out', text: `${frame[4]}/${frame[5]} ${toHex(frame)}` });
        await this.transport!.write(frame);
        const r = await reply;
        clearTimeout(timer);
        this.waiting = null;
        if (this.gapMs) await sleep(this.gapMs);
        if (r) return r;
        if (!this.connected) break;
        this.silent++;
        this.log({ at: Date.now(), dir: 'note', text: `no reply ${frame[4]}/${frame[5]}` });
      }
      return null;
    });
  }

  /** A command without an awaited reply (a setting). */
  tell(frame: Uint8Array): Promise<void> {
    return this.run(async () => {
      if (!this.connected) throw new Error('not connected');
      this.log({ at: Date.now(), dir: 'out', text: `${frame[4]}/${frame[5]} ${toHex(frame)}` });
      await this.transport!.write(frame);
      if (this.gapMs) await sleep(this.gapMs * 2);
    });
  }

  /** Whether this connection can take a firmware update. */
  get canUpdate() { return this.connected && !!this.transport?.writeData; }

  /**
   * The Bluetooth side of a firmware update (crp/ota.ts → runOta). It holds the queue while it runs, so no question of a sync
   * gets between its frames; the band's group 4 answers come to `next` in order.
   */
  update<T>(job: (io: OtaIo, packet: number) => Promise<T>): Promise<T> {
    return this.run(async () => {
      const t = this.transport;
      if (!this.connected || !t?.writeData) throw new Error('This connection cannot update the band.');
      const queue: OtaEvent[] = [];
      let wake: (() => void) | null = null;
      const off = this.subscribe((events) => {
        for (const e of events) if (e.type === 'otaState' || e.type === 'otaRequest' || e.type === 'otaEnd') queue.push(e);
        wake?.();
      });
      const io: OtaIo = {
        send: async (fr) => {
          if (!this.connected) throw new Error('The band disconnected.');
          this.log({ at: Date.now(), dir: 'out', text: `${fr[4]}/${fr[5]} ${toHex(fr)}` });
          await t.write(fr);
        },
        writeData: async (bytes) => {
          if (!this.connected) throw new Error('The band disconnected.');
          await t.writeData!(bytes);
        },
        // a disconnect ends the wait at once instead of after the timeout
        next: (timeoutMs) => new Promise<OtaEvent | null>((resolve) => {
          const end = (e: OtaEvent | null) => { clearTimeout(timer); clearInterval(watch); wake = null; resolve(e); };
          const timer = setTimeout(() => end(null), timeoutMs);
          const watch = setInterval(() => { if (!this.connected) end(null); }, 500);
          if (queue.length) end(queue.shift()!);
          else wake = () => { if (queue.length) end(queue.shift()!); };
        }),
      };
      try {
        return await job(io, packetFor(t.mtu ?? 23));
      } finally {
        off();
      }
    });
  }

  /** The live steps and the battery read from their characteristics (not framed). */
  async readDirect(): Promise<void> {
    await this.run(async () => {
      if (!this.connected) return;
      const steps = await this.transport!.readSteps().catch(() => null);
      if (steps) this.emit(decodeSteps(steps), null);
      const battery = await this.transport!.readBattery().catch(() => null);
      if (battery !== null) this.emit([{ type: 'battery', percent: battery, mv: null }], null);
    });
  }

  disconnect() {
    this.transport?.disconnect();
  }
}

function matches(match: Match | undefined, f: Uint8Array) {
  if (!match) return true;
  if (typeof match === 'function') return match(f);
  return match.every((b, i) => f[6 + i] === b);
}
