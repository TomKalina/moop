// Changes the AI assistant may propose: add a workout, change a workout's sport, delete one, remember a note about the owner.
// The model writes them as marked lines; the app shows each as a card and does nothing until the owner taps it. Pure, so
// actions.test.mjs runs it under node.
import { type CustomSport, SPORT_NAMES } from '../data/sportNames.ts';

export type AiAction =
  | { kind: 'add'; sport: string; type: number | null; date: string; start: string; minutes: number }
  | { kind: 'sport'; date: string; start: string; sport: string; type: number | null }
  | { kind: 'delete'; date: string; start: string }
  | { kind: 'remember'; text: string }
  | { kind: 'goals'; steps?: number; kcal?: number; minutes?: number };

/** What the instructions say about proposing changes; `sports` are the names the model should use. */
export function actionsPrompt(sports: readonly string[], now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return [
    `It is now ${today} (the owner's local time).`,
    'You can propose changes to the owner\'s records when they ask for it or it clearly helps. When the owner tells you something',
    'about themselves worth keeping for later advice (training days, injuries, goals, what they like), save it with remember: it is',
    'kept at once, the owner sees it and can delete it. Do not save what is already in the notes.',
    'Write each proposal on its own line at the very end of your answer, exactly in one of these forms:',
    '[[add_workout sport="CrossFit" date="2026-12-14" start="18:00" minutes="105"]]',
    '[[change_sport date="2026-12-14" start="18:00" sport="Hockey"]]',
    '[[delete_workout date="2026-12-14" start="18:00"]]',
    '[[remember text="Trains CrossFit on Mondays and Wednesdays at 18:00."]]',
    '[[set_goals steps="10000" kcal="500" minutes="45"]]   (daily goals; give only the ones to change)',
    'date and start are the workout\'s local start; for change_sport and delete_workout use a workout from the data. Use these sport',
    `names where one fits: ${sports.join(', ')}; another name makes a new sport. The app shows each proposal to the owner, who`,
    'confirms it or not: never say a change is done. Keep notes short, one fact each. No proposals otherwise.',
    'Finally, after any proposals, end every answer with 2 or 3 short questions the owner might want to ask you next about',
    'this, in the language of your answer, at most 60 characters each, each on its own line: [[next q="Why is my resting heart rate up?"]]',
  ].join('\n');
}

const LINE = /\[\[(\w+)((?:\s+\w+="[^"]*")*)\s*\]\]/g;

/** The sport a name means: one of the band's or MOOP's kinds, or one of the owner's own (any case); null for a new one. */
export function resolveSport(name: string, custom?: readonly CustomSport[]): number | null {
  const n = name.trim().toLowerCase();
  for (const [type, s] of Object.entries(SPORT_NAMES)) if (Number(type) < 250 || Number(type) >= 1000) if (s.toLowerCase() === n) return Number(type);
  return custom?.find((c) => c.name.toLowerCase() === n)?.id ?? null;
}

/** The answer without the marked lines, the proposals they make (malformed ones are dropped) and the follow-up questions. */
export function parseActions(text: string, custom?: readonly CustomSport[]): { text: string; actions: AiAction[]; next: string[] } {
  const actions: AiAction[] = [];
  const next: string[] = [];
  const date = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const clock = (v: string | undefined) => (v && /^\d{1,2}:\d{2}$/.test(v) ? v.padStart(5, '0') : null);
  for (const m of text.matchAll(LINE)) {
    const a = Object.fromEntries([...m[2].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
    const d = date(a.date);
    const s = clock(a.start);
    if (m[1] === 'add_workout' && d && s && a.sport?.trim() && Number(a.minutes) > 0) {
      actions.push({ kind: 'add', sport: a.sport.trim(), type: resolveSport(a.sport, custom), date: d, start: s, minutes: Math.round(Number(a.minutes)) });
    } else if (m[1] === 'change_sport' && d && s && a.sport?.trim()) {
      actions.push({ kind: 'sport', date: d, start: s, sport: a.sport.trim(), type: resolveSport(a.sport, custom) });
    } else if (m[1] === 'delete_workout' && d && s) {
      actions.push({ kind: 'delete', date: d, start: s });
    } else if (m[1] === 'set_goals') {
      // the limits the Goals screen keeps
      const n = (v: string | undefined, lo: number, hi: number) => { const x = Math.round(Number(v)); return x >= lo && x <= hi ? x : undefined; };
      const g = { steps: n(a.steps, 1000, 100_000), kcal: n(a.kcal, 50, 10_000), minutes: n(a.minutes, 5, 600) };
      if (g.steps || g.kcal || g.minutes) actions.push({ kind: 'goals', ...Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined)) });
    } else if (m[1] === 'next' && a.q?.trim() && next.length < 3) {
      next.push(a.q.trim().slice(0, 80));
    } else if (m[1] === 'remember' && a.text?.trim()) {
      actions.push({ kind: 'remember', text: a.text.trim().slice(0, 300) });
    }
  }
  return { text: text.replace(LINE, '').replace(/\n{3,}/g, '\n\n').trim(), actions, next };
}

/** The local time a proposal means. */
export const actionStart = (a: { date: string; start: string }) => Date.parse(`${a.date}T${a.start}:00`);
