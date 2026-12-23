// A pretend band for the demo mode and the tests: it answers the questions of crp/sync.ts with made-up but plausible data, in
// the frames of docs/PROTOCOL.md. It keeps the settings it is sent, so the settings screens can be tried without a band.
import type { Transport, TransportHandlers } from './band.ts';
import { frame } from './protocol.ts';

const u16 = (n: number) => [n & 0xff, (n >>> 8) & 0xff];
const u32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
const f32 = (v: number) => Array.from(new Uint8Array(new Float32Array([v]).buffer));

/** A repeatable pseudo-random number 0..1 from integers. */
function rnd(...seed: number[]) {
  let h = 2166136261;
  for (const s of seed) { h ^= s | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; }
  return ((h >>> 0) % 10_000) / 10_000;
}

/** The band's seconds: the local wall clock as if it were GMT+8. */
const dev = (ms: number) => { const d = new Date(ms); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / 1000) - 8 * 3600; };

/** `silentToday`: history kinds ("2/16") the band answers for past days only, as the Vital does with HRV. */
export type SimOptions = { now?: () => Date; delayMs?: number; silent?: string[]; silentToday?: string[]; asleep?: boolean };

export class SimBand implements Transport {
  readonly id = 'sim';
  readonly name = 'WOWME Vital (demo)';
  readonly sent: Uint8Array[] = [];
  private h: TransportHandlers;
  private now: () => Date;
  private delay: number;
  private silent: Set<string>;
  private silentToday: Set<string>;
  private asleepNow: boolean;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private tick: ReturnType<typeof setInterval> | null = null;
  private open = true;
  firmware = 'MOY-I7W3-1.3.1';
  state = {
    timing: { 6: 6, 7: 6, 8: 12, 45: 12 } as Record<number, number>,
    hrAlert: [1, 160], goals: [...u32(8000), ...u16(400), ...u16(30), ...u32(6000)], reminder: [1, 10, 22, 60, 50],
    vibration: 2, sos: 0, shutter: 0, rf: 0, alarms: [[0, 1, 2, 6, 30, 0, 0, 0x80 + 62]] as number[][],
    training: 0xff as number, measuring: null as number | null,
  };

  constructor(handlers: TransportHandlers, opts: SimOptions = {}) {
    this.h = handlers;
    this.now = opts.now ?? (() => new Date());
    this.delay = opts.delayMs ?? 15;
    this.silent = new Set(opts.silent ?? []);
    this.silentToday = new Set(opts.silentToday ?? []);
    this.asleepNow = !!opts.asleep;
    if (this.delay > 0) this.tick = setInterval(() => this.open && this.h.steps(this.stepsNow()), 5_000);
  }

  private later(ms: number, fn: () => void) {
    const t = setTimeout(() => { this.timers.delete(t); if (this.open) fn(); }, ms);
    this.timers.add(t);
  }
  private reply(group: number, cmd: number, payload: number[]) {
    const f = frame(group, cmd, payload);
    // long frames come in several notifications, as from the real band
    this.later(this.delay, () => { for (let i = 0; i < f.length; i += 180) this.h.reply(f.subarray(i, i + 180)); });
  }

  private midnight(day: number) { const n = this.now(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() - day).getTime(); }
  private dayNo(day: number) { return Math.floor(this.midnight(day) / 86_400_000); }
  /** Slots of today that have not happened yet stay empty. */
  private slotsSoFar(day: number, minutesPerSlot: number, total: number) {
    if (day > 0) return total;
    const n = this.now();
    return Math.min(total, Math.floor((n.getHours() * 60 + n.getMinutes()) / minutesPerSlot));
  }
  /** The night that ended on `day`: asleep from about 23:00 to about 6:40. */
  private night(day: number) {
    const no = this.dayNo(day);
    const start = this.midnight(day) - (60 - Math.round(rnd(no, 1) * 50)) * 60_000;
    const end = this.midnight(day) + (380 + Math.round(rnd(no, 2) * 60)) * 60_000;
    return { start, end };
  }
  private asleep(day: number, slot5: number) {
    const t = this.midnight(day) + slot5 * 300_000;
    const a = this.night(day);
    const b = this.night(day - 1);
    return (t >= a.start && t < a.end) || (day > 0 && t >= b.start && t < b.end) || (day === 0 && t >= this.midnight(0) + 23 * 3_600_000);
  }
  private hr(day: number, slot: number) {
    const no = this.dayNo(day);
    if (this.asleep(day, slot)) return 50 + Math.round(rnd(no, slot) * 8);
    const hour = slot / 12;
    const sport = hour >= 17 && hour < 18 && rnd(no, 77) > 0.4;
    return sport ? 120 + Math.round(rnd(no, slot) * 35) : 64 + Math.round(rnd(no, slot) * 26);
  }
  private steps30(day: number, slot: number) {
    const hour = slot / 2;
    if (hour < 6.5 || hour >= 22.5) return 0;
    const no = this.dayNo(day);
    const base = hour >= 17 && hour < 18 ? 2200 : hour >= 7 && hour < 9 ? 700 : 260;
    return Math.round(base * (0.3 + rnd(no, slot, 5)));
  }
  private stepsNow(): Uint8Array {
    let steps = 0;
    for (let s = 0; s < this.slotsSoFar(0, 30, 48); s++) steps += this.steps30(0, s);
    const le3 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
    return Uint8Array.from([...le3(steps), ...le3(Math.round(steps * 0.72)), ...le3(Math.round(steps * 0.04))]);
  }
  private sessions() {
    // slot 0 is last night, slot 1 the night before, …; slot 7 a nap two days ago
    const list = Array.from({ length: 7 }, (_, i) => ({ ...this.night(i), nap: false }));
    const nap = this.midnight(2) + 13.5 * 3_600_000;
    return [...list, { start: nap, end: nap + 35 * 60_000, nap: true }].filter((s) => s.end <= this.now().getTime());
  }

