// Vibration rhythms for the band (app/happy.tsx). The band has no direct motor control: only its "find the band" buzzing on
// and off and a strength of 1–3. A rhythm is a list of steps (on at a strength, or off, for a time) that repeats. Pure, so the
// tests run it under node.

export type Step = { on: boolean; level: 1 | 2 | 3; ms: number };
export type Vibe = { id: string; label: string; about: string; steps: (round: number) => Step[] };

const on = (level: 1 | 2 | 3, ms: number): Step => ({ on: true, level, ms });
const off = (ms: number): Step => ({ on: false, level: 1, ms });

export const VIBES: Vibe[] = [
  { id: 'steady', label: 'Steady', about: 'Without a break, at the strength you choose.', steps: () => [on(3, 20_000)] },
  { id: 'pulse', label: 'Pulse', about: 'Half a second on, half a second off.', steps: () => [on(3, 500), off(500)] },
  { id: 'heart', label: 'Heartbeat', about: 'Two short beats and a pause, like a heart.', steps: () => [on(3, 200), off(200), on(3, 200), off(900)] },
  { id: 'wave', label: 'Wave', about: 'Weak, medium, strong and back again.', steps: () => [on(1, 1500), on(2, 1500), on(3, 2000), on(2, 1500)] },
  {
    id: 'rise', label: 'Rising', about: 'Pulses get faster and stronger over two minutes, then stay strong.',
    // round k: pulses shorten from 900 to 150 ms and strengthen over about 2 minutes, then steady at full strength
    steps: (k) => {
      if (k >= 60) return [on(3, 20_000)];
      const ms = Math.round(900 - (750 * k) / 60);
      const level = (k < 20 ? 1 : k < 40 ? 2 : 3) as 1 | 2 | 3;
      return [on(level, ms), off(ms)];
    },
  },
];

/** The strength a step runs at: the rhythm's own, capped by the strength the owner chose. */
export const levelOf = (step: Step, max: 1 | 2 | 3) => Math.min(step.level, max) as 1 | 2 | 3;
