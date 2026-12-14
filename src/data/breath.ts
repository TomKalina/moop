// Guided breathing: the rhythms of the "Calm down" screen and where in them a moment falls. Pure, so the tests run it under node.

export type Phase = 'in' | 'hold' | 'out' | 'rest';
export type Rhythm = { id: string; label: string; about: string; phases: { phase: Phase; s: number }[] };

export const RHYTHMS: Rhythm[] = [
  { id: 'calm', label: 'Calm breathing 4–6', about: 'In for 4 seconds, out for 6. A longer breath out slows the heart.', phases: [{ phase: 'in', s: 4 }, { phase: 'out', s: 6 }] },
  { id: 'box', label: 'Box breathing 4–4–4–4', about: 'In, hold, out, hold, 4 seconds each. Steadies you before something hard.', phases: [{ phase: 'in', s: 4 }, { phase: 'hold', s: 4 }, { phase: 'out', s: 4 }, { phase: 'rest', s: 4 }] },
  { id: '478', label: '4–7–8 for falling asleep', about: 'In for 4, hold for 7, out for 8. Best lying down, a few rounds before sleep.', phases: [{ phase: 'in', s: 4 }, { phase: 'hold', s: 7 }, { phase: 'out', s: 8 }] },
];

/** Where `ms` after the start falls: the phase, its index in the round, how far into it (0–1) and which round. */
export function phaseAt(r: Rhythm, ms: number): { phase: Phase; index: number; progress: number; round: number } {
  const round = r.phases.reduce((n, p) => n + p.s, 0) * 1000;
  const t = Math.max(0, ms);
  let into = t % round;
  for (let i = 0; i < r.phases.length; i++) {
    const len = r.phases[i].s * 1000;
    if (into < len) return { phase: r.phases[i].phase, index: i, progress: into / len, round: Math.floor(t / round) };
    into -= len;
  }
  return { phase: r.phases[0].phase, index: 0, progress: 0, round: Math.floor(t / round) + 1 };
}

/** How full the circle is at a moment: growing while breathing in, full while holding after it, shrinking out, empty at rest. */
export function fullness(phase: Phase, progress: number): number {
  return phase === 'in' ? progress : phase === 'hold' ? 1 : phase === 'out' ? 1 - progress : 0;
}
