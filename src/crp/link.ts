// The connection with the band kept up: opens it, settles the pairing (pairing.ts), opens it again when it ends, and gives up
// neither quietly nor for good while the app is on screen. The Bluetooth and the store are handed in, so every way it can fail is
// tested (link.test.mjs).
//
// What went wrong before it (the owner's band, 22. 12. 2026): a link that dropped while the pairing was being settled was kept as
// connected, and only killing the app helped; a read in the background left its attempt open, and the band, which holds one
// connection, was not found by anyone; three failures ended all trying.
import { Band, LinkLost } from './band.ts';
import { doubt, DOUBTS, isMoop, type LinkVerdict, settleLink } from './pairing.ts';
import { frame } from './protocol.ts';

export type Conn = 'off' | 'connecting' | 'on';
export type Info = { id: string; name: string };

/** One band as the platform reaches it. */
export type Target = Info & {
  /** The remembered band: tried again and again. One just picked from a list is tried once, and its error is shown. */
  known: boolean;
  /** Opens the connection and gives the band its transport; ends with an error once `stop` resolves. */
  open(b: Band, stop: Promise<void>): Promise<Info>;
  /** Whether the phone keeps a pairing with it, and dropping that pairing (Android). */
  bonded?(): Promise<boolean>;
  forget?(): Promise<void>;
};

export type LinkDeps = {
  firmware(): string | undefined;
  /** The app is on screen: somebody can press the band's button, and timers run. */
  attended(): boolean;
  note(text: string): void;
  /** A new band object, before anything is asked: its log and its subscribers. */
  prepare(b: Band): void;
  conn(state: Conn): void;
  pairing(on: boolean): void;
  ready(b: Band, info: Info): void;
  closed(b: Band): void;
  /** What the screens say: not reachable (and MOOP keeps trying), the pairing refused, or the message of a one-time try. */
  problem(p: 'away' | 'refused' | { message: string }): void;
  now?(): number;
  sleep?(ms: number): Promise<void>;
};

/** Seconds until the next try; the last one repeats. */
const RETRY_S = [2, 5, 10, 20, 40, 60];
/** Failures in a row before the screens say so. */
const SAY_AFTER = 3;
/** A connection that lasted this long was a good one: the next tries start from the shortest pause again. */
const GOOD_MS = 30_000;

export class BandLink {
  conn: Conn = 'off';
  /** The band once it may be used. */
  band: Band | null = null;
  private target: Target | null = null;
  private wanted = false;
  private retry = 0;
  private doubts = 0;
  private since = 0;
  /** The band buzzed for its button in vain: not again until the owner taps or opens the app. */
  private asked = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The attempts run one after another: a new one waits until the one before has let the band go. */
  private queue: Promise<void> = Promise.resolve();
  private turn = 0;
  private stopNow: (() => void) | null = null;
  private readonly d: LinkDeps;

  constructor(d: LinkDeps) { this.d = d; }

  /** What the remembered band ran; nothing is known of another one. */
  private firmware(t: Target) { return t.known ? this.d.firmware() : undefined; }
  private now() { return this.d.now?.() ?? Date.now(); }
  private sleep(ms: number) { return this.d.sleep?.(ms) ?? new Promise<void>((r) => setTimeout(r, ms)); }
  private to(conn: Conn) { if (this.conn !== conn) { this.conn = conn; this.d.conn(conn); } }
  private noTimer() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  /** An attempt runs or the next one is planned. */
  get trying() { return this.conn === 'connecting' || !!this.timer; }

  /** Connects; resolves when this attempt ended, either way. `quiet`: not asked for by a tap, so a failure is not shown at once. */
  connect(t: Target, quiet = false): Promise<void> {
    this.noTimer();
    this.wanted = true;
    if (!quiet) { this.retry = 0; this.asked = false; }
    // the same band is on its way already: every step of it has its time, so it cannot stay there
    if (this.conn === 'connecting' && this.target?.id === t.id) return this.queue;
    this.target = t;
    const turn = this.supersede();
    this.to('connecting');
    return this.enqueue(async () => { if (turn === this.turn) await this.attempt(t, quiet, turn); });
  }

  /** Ends the connection or the attempt and stops trying; resolves once the band is let go. */
  stop(): Promise<void> {
    this.noTimer();
    this.wanted = false;
    this.supersede();
    // said at once, so that a connection asked for before the band is let go is not taken for one on its way
    this.to('off');
    return this.enqueue(async () => {});
  }

  /** The app is on screen again: no waiting for the next planned try, and a connection that only looks alive is found out. */
  async wake(t: Target): Promise<void> {
    this.retry = 0;
    this.asked = false;
    if (this.conn === 'off') await this.connect(t, true);
    else if (this.conn === 'on') await this.check();
  }

