// One sync with the band in the order of Da Halo 2.0.2: clock, firmware, today's counters,
// workouts, the days' activity, sleep, detected activities, the all-day values, single measurements, resting heart rate, battery,
// then the band's settings. Unlike Da Halo every question waits for its reply (crp/band.ts). What the band leaves unanswered is
// remembered and not asked again for a week.
import { type Data, dayAgo, dayComplete, detectedWorkout, fold, isBandGuess, markSynced, type Moves, onlyListed, putRecording, putSleep, putWorkout, setWorkoutSport, type Sleep, withoutCopies } from '../data/model.ts';
import type { Band, Reply } from './band.ts';
import { type BandEvent, cmd, sleepDetailsMore } from './extra.ts';
import { CRP, type HistoryKind, nearSleepRollover, queryFirmware, queryHistory, queryTimingState, querySleep, querySleepDetails, querySleepSessions, querySleepStages, querySpo2Support, querySteps, sessionSleep, setTime, setUserInfo } from './protocol.ts';
import { isMoopFirmware } from '../data/firmware.ts';
import { otaFrames } from './ota.ts';

export type SyncContext = {
  data(): Data;
  /** Applies a change to the stored data. The replies themselves are folded by the band's subscriber, not here. */
  put(change: (d: Data) => Data): void;
  progress(done: number, total: number, label: string): void;
  stopped(): boolean;
  now?: () => Date;
  /** How long a question the band may not know waits for its reply (2.5 s). */
  optionalMs?: number;
  /** Whether the morning read may close a sleep session the band still holds open: only while the owner has the app in front. */
  endSleep?: boolean;
};

/** `version`: only the clock, the version and the battery, for the moment an update goes through the official firmware. */
export type SyncMode = 'full' | 'light' | 'version';

const SILENT_MS = 7 * 86_400_000;
/** The histories read with seriesDays: HRV, SpO2, stress, temperature, body energy. */
const SERIES_KEYS = ['2/16', '2/17', '2/47', '2/22', '7/14'];
const CLOCK_EVERY_MS = 24 * 3_600_000;
/** The hours when closing an open sleep session is allowed: the morning, when the owner opening the app is surely awake. */
const SLEEP_END_HOURS = [5, 12] as const;
const DAYS_BACK = 6;
/** How far back the recorded minutes are read (MOOP firmware): the last night whole, also when the band is read in the evening. */
const MINUTES_BACK_MS = 36 * 3_600_000;
const key = (frame: Uint8Array) => `${frame[4]}/${frame[5]}${frame[4] === 9 || (frame[4] === 2 && frame[5] === 20) ? `/${frame[6] ?? ''}` : ''}`;
const find = <T extends BandEvent['type']>(r: Reply | null, type: T) => r?.events.find((e) => e.type === type) as Extract<BandEvent, { type: T }> | undefined;

