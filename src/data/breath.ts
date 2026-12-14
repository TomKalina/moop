// Guided breathing: the rhythms of the "Calm down" screen and where in them a moment falls. Pure, so the tests run it under node.

export type Phase = 'in' | 'hold' | 'out' | 'rest';
/**
 * `ramp`: the breath out starts at `from` seconds and lengthens to `to` over `rounds` rounds, so the breathing slows down
 * gradually instead of starting slow (the paced rhythm).
 */
export type Rhythm = { id: string; label: string; about: string; vars?: Record<string, string | number>; phases: { phase: Phase; s: number }[]; ramp?: { inhale: number; from: number; to: number; rounds: number } };

export const RHYTHMS: Rhythm[] = [
  { id: 'calm', label: 'Calm breathing 4–6', about: 'In for 4 seconds, out for 6. A longer breath out slows the heart.', phases: [{ phase: 'in', s: 4 }, { phase: 'out', s: 6 }] },
  { id: 'box', label: 'Box breathing 4–4–4–4', about: 'In, hold, out, hold, 4 seconds each. Steadies you before something hard.', phases: [{ phase: 'in', s: 4 }, { phase: 'hold', s: 4 }, { phase: 'out', s: 4 }, { phase: 'rest', s: 4 }] },
  { id: '478', label: '4–7–8 for falling asleep', about: 'In for 4, hold for 7, out for 8. Best lying down, a few rounds before sleep.', phases: [{ phase: 'in', s: 4 }, { phase: 'hold', s: 7 }, { phase: 'out', s: 8 }] },
];

/**
 * The paced rhythm: the breath out lengthens from 4 seconds to a target set by today's recovery: 8 after a low one (calms the
 * most), 7 in the middle, 6 when recovered (about six breaths a minute). Null recovery counts as the middle.
 */
export function pacedRhythm(recovery: number | null): Rhythm {
  const to = recovery === null ? 7 : recovery < 34 ? 8 : recovery < 67 ? 7 : 6;
  return {
    id: 'paced', label: 'Paced to your recovery', about: 'Starts at 4–4 and slows to 4–{to} over the first minute, set by today\'s recovery.', vars: { to },
    phases: [{ phase: 'in', s: 4 }, { phase: 'out', s: to }], ramp: { inhale: 4, from: 4, to, rounds: 6 },
  };
}

/** The phases of round `k` (the ramp changes them round by round; other rhythms keep theirs). */
export function phasesOf(r: Rhythm, k: number): { phase: Phase; s: number }[] {
  if (!r.ramp) return r.phases;
  const out = r.ramp.from + (r.ramp.to - r.ramp.from) * Math.min(1, k / r.ramp.rounds);
  return [{ phase: 'in', s: r.ramp.inhale }, { phase: 'out', s: Math.round(out * 10) / 10 }];
}

/** Where `ms` after the start falls: the phase, its index in the round, how far into it (0–1), which round, and its length. */
export function phaseAt(r: Rhythm, ms: number): { phase: Phase; index: number; progress: number; round: number; s: number } {
  let t = Math.max(0, ms);
  for (let k = 0; k < 10_000; k++) {
    const phases = phasesOf(r, k);
    const len = phases.reduce((n, p) => n + p.s, 0) * 1000;
    if (t >= len) { t -= len; continue; }
    for (let i = 0; i < phases.length; i++) {
      const plen = phases[i].s * 1000;
      if (t < plen) return { phase: phases[i].phase, index: i, progress: t / plen, round: k, s: phases[i].s };
      t -= plen;
    }
  }
  return { phase: 'in', index: 0, progress: 0, round: 0, s: r.phases[0].s };
}

/** How full the circle is at a moment: growing while breathing in, full while holding after it, shrinking out, empty at rest. */
export function fullness(phase: Phase, progress: number): number {
  return phase === 'in' ? progress : phase === 'hold' ? 1 : phase === 'out' ? 1 - progress : 0;
}
