// The question of the day: at most one a day, only when something in the data looks off, and only as often as the owner
// answers: every answer halves the wait to the next one (down to a day), a question left unanswered doubles it (up to a week).
// An answer goes where it helps: the habits of the day before into the journal (Trends learn from them), feeling ill into
// that day's journal (Today then advises rest). Pure, so questions.test.mjs runs it under node.
import { addDays, type Data } from './model.ts';
import { recoveryOf, restingBaseline, summarize, tempDeviation } from './scores.ts';

export type QuestionKind = 'causes' | 'sick';
export type Question =
  /** The morning looks worse than usual: what was there the day before (`day`)? */
  | { id: string; kind: 'causes'; day: string; hrvPct: number | null; restingUp: number | null }
  /** Skin temperature and resting heart rate up two days running: feeling ill today (`day`)? */
  | { id: string; kind: 'sick'; day: string; temp: number; restingUp: number };

/** How often to ask: `wait` days between questions, the next not before `next`; `shown` is the question on screen today. */
export type QuestionState = { wait: number; next: string; shown?: { id: string; day: string }; done: string[]; off: QuestionKind[] };
export const FRESH: QuestionState = { wait: 1, next: '', done: [], off: [] };
const MAX_WAIT = 7;

/** The habits worth asking about after a bad morning. */
export const CAUSES = ['alcohol', 'late-meal', 'stress', 'evening-workout', 'coffee-late', 'screen', 'sick'] as const;

type QData = Pick<Data, 'days' | 'sleep' | 'live' | 'profile' | 'tags'>;

/** Every question the data raises for `today`, most useful first; already answered ones and switched-off kinds left out. */
export function questionsFor(data: QData, today: string, state: QuestionState = FRESH): Question[] {
  const out: Question[] = [];
  const rec = recoveryOf(data, today);
  const yesterday = addDays(today, -1);
  if (rec && !data.tags[yesterday]) {
    // the thresholds see unrounded changes: −24.6 % is not "a quarter below"
    const hrvLow = rec.change.hrv <= -0.25;
    const restingHigh = rec.change.resting >= 5;
    // clearly off, not the everyday ups and downs: HRV a quarter below the usual, or resting heart rate 5 above it
    if (hrvLow || restingHigh) {
      out.push({ id: `causes:${yesterday}`, kind: 'causes', day: yesterday, hrvPct: hrvLow ? Math.round(rec.change.hrv * 100) : null, restingUp: restingHigh ? Math.round(rec.change.resting) : null });
    }
  }
  // feeling ill: its own resting heart rate baseline, so a night without HRV can still raise the question
  const t0 = tempDeviation(data, today);
  const t1 = tempDeviation(data, yesterday);
  const d0 = data.days[today];
  const resting = d0 ? summarize(data, d0, today).restingHr : null;
  const base = restingBaseline(data, today);
  const r0 = resting && base ? resting - base : null;
  if (t0 && t1 && t0.raw >= 0.5 && t1.raw >= 0.5 && r0 !== null && r0 >= 3 && !data.tags[today]?.tags.includes('sick')) {
    out.unshift({ id: `sick:${today}`, kind: 'sick', day: today, temp: Math.round(t0.raw * 10) / 10, restingUp: Math.round(r0) });
  }
  return out.filter((q) => !state.done.includes(q.id) && !state.off.includes(q.kind));
}

/** A question shown on an earlier day and never answered: the wait doubles, counted from that day. */
export function settle(state: QuestionState, today: string): QuestionState {
  if (!state.shown || state.shown.day >= today) return state;
  const wait = Math.min(MAX_WAIT, state.wait * 2);
  return { ...state, wait, next: addDays(state.shown.day, wait), shown: undefined };
}

/** Today's question, if one is due: the one already on screen today, else the first the data raises. */
export function questionOfDay(data: QData, today: string, state: QuestionState): Question | null {
  const s = settle(state, today);
  const all = questionsFor(data, today, s);
  if (s.shown?.day === today) return all.find((q) => q.id === s.shown!.id) ?? null;
  if (s.next && today < s.next) return null;
  return all[0] ?? null;
}

/** The state once the question is on screen today. */
export const shown = (state: QuestionState, q: Question, today: string): QuestionState => {
  const s = settle(state, today);
  return s.shown?.day === today ? s : { ...s, shown: { id: q.id, day: today } };
};

/** Answered (also "I don't know" and "don't ask this"): the wait halves, down to the next day. */
export function answered(state: QuestionState, q: Question, today: string, off = false): QuestionState {
  const wait = Math.max(1, Math.floor(state.wait / 2));
  return { wait, next: addDays(today, wait), shown: undefined, done: [...state.done.slice(-60), q.id], off: off ? [...new Set([...state.off, q.kind])] : state.off };
}

/** "Not now": tomorrow again, the pace unchanged. */
export const later = (state: QuestionState, q: Question, today: string): QuestionState =>
  ({ ...state, next: addDays(today, 1), shown: undefined, done: [...state.done.slice(-60), q.id] });