export async function syncBand(band: Band, ctx: SyncContext, mode: SyncMode = 'full'): Promise<void> {
  const clock = () => ctx.now?.() ?? new Date();
  const now = clock();
  const at = now.getTime();
  const optionalMs = ctx.optionalMs ?? 2_500;
  const silent = (k: string) => { const t = ctx.data().band.silent[k]; return !!t && at - t < SILENT_MS; };
  const setSilent = (k: string, on: boolean) =>
    ctx.put((d) => {
      if (!on && !(k in d.band.silent)) return d;
      const s = { ...d.band.silent };
      if (on) s[k] = at; else delete s[k];
      return { ...d, band: { ...d.band, silent: s } };
    });
  /** The band answers nothing at all any more, though the link seems up. */
  let mute = false;
  const live = () => band.connected && !mute && !ctx.stopped();
  /**
   * No answer to a question the band may not know: whether it does not know it, or answers nothing any more. Taken for the first,
   * a link that died in the middle of a read hid every history asked after that for a week.
   */
  const unknown = async () => {
    if (!band.connected) return false;
    if (await band.ask(queryFirmware(), { timeoutMs: optionalMs })) return true;
    mute = true;
    return false;
  };

  /** A question the band may not know: asked again only when the band answers other questions, and a second silence is remembered. */
  const optional = async (frame: Uint8Array, match?: number[]) => {
    const k = key(frame);
    if (!live() || silent(k)) return null;
    const once = () => band.ask(frame, { match, timeoutMs: optionalMs, tries: 1 });
    let r = await once();
    if (!r) {
      if (!(await unknown())) return null;
      r = await once();
    }
    if (r) setSilent(k, false);
    else if (band.connected) setSilent(k, true);
    return r;
  };
  const must = (frame: Uint8Array, match?: number[]) => (live() ? band.ask(frame, { match }) : Promise.resolve(null));

  const dayKeys = Array.from({ length: DAYS_BACK + 1 }, (_, i) => dayAgo(now, i));
  // HRV history once thought unknown because today had none yet (the band files a day's HRV after the day): asked again
  if (!ctx.data().band.seriesFix) ctx.put((d) => ({ ...d, band: { ...d.band, seriesFix: true, silent: Object.fromEntries(Object.entries(d.band.silent).filter(([k]) => !SERIES_KEYS.includes(k))) } }));
  /**
   * The band's day indexes to read: today always, a past day until it was read after its end, and a past day without HRV while
   * the band measures it (read while the HRV history was wrongly skipped).
   */
  const noHrv = (k: string) => !!ctx.data().band.timing.hrv && !ctx.data().days[k]?.hrv.some(Boolean);
  const days = mode !== 'full' ? [0] : dayKeys.map((_, i) => i).filter((i) => i === 0 || !dayComplete(ctx.data().days[dayKeys[i]]) || noHrv(dayKeys[i]));

  /** A day's values in parts: the next part is asked after the reply names it. */
  const paged = async (build: (part: number) => Uint8Array, day: number, first: 'must' | 'optional') => {
    for (let part: number | null = 0, n = 0; part !== null && n < 8; n++) {
      const frame = build(part);
      const r: Reply | null = n === 0 && first === 'optional' ? await optional(frame, [day, part]) : await must(frame, [day, part]);
      if (!r) return n > 0;
      const end = r.events.find((e) => e.type === 'historyPart' || e.type === 'seriesPart') as { next: number | null } | undefined;
      part = end ? end.next : null;
    }
    return true;
  };
  const eachDay = async (one: (day: number) => Promise<boolean | Reply | null>) => {
    for (const day of days) if (!(await one(day))) break;
  };
  /**
   * A history the band may not keep, day by day. Today may have nothing yet (HRV is filed after the day), so a missing today
   * neither stops the past days nor marks the kind as unknown; only a past day without an answer, before any day answered, does.
   */
  const seriesDays = async (build: (day: number, part: number) => Uint8Array) => {
    const k = key(build(0, 0));
    if (!live() || silent(k)) return;
    let answered = false;
    for (const day of days) {
      if (!live()) return;
      let got = false;
      for (let part: number | null = 0, n = 0; part !== null && n < 8; n++) {
        const r = await band.ask(build(day, part), { match: [day, part], ...(n === 0 ? { timeoutMs: optionalMs, tries: 1 } : {}) });
        if (!r) break;
        got = true;
        const end = r.events.find((e) => e.type === 'historyPart' || e.type === 'seriesPart') as { next: number | null } | undefined;
        part = end ? end.next : null;
      }
      if (got) answered = true;
      else if (day > 0 && !answered) { if (await unknown()) setSilent(k, true); return; }
    }
    if (answered) setSilent(k, false);
  };

  const phases: [string, () => Promise<void>][] = [];
  const phase = (label: string, run: () => Promise<void>) => phases.push([label, run]);

  phase('Clock and version', async () => {
    // The band's own log (10. 12. 2026): every clock set moves it by a few seconds, and a step back makes the GoMore algorithm drop
    // its samples ("algo update fail=-4, previousDataTime"). The band drifts only seconds a day, so the clock is set once a day or
    // when the time zone changed (summer time, travel), not at every connect as Da Halo does.
    // MOOP firmware runs no GoMore, and after the battery ran out its clock starts at 0 and it records nothing until set: at
    // every sync.
    const zone = -now.getTimezoneOffset();
    const b0 = ctx.data().band;
    if (isMoopFirmware(b0.firmware) || !b0.clockSetAt || at - b0.clockSetAt > CLOCK_EVERY_MS || b0.clockZone !== zone) {
      await band.tell(setTime(clock()));
      ctx.put((d) => ({ ...d, band: { ...d.band, clockSetAt: clock().getTime(), clockZone: zone } }));
    }
    await must(queryFirmware());
    await band.readDirect();
    await optional(cmd.battery());
    if (isMoopFirmware(ctx.data().band.firmware)) {
      const fails = find(await optional(otaFrames.power()), 'power')?.fails ?? null;
      if (fails !== null) for (let i = 0; i <= Math.min(fails, 4); i++) await optional(otaFrames.runNote(i), [i]);
    }
    if (ctx.data().managed) {
      const { profile, goals } = ctx.data();
      await band.tell(setUserInfo({ heightCm: profile.heightCm, weightKg: profile.weightKg, age: Math.max(1, now.getFullYear() - profile.birthYear), male: profile.male, strideCm: profile.strideCm }));
      await band.tell(cmd.setGoals(goals));
    }
  });
  if (mode === 'version') {
    await phases[0][1]();
    return;
  }

  if (mode === 'full') {
    phase('Workouts', async () => {
      await optional(cmd.measuring());
      await optional(cmd.trainingState());
      const list = find(await optional(cmd.trainingList(), [1]), 'trainingList');
      for (const item of list?.items ?? []) {
        if (!live()) return;
        if (ctx.data().workouts.some((w) => Math.abs(w.start - item.start) < 60_000) || ctx.data().removed?.includes(item.start)) continue;
        const t = find(await must(cmd.trainingDetails(item.id), [3, item.id]), 'training')?.training;
        if (!t) continue;
        const hr: number[] = [];
        for (let offset: number | null = 0, n = 0; offset !== null && n < 300; n++) {
          const part: Extract<BandEvent, { type: 'trainingHr' }> | undefined = find(await must(cmd.trainingHr(item.id, offset), [5, item.id]), 'trainingHr');
          if (!part) break;
          hr.push(...part.bpm);
          offset = part.next;
        }
        const { id: _id, ...rest } = t;
        ctx.put((d) => putWorkout(d, { ...rest, hr }));
      }
    });
  }

  phase('Steps and energy', async () => {
    await eachDay((day) => optional(cmd.dayTotals(day), [day]));
    await eachDay((day) => must(querySteps(day), [day]));
    await eachDay((day) => optional(cmd.kcal(day), [day]));
    await eachDay((day) => optional(cmd.active(day), [day]));
  });

  phase('Sleep', async () => {
    const sessions = async (): Promise<boolean> => {
      if (silent('7/4')) return false;
      const state = find(await optional(cmd.sleepState()), 'sleepState');
      // Da Halo closes a session the band still holds open whenever the app opens. The band's log shows it as a forced end
      // ("algo sleep force"), so it is done only on a full sync in the morning: at night it could cut a night in two.
      const hour = now.getHours();
      // never in a background read: nobody may be awake yet, and the band would cut the night short
      if (ctx.endSleep && state?.asleep && mode === 'full' && hour >= SLEEP_END_HOURS[0] && hour < SLEEP_END_HOURS[1]) await band.ask(cmd.sleepEnd(), { timeoutMs: optionalMs, tries: 1 });
      if (mode === 'full') await optional(cmd.chronotype());
      const list = find(await optional(querySleepSessions()), 'sleepSessions');
      if (!list) return false;
      const listed: { start: number; end: number }[] = [];
      const fw = ctx.data().band.firmware;
      const moop = isMoopFirmware(fw);
      const anew = moop && ctx.data().band.sleepFirmware !== fw;
      let whole = true;
      for (const id of [...list.ids].reverse()) {
        if (!live()) return true;
        const r = await must(querySleepDetails(id), [id]);
        const det = find(r, 'sleepDetails');
        if (!det || !r) continue;
        listed.push({ start: det.start, end: det.end });
        if (det.start < at - (DAYS_BACK + 2) * 86_400_000) continue;
        const known = ctx.data().sleep.find((s) => s.start === det.start);
        // a session of the last 48 hours may still grow; an older one that is stored is done
        if (known && !anew && det.end < at - 48 * 3_600_000) continue;
        const more = sleepDetailsMore(r.frame);
        const meta = { nap: det.nap, bandScore: det.score, bandEfficiency: more.efficiency };
        if (det.nap) {
          const minutes = Math.max(0, Math.round((det.end - det.start) / 60_000));
          const nap: Sleep = { start: det.start, end: det.end, stages: 'l'.repeat(minutes), ...meta };
          ctx.put((d) => (d.removed?.includes(nap.start) ? d : { ...d, sleep: putSleep(d.sleep, nap) }));
          continue;
        }
        const stages = find(await must(querySleepStages(id), [id]), 'sleepStages');
        if (!stages) { whole = false; continue; }
        const nights = sessionSleep(stages.records, det.start, det.end);
        const starts = new Set(nights.map((n) => (n.type === 'sleep' ? n.start : 0)));
        ctx.put((d) => {
          const next = fold(d, nights, at);
          return { ...next, sleep: next.sleep.map((s) => (starts.has(s.start) ? { ...s, ...meta } : s)) };
        });
      }
      if (moop && live() && listed.length && listed.length === list.ids.length) ctx.put((d) => {
        const sleep = onlyListed(d.sleep, listed, d.moves);
        return sleep === d.sleep && !(anew && whole) ? d : { ...d, sleep, band: { ...d.band, ...(whole && { sleepFirmware: fw }) } };
      });
      return true;
    };
    if (mode === 'full' && !silent('7/0')) await optional(cmd.gomore());
    // the licence of the band's steps and sleep algorithm: the band checks it (expiry too) at start and answers 0 without a valid one
    if (mode === 'full' && !silent('7/1')) await optional(cmd.gomoreKey());
    if (await sessions()) return;
    // a band without sleep sessions keeps the night as records of 2/14
    if (nearSleepRollover(now)) return;
    await eachDay((day) => optional(querySleep(day), [day]));
  });

  if (mode === 'full') {
    phase('Detected activities', async () => {
      const list = find(await optional(cmd.detectedList()), 'detectedList');
      for (const id of list?.ids ?? []) {
        if (!live()) return;
        const a = find(await must(cmd.detected(id), [id]), 'detected')?.activity;
        if (!a || ctx.data().removed?.includes(a.start)) continue;
        const known = ctx.data().workouts.find((w) => w.detected && w.start === a.start);
        if (known) {
          // another firmware may tell a run from a walk better; a sport the owner picked stays
          const { type } = detectedWorkout(a, [], undefined);
          if (isBandGuess(known.type) && known.type !== type) ctx.put((d) => setWorkoutSport(d, a.start, type));
          continue;
        }
        const zones = find(await optional(cmd.detectedZones(id), [id]), 'detectedZones')?.minutes;
        const hr: number[] = [];
        for (let offset = 0, n = 0; offset <= 255 && n < 64; n++) {
          const part: Extract<BandEvent, { type: 'detectedHr' }> | undefined = find(await optional(cmd.detectedHr(id, offset), [id, offset]), 'detectedHr');
          if (!part || part.bpm.length === 0) break;
          hr.push(...part.bpm);
          offset += part.bpm.length;
        }
        ctx.put((d) => putWorkout(d, detectedWorkout(a, hr, zones)));
      }
    });
  }

  phase('Heart rate', async () => {
    if (mode === 'full') await optional(queryTimingState(CRP.STATE_HR));
    await eachDay((day) => paged((part) => queryHistory('hr', day, part), day, 'must'));
  });
  const series = (label: string, kind: HistoryKind, state: Uint8Array | null) =>
    phase(label, async () => {
      if (mode === 'full' && state) await optional(state);
      await seriesDays((day, part) => queryHistory(kind, day, part));
    });
  series('HRV', 'hrv', queryTimingState(CRP.STATE_HRV));
  phase('Blood oxygen', async () => {
    const type = mode === 'full' ? find(await optional(querySpo2Support()), 'spo2Type') : undefined;
    if (type?.mode === 0 || ctx.data().band.spo2Mode === 0) return;
    if (mode === 'full') await optional(queryTimingState(CRP.STATE_SPO2));
    await seriesDays((day, part) => queryHistory('spo2', day, part));
  });
  series('Stress', 'stress', queryTimingState(CRP.STATE_STRESS));
  phase('Temperature and body energy', async () => {
    if (mode === 'full') await optional(cmd.tempState());
    // Da Halo has the temperature off for the Vital in the vendor's config; the band is asked anyway, it may keep the values
    await seriesDays((day, part) => cmd.temp(day, part));
    await seriesDays((day, part) => cmd.strength(day, part));
    // every history of the day is in: what the official firmware gave of an earlier day goes
    for (const day of days) ctx.put((d) => {
      const clean = withoutCopies(d.days, dayKeys[day]);
      return clean ? { ...d, days: { ...d.days, [dayKeys[day]]: clean } } : d;
    });
  });

  if (mode === 'full') {
    phase('Single measurements', async () => {
      for (const kind of ['stress', 'hr', 'hrv', 'spo2'] as const) await optional(cmd.spots(kind));
      const support = find(await optional(cmd.restingSupport()), 'restingHrSupport');
      if (!support?.supported) return;
      for (let day = 0; day <= 14 && live(); day++) {
        if (day > 0 && ctx.data().days[dayAgo(now, day)]?.restingHr) continue;
        await optional(cmd.resting(day), [day]);
      }
    });
    phase('Breathing at rest', async () => {
      for (let day = 0; day <= DAYS_BACK && live(); day++) {
        if (day > 0 && ctx.data().days[dayAgo(now, day)]?.breaths) continue;
        await optional(cmd.breaths(day), [1, day]);
      }
    });
    phase('Band settings', async () => {
      for (const frame of [
        cmd.hrAlert(), cmd.goals(), cmd.reminder(), cmd.messageTypes(), cmd.sos(), cmd.rfPower(), cmd.shutter(), cmd.vibration(),
        cmd.autoLock(), cmd.brightness(), cmd.displaySupport(), cmd.display(), cmd.alarms(), cmd.trainingTypes(),
      ]) await optional(frame);
    });
  }
  /** The recordings the band holds and the app does not, oldest first; one the band drops in the middle is left out. */
  const recordings = async () => {
    for (let n = 0; n < 8; n++) {
      const last = ctx.data().recordings?.at(-1)?.at ?? 0;
      const after = last > at + 120_000 ? 0 : last;
      const bytes: number[] = [];
      let ended = 0;
      do {
        const r = find(await optional(cmd.recording(after, bytes.length)), 'recording');
        if (!r?.at || r.at <= after || r.from !== bytes.length || !r.bytes.length || (ended && r.at !== ended)) return;
        ended = r.at;
        bytes.push(...r.bytes);
        if (bytes.length >= r.total) break;
      } while (live());
      if (!live()) return;
      ctx.put((d) => putRecording(d, { at: ended, data: btoa(String.fromCharCode(...bytes)) }));
    }
  };
  // the light read too: the exported week must reach now, as the heart rate does
  phase('Recorded minutes', async () => {
    if (!isMoopFirmware(ctx.data().band.firmware)) return;
    await recordings();
    const end = ({ from: start, marks }: Moves) => start + (marks.length - 1) * 60_000;
    // minutes past now (another time zone, a clock put right) would keep every new one out
    if (ctx.data().moves && end(ctx.data().moves!) > at + 120_000) ctx.put((d) => ({ ...d, moves: undefined }));
    const kept = ctx.data().moves;
    let from = Math.max(at - MINUTES_BACK_MS, kept ? end(kept) : 0);
    for (let n = 0; n < 150; n++) {
      const last = find(await optional(cmd.minutes(from)), 'minutes')?.items.at(-1)?.at;
      if (!last || last <= from) return;
      from = last;
    }
  });

  for (let i = 0; i < phases.length && live(); i++) {
    ctx.progress(i, phases.length, phases[i][0]);
    await phases[i][1]();
  }
  if (live()) {
    const done = clock().getTime();
    ctx.put((d) => {
      const m = markSynced(d, mode === 'full' ? days.map((i) => dayKeys[i]) : [], done);
      return { ...m, band: { ...m.band, lastSync: done, ...(mode === 'full' ? { fullSyncAt: done } : {}) } };
    });
    ctx.progress(phases.length, phases.length, 'Done');
  }
}