  async write(f: Uint8Array): Promise<void> {
    if (!this.open) throw new Error('disconnected');
    this.sent.push(f);
    const [g, c] = [f[4], f[5]];
    const p = Array.from(f.subarray(6));
    if (this.silent.has(`${g}/${c}`)) return;
    if (this.silentToday.has(`${g}/${c}`) && p[0] === 0) return;
    const st = this.state;
    const day = p[0] ?? 0;

    if (g === 1) {
      if (c === 6 || c === 7 || c === 8) st.timing[c] = p[0];
      if (c === 39) st.timing[45] = p[0];
      if (c === 2) st.goals = p.slice(0, 12);
      if (c === 4) st.reminder = p.slice(0, 5);
      if (c === 5) st.hrAlert = p.slice(0, 2);
      if (c === 22) st.sos = p[0];
      if (c === 33) st.shutter = p[0];
      if (c === 34) st.rf = p[0];
      if (c === 9 || c === 10 || c === 11 || c === 14) {
        if (p[0] === 1) {
          st.measuring = c;
          const value = c === 9 ? 68 + Math.round(Math.random() * 10) : c === 10 ? 38 + Math.round(Math.random() * 25) : c === 11 ? 96 + Math.round(Math.random() * 3) : 25 + Math.round(Math.random() * 30);
          this.later(this.delay > 0 ? 6_000 : 5, () => { if (st.measuring === c) { st.measuring = null; this.reply(1, c, [value]); } });
        } else st.measuring = null;
      }
      if (c === 12) {
        st.training = p[0] === 0xff ? 0xff : p[0] === 0xfe ? 2 : p[0] === 0xfd ? 1 : 1;
        this.reply(1, 12, [st.training === 0xff ? 0 : st.training]);
      }
      return;
    }
    if (g === 2) {
      if (c === 6 || c === 7 || c === 8 || c === 45) return this.reply(2, c, [st.timing[c]]);
      if (c === 37) return this.reply(2, 37, [2]);
      if (c === 21) return this.reply(2, 21, [1, 2]);
      if (c === 22) {
        // skin temperature every 30 minutes, a little warmer in sleep
        const part = p[1] ?? 0;
        const n = this.slotsSoFar(day, 5, 288);
        const no = this.dayNo(day);
        const value = (slot: number) => (slot >= n || slot % 6 ? 0 : Math.round(((this.asleep(day, slot) ? 34.6 : 33.2) + rnd(no, slot, 11) * 1.2) * 10));
        return this.reply(2, 22, [day, part, ...Array.from({ length: 72 }, (_, i) => u16(value(part * 72 + i))).flat()]);
      }
      if (c === 2) return this.reply(2, 2, st.goals);
      if (c === 4) return this.reply(2, 4, st.reminder);
      if (c === 5) return this.reply(2, 5, st.hrAlert);
      if (c === 24) return this.reply(2, 24, [st.measuring ? 1 : 0]);
      if (c === 23) return this.reply(2, 23, [0, st.training === 0xff ? 0 : st.training]);
      if (c === 12) return this.reply(2, 12, [0, 0, 1, 2, 3, 6, 7, 8]);
      if (c === 32) return this.reply(2, 32, [st.sos]);
      if (c === 38) return this.reply(2, 38, [st.shutter]);
      if (c === 39) return this.reply(2, 39, [st.rf]);
      if (c === 29) return this.reply(2, 29, [0, 1, 2, 8, 11, 128]);
      if (c === 51) return this.reply(2, 51, [1]);
      if (c === 52) return day <= 14 ? this.reply(2, 52, [day, 52 + Math.round(rnd(this.dayNo(day), 9) * 6), 0]) : undefined;
      if (c === 13) {
        let steps = 0;
        for (let s = 0; s < this.slotsSoFar(day, 30, 48); s++) steps += this.steps30(day, s);
        return this.reply(2, 13, [day, ...u32(steps), ...u32(Math.round(steps * 0.04) * 10_000), ...u32(0), ...u32(Math.round(steps * 72))]);
      }
      if (c === 18) {
        const n = this.slotsSoFar(day, 30, 48);
        return this.reply(2, 18, [day, ...Array.from({ length: 48 }, (_, s) => u16(s < n ? this.steps30(day, s) : 0)).flat()]);
      }
      if (c === 55) {
        const n = this.slotsSoFar(day, 30, 48);
        return this.reply(2, 55, [day, ...Array.from({ length: 48 }, (_, s) => u32(s < n ? this.steps30(day, s) * 400 : 0)).flat()]);
      }
      if (c === 56) {
        const n = this.slotsSoFar(day, 30, 48);
        return this.reply(2, 56, [day, ...Array.from({ length: 48 }, (_, s) => (s < n ? Math.min(30, Math.round(this.steps30(day, s) / 90)) : 0))]);
      }
      if (c === 15 || c === 17 || c === 47) {
        const part = p[1] ?? 0;
        const n = this.slotsSoFar(day, 5, 288);
        const no = this.dayNo(day);
        const every = c === 15 ? 1 : 12;
        const value = (slot: number) =>
          slot >= n || slot % every ? 0 : c === 15 ? this.hr(day, slot) : c === 17 ? (this.asleep(day, slot) ? 94 : 96) + Math.round(rnd(no, slot, 3) * 3) : this.asleep(day, slot) ? 12 + Math.round(rnd(no, slot, 4) * 10) : 25 + Math.round(rnd(no, slot, 4) * 45);
        return this.reply(2, c, [day, part, ...Array.from({ length: 144 }, (_, i) => value(part * 144 + i))]);
      }
      if (c === 16) {
        const part = p[1] ?? 0;
        const n = this.slotsSoFar(day, 5, 288);
        const no = this.dayNo(day);
        const value = (slot: number) => (slot >= n || slot % 6 ? 0 : this.asleep(day, slot) ? 48 + Math.round(rnd(no, slot, 6) * 30) : 28 + Math.round(rnd(no, slot, 6) * 22));
        return this.reply(2, 16, [day, part, ...Array.from({ length: 72 }, (_, i) => u16(value(part * 72 + i))).flat()]);
      }
      if (c === 9) return this.reply(2, 9, [0, 71, ...u32(dev(this.midnight(1) + 10 * 3_600_000)), 66, ...u32(dev(this.midnight(0) + 7 * 3_600_000))]);
      if (c === 11) return this.reply(2, 11, [0, 97, ...u32(dev(this.midnight(1) + 10.1 * 3_600_000))]);
      if (c === 10) return this.reply(2, 10, [0, ...u16(44), ...u32(dev(this.midnight(1) + 10.2 * 3_600_000))]);
      if (c === 25) return this.reply(2, 25, [0, 31, ...u32(dev(this.midnight(1) + 10.3 * 3_600_000))]);
      if (c === 20) {
        const start = this.midnight(1) + 17 * 3_600_000;
        if (p[0] === 0) return this.reply(2, 20, [1, ...u32(dev(start)), 1]);
        if (p[0] === 2) return this.reply(2, 20, [3, p[1], ...u32(dev(start)), ...u32(dev(start + 2_700_000)), ...u16(2_650), 0, 1, ...u32(5_400), ...u32(4_300), ...u16(410), ...u16(0xff), ...u32(0)]);
        if (p[0] === 4) {
          const offset = (p[2] << 8) | p[3];
          const total = 270;
          const n = Math.min(120, total - offset);
          const next = offset + n >= total ? 0xffff : offset + n;
          return this.reply(2, 20, [5, p[1], (next >> 8) & 0xff, next & 0xff, ...Array.from({ length: n }, (_, i) => 118 + Math.round(30 * Math.sin((offset + i) / 40) + rnd(offset + i) * 8))]);
        }
      }
      return;
    }
    if (g === 3) {
      if (c === 3) return this.reply(3, 3, Array.from(this.firmware, (ch) => ch.charCodeAt(0)));
      if (c === 6) return this.reply(3, 6, [71, ...u16(3_950)]);
      if (c === 7) return this.reply(3, 7, [1]);
      return;
    }
    if (g === 7) {
      const all = this.sessions();
      if (c === 0) return this.reply(7, 0, [1, 1]);
      if (c === 1) return this.reply(7, 1, [1]);
      if (c === 10) return this.reply(7, 10, [this.asleepNow ? 1 : 0]);
      if (c === 7) return this.reply(7, 7, [3, 2, 1, 23]);
      if (c === 4) return this.reply(7, 4, all.flatMap((s) => u32(dev(s.start))));
      if (c === 5 && all[day]) {
        const s = all[day];
        const minutes = Math.round((s.end - s.start) / 60_000);
        return this.reply(7, 5, [day, s.nap ? 2 : 1, ...u32(dev(s.start)), ...u32(dev(s.end)), ...f32(minutes - 20), ...f32(93), ...f32(s.nap ? 0 : 78 + Math.round(rnd(day, 8) * 15))]);
      }
      if (c === 6 && all[day]) {
        const s = all[day];
        const rec: number[] = [];
        const pattern = [1, 2, 1, 3, 1, 2, 0, 1, 3, 1];
        const span = (s.end - s.start) / pattern.length;
        pattern.forEach((state, i) => { const d = new Date(s.start + i * span); rec.push(state, d.getHours(), d.getMinutes()); });
        const e = new Date(s.end);
        rec.push(0, e.getHours(), e.getMinutes());
        return this.reply(7, 6, [day, ...rec]);
      }
      if (c === 8) return this.reply(7, 8, [...u32(dev(this.midnight(0) + 7.5 * 3_600_000)), ...u32(0)]);
      if (c === 9 && day === 0) {
        const start = this.midnight(0) + 7.5 * 3_600_000;
        return this.reply(7, 9, [0, ...u32(1), ...u32(dev(start)), ...u32(dev(start + 1_200_000)), ...u32(2_100), ...u32(95), ...u32(104)]);
      }
      if (c === 21 && day === 0) return this.reply(7, 21, [0, ...u16(6), ...u16(11), ...u16(3), ...u16(0), ...u16(0)]);
      if (c === 20 && day === 0) {
        const offset = p[1] ?? 0;
        const n = Math.max(0, Math.min(10, 20 - offset));
        return this.reply(7, 20, [0, offset, n, ...Array.from({ length: n }, (_, i) => 98 + Math.round(rnd(offset + i, 2) * 14))]);
      }
      if (c === 14) {
        const part = p[1] ?? 0;
        const n = this.slotsSoFar(day, 5, 288);
        const value = (slot: number) => (slot >= n ? 0 : Math.round((this.asleep(day, slot) ? 40 + slot / 2 : Math.max(8, 92 - (slot - 80) / 3)) * 10));
        return this.reply(7, 14, [day, part, ...Array.from({ length: 72 }, (_, i) => u16(Math.max(0, Math.min(1000, value(part * 72 + i))))).flat()]);
      }
      return;
    }
    if (g === 9) {
      if (c === 0) { if (p[0] === 1) return this.reply(9, 0, [1, st.vibration]); st.vibration = p[1]; return; }
      if (c === 1) {
        if (p[0] === 3) return this.reply(9, 1, [3, st.alarms.length, ...st.alarms.flat()]);
        if (p[0] === 0) st.alarms = [...st.alarms.filter((a) => a[0] !== p[1]), p.slice(1, 9)].sort((a, b) => a[0] - b[0]);
        if (p[0] === 1) st.alarms = st.alarms.filter((a) => a[0] !== p[1]);
        return;
      }
      if (c === 2 && p[0] === 1 && this.delay > 0) this.later(8_000, () => this.reply(9, 2, [0]));
    }
  }

  async readBattery() { return 71; }
  async readSteps() { return this.stepsNow(); }
  async readDeviceInfo() {
    const ascii = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));
    return { '2a23': Uint8Array.from([0x7e, 0x42, 0x10, 0xfe, 0xff, 0x5f, 0x3a, 0xc2]), '2a26': ascii('1.3.1'), '2a29': ascii('MOYOUNG') };
  }
  disconnect() {
    if (!this.open) return;
    this.open = false;
    this.timers.forEach(clearTimeout);
    if (this.tick) clearInterval(this.tick);
    this.h.disconnected();
  }
}
