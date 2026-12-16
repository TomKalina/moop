// Sharing the day as a picture is on the phone only (shareDay.native.tsx): the browser has no share sheet for files.
export type DayCard = { day: string; recovery: number | null; sleepMin: number | null; sleepScore: number | null; steps: number; stepsGoal: number; strain: number | null; target: number | null };
export function ShareDay(_p: DayCard) { return null; }