  /** Asks the band something it always answers; a connection that stays silent is dropped, and the next one opens in a moment. */
  async check(): Promise<void> {
    const b = this.band;
    if (!b) return;
    const from = this.now();
    const r = await b.ask(frame(3, 3), { timeoutMs: 3_000, tries: 2 }).catch(() => null);
    // much later than asked: the phone slept meanwhile, or the question waited for others
    if (r || this.band !== b || !b.connected || this.now() - from > 12_000) return;
    this.d.note('the connection answers nothing: opened anew');
    b.disconnect();
  }

  private enqueue(job: () => Promise<void>) { return (this.queue = this.queue.then(job, job)); }

  /** Whatever runs now ends: the attempt under way, or the connection. The number tells later steps whether they still count. */
  private supersede() {
    this.stopNow?.();
    const b = this.band;
    if (b) {
      this.band = null;
      b.onClosed = () => {};
      this.d.closed(b);
      void this.enqueue(() => this.letGo(b));
    }
    return ++this.turn;
  }

  private async letGo(b: Band) {
    b.onClosed = () => {};
    if (!b.connected) return;
    b.disconnect();
    await Promise.race([b.gone, this.sleep(6_000)]);
  }

  private plan(ms: number) {
    this.noTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.wanted && this.target) void this.connect(this.target, true);
    }, ms);
  }
  private planNext() { this.plan(RETRY_S[Math.min(this.retry++, RETRY_S.length - 1)] * 1000); }

  private async attempt(t: Target, quiet: boolean, turn: number) {
    const b = new Band();
    this.d.prepare(b);
    const stop = new Promise<void>((r) => { this.stopNow = () => { r(); if (b.connected) b.disconnect(); }; });
    let verdict: LinkVerdict | 'away';
    let message = '';
    let status: number | undefined;
    let info: Info | null = null;
    let pairing = false;
    try {
      info = await t.open(b, stop);
      verdict = turn !== this.turn ? 'lost' : await settleLink(b, {
        name: info.name,
        firmware: this.firmware(t),
        attended: () => this.d.attended() && !this.asked,
        note: this.d.note,
        waiting: (on) => { if (on) pairing = true; this.d.pairing(on); },
        sleep: this.d.sleep,
        now: this.d.now,
      });
      status = b.goneStatus;
    } catch (e) {
      verdict = e instanceof LinkLost ? 'lost' : 'away';
      if (e instanceof LinkLost) status = e.status;
      message = e instanceof Error ? e.message : String(e);
    }
    this.stopNow = null;
    if (pairing) this.asked = true;
    // nothing is awaited between this look at the connection and taking it over: one that ended is never kept as connected
    if (verdict === 'ready' && info && b.connected && turn === this.turn) {
      this.doubts = 0;
      this.since = this.now();
      this.band = b;
      this.target = { ...t, ...info, known: true };
      b.onClosed = () => this.ended(b);
      this.to('on');
      this.d.ready(b, info);
      return;
    }
    await this.letGo(b);
    if (turn !== this.turn) return;
    if (verdict === 'ready') verdict = 'lost';
    this.d.note(`not connected: ${verdict}${status === undefined ? '' : ` (${status})`}${message ? `, ${message}` : ''}`);
    if (await this.pairingGoes(t, verdict, status)) {
      if (turn !== this.turn) return;
      this.to('off');
      return this.plan(2_000);
    }
    if (turn !== this.turn) return;
    this.to('off');
    // the read in the background leaves the pairing to the owner
    if (verdict === 'refused' || (verdict === 'later' && this.d.attended())) return this.d.problem('refused');
    if (verdict === 'later') return;
    if (!t.known) return this.d.problem({ message });
    if (!quiet || this.retry >= SAY_AFTER) this.d.problem('away');
    this.planNext();
  }

  /** The phone's pairing dropped when it surely or repeatedly did not fit, and somebody is there to pair anew. */
  private async pairingGoes(t: Target, v: LinkVerdict | 'away', status?: number) {
    if (v === 'away' || !t.forget || !t.bonded || !(v === 'unfit' || isMoop(this.firmware(t), t.name)) || !(await t.bonded().catch(() => false))) return false;
    this.doubts += doubt(v, status);
    if (this.doubts < DOUBTS || !this.d.attended()) return false;
    this.doubts = 0;
    this.asked = false;
    this.d.note('the phone\'s pairing does not fit the band\'s: dropped, the next connection pairs anew');
    await t.forget().catch(() => {});
    return true;
  }

  private ended(b: Band) {
    if (this.band !== b) return;
    this.band = null;
    if (this.now() - this.since > GOOD_MS) this.retry = 0;
    this.to('off');
    this.d.closed(b);
    this.d.note(`disconnected${b.goneStatus === undefined ? '' : ` (${b.goneStatus})`}`);
    if (this.wanted && this.target) this.planNext();
  }
}
