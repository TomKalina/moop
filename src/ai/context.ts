// What the optional AI assistant sends to the owner's own AI provider: a short plain-text summary of the last two weeks, built
// here so the owner can read exactly what leaves the phone before sending it. No band name, address or firmware, no exact birth
// date (only the age). Pure, so the tests run it under node.
import { addDays, type Data } from '../data/model.ts';
import { habitEffects } from '../data/habits.ts';
import { sleepNeed, strainOf } from '../data/strain.ts';
import { insights, valueOf } from '../data/trends.ts';

const LANGUAGE: Record<string, string> = { en: 'English', cs: 'Czech', hi: 'Hindi', de: 'German', pl: 'Polish', es: 'Spanish' };

const SPORT_GROUPS: Record<number, string> = { 0: 'walk', 1: 'run', 2: 'cycling', 8: 'hike', 12: 'yoga', 13: 'fitness', 65: 'strength', 251: 'run', 252: 'walk' };

/** The instructions for the model: what it is, what it must not do, the language to answer in. */
export type About = { goal: string; health: string; routine: string; style: 'short' | 'detailed' | 'coach' };

const STYLE: Record<About['style'], string> = {
  short: '',
  detailed: 'The owner prefers fuller explanations: up to about 250 words, with the reasons behind each tip.',
  coach: 'The owner wants a coach: direct, motivating, with a concrete plan for the next days.',
};

/** What the owner wrote about themselves, as lines for the instructions; nothing when they wrote nothing. */
export function aboutLines(a: About | null | undefined): string {
  if (!a) return '';
  const lines = [
    a.goal.trim() ? `Their goal: ${a.goal.trim()}` : '',
    a.health.trim() ? `Health and limits: ${a.health.trim()}` : '',
    a.routine.trim() ? `Their routine: ${a.routine.trim()}` : '',
  ].filter(Boolean);
  return [lines.length ? `What the owner wrote about themselves:\n${lines.join('\n')}` : '', STYLE[a.style] ?? ''].filter(Boolean).join('\n');
}

export function systemPrompt(lang: string, about?: About | null): string {
  const extra = aboutLines(about);
  return [
    'You are a calm, practical coach inside MOOP, an app that reads a screenless fitness band (MoYoung / WOWME Vital).',
    'You get a summary of the owner\'s data. Base every statement on it; say so when the data is too thin.',
    'You are not a doctor: no diagnoses, no medication advice. If something looks worrying (very high resting heart rate, a warm',
    'night with low HRV for several days, very short sleep for a long time), suggest seeing a doctor in one sentence, without alarm.',
    'The band\'s values are approximate. Keep answers short: at most about 150 words. Use short paragraphs, and "- " lists and',
    '**bold** for the key numbers where they help; no tables, no headings. In a follow-up, answer the new question only.',
    `Answer in ${LANGUAGE[lang] ?? 'English'}.`,
  ].join(' ') + (extra ? `\n\n${extra}` : '');
}

const fmt = (v: number | null, digits = 0) => (v === null ? '-' : v.toFixed(digits));

/** The data summary sent with each question: profile, 14 days one per line, the remarks MOOP computed, recent workouts. */
export function dataSummary(data: Data, today: string, now: number): string {
  const p = data.profile;
  const age = new Date(now).getFullYear() - p.birthYear;
  const lines = [
    `Owner: ${p.male ? 'man' : 'woman'}, ${age} years, ${p.heightCm} cm, ${p.weightKg} kg${data.managed ? '' : ' (app defaults, maybe not real)'}.`,
    `Daily goals: ${data.goals.steps} steps, ${data.goals.kcal} kcal, ${data.goals.minutes} active min.`,
    'Last 14 days (date | sleep h | sleep score | resting HR bpm | HRV ms | steps | night skin temp °C | strain 0-100 | habits ticked):',
  ];
  for (let i = 13; i >= 0; i--) {
    const key = addDays(today, -i);
    const v = (m: Parameters<typeof valueOf>[2]) => valueOf(data, key, m);
    const habits = data.tags[key] ? data.tags[key].tags.join(', ') || 'none' : '-';
    lines.push(`${key} | ${fmt(v('sleep'), 1)} | ${fmt(v('sleepScore'))} | ${fmt(v('resting'))} | ${fmt(v('hrv'))} | ${fmt(v('steps'))} | ${fmt(v('temp'), 1)} | ${fmt(strainOf(data, key)?.score ?? null)} | ${habits}`);
  }
  const need = sleepNeed(data, today);
  lines.push(`Sleep need tonight (MOOP's estimate): ${(need.minutes / 60).toFixed(1)} h (goal ${need.base / 60} h, +${need.strain} min strain, +${need.debt} min sleep debt, +${need.recovery} min low recovery).`);
  const effects = habitEffects(data, today);
  if (effects.length) {
    lines.push('Habit journal, next night and morning with the habit against logged days without it:');
    for (const e of effects) lines.push(`- ${e.habit}: sleep score ${e.sleep ?? '-'}, recovery ${e.recovery ?? '-'} (${e.withDays} days with, ${e.withoutDays} without)`);
  }
  const notes = insights(data, today);
  if (notes.length) {
    lines.push('Remarks MOOP computed:');
    for (const n of notes) lines.push(`- ${n.text.replace(/\{(\w+)\}/g, (_, k: string) => String(n.vars[k] ?? ''))}`);
  }
  const from = now - 14 * 86_400_000;
  const workouts = data.workouts.filter((w) => w.start >= from).slice(-10);
  if (workouts.length) {
    lines.push('Workouts in the last 14 days:');
    for (const w of workouts) lines.push(`- ${new Date(w.start).toISOString().slice(0, 10)} ${SPORT_GROUPS[w.type] ?? 'workout'} ${Math.round(w.seconds / 60)} min${w.avgHr ? `, avg HR ${w.avgHr}` : ''}`);
  }
  return lines.join('\n');
}
