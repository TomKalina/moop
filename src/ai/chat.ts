// The AI assistant as a conversation: the messages the owner sees, what is sent for them, and the questions it suggests from the
// owner's own data. Pure, so the tests run it under node.
import type { AiAction } from './actions.ts';
import { habitEffects } from '../data/habits.ts';
import { addDays, type Data } from '../data/model.ts';
import { recoveryOf, scoreOfDay, sleepGoalHours, sleepOf, stageMinutes } from '../data/scores.ts';
import { strainOf } from '../data/strain.ts';
import { insights } from '../data/trends.ts';

/**
 * One message. `text` is what the screen shows (for a report its name, "Report of today"); `prompt`, when set, is what is sent
 * instead. An answer that failed keeps the error to show in its place.
 */
export type ChatMessage = {
  role: 'user' | 'assistant'; text: string; prompt?: string; at: number; error?: string;
  /** Changes an answer proposes (ai/actions.ts), and what the owner did with each: done, declined, or why it failed. */
  actions?: AiAction[]; answers?: ('done' | 'no' | string | null)[];
  /** Questions the model suggests asking next, shown as chips under the newest answer. */
  next?: string[];
};
export type ApiMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/** How many earlier messages go with a new question: enough to follow up, little enough to stay cheap. */
const HISTORY = 10;

export const REPORT_PROMPT = {
  day: 'Give me today\'s short report: how I slept and recovered, and one concrete tip for today.',
  week: 'Give me a short report on the last 7 days against the week before: what improved, what got worse, and two concrete tips.',
} as const;

/** The messages sent for the conversation so far: the instructions with the data summary, then the last turns. */
export function apiMessages(system: string, summary: string, history: readonly ChatMessage[]): ApiMessage[] {
  const turns = history.filter((m) => !m.error && m.text.trim()).slice(-HISTORY);
  // a conversation starts with the owner: a leading answer (cut off by the limit) would confuse some providers
  while (turns.length && turns[0].role === 'assistant') turns.shift();
  return [
    { role: 'system', content: `${system}\n\nThe owner's data, computed by MOOP on the phone:\n${summary}` },
    ...turns.map((m) => ({ role: m.role, content: m.prompt ?? m.text })),
  ];
}

/** A question offered on a chip: its label (an English key for i18n, with vars) and what is sent. */
export type Suggestion = { id: string; label: string; vars?: Record<string, string | number>; prompt: string };

/** Questions that fit the owner's data today, most pressing first; at most `max`. */
export function suggestions(data: Data, today: string, max = 5): Suggestion[] {
  const out: Suggestion[] = [];
  const rec = recoveryOf(data, today);
  if (rec && rec.score < 50) out.push({ id: 'recovery-low', label: 'Why is my recovery low today? ({n} %)', vars: { n: rec.score }, prompt: 'Why is my recovery low today, and what should I do about it?' });
  const night = sleepOf(data, today).night;
  const goal = sleepGoalHours(Number(today.slice(0, 4)) - data.profile.birthYear) * 60;
  if (night && stageMinutes(night).asleep < goal - 60) out.push({ id: 'sleep-short', label: 'How do I catch up on sleep after a short night?', prompt: 'Last night was short. How do I catch up on sleep without ruining tonight?' });
  const strain = strainOf(data, addDays(today, -1));
  if (rec || (strain && strain.score >= 60)) out.push({ id: 'train', label: 'Should I train hard today?', prompt: 'Should I train hard today, or keep it light? Base it on my recovery and recent strain.' });
  const notes = insights(data, today).map((n) => n.id);
  if (notes.includes('resting-high')) out.push({ id: 'resting-high', label: 'Why is my resting heart rate rising?', prompt: 'My resting heart rate has been higher than usual. What could cause it and what can I do?' });
  if (notes.includes('hrv-low')) out.push({ id: 'hrv-low', label: 'Why is my HRV down?', prompt: 'My HRV has been below my usual for a few days. What could cause it and what helps?' });
  if (notes.includes('temp-high')) out.push({ id: 'temp-high', label: 'What does the warmer night mean?', prompt: 'My skin temperature last night was above my usual. What can it mean?' });
  if (habitEffects(data, today).length) out.push({ id: 'habits', label: 'What affects my sleep most?', prompt: 'From my habit journal, which habits go with better or worse sleep and recovery? What should I change first?' });
  if (scoreOfDay(data, today) || night) out.push({ id: 'sleep-better', label: 'How can I sleep better?', prompt: 'Looking at my last two weeks, what one or two things would most improve my sleep?' });
  out.push({ id: 'hrv', label: 'How do I raise my HRV?', prompt: 'What raises HRV over weeks, and what does my own HRV trend say?' });
  out.push({ id: 'strain', label: 'Explain strain and sleep need', prompt: 'Explain my strain and tonight\'s sleep need in plain words, with my numbers.' });
  return out.slice(0, max);
}
