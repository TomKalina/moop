// What the optional AI assistant sends to the owner's own AI provider: a plain-text summary, by default of the last two weeks,
// built here so the owner can read exactly what leaves the phone before sending it. The owner picks what goes in (AiShare), up
// to everything. Never the band name, address or firmware, nor the exact birth date (only the age). Pure, so the tests run it
// under node.
import { heartRateText } from '../data/efforts.ts';
import { addDays, type Data, dayKey } from '../data/model.ts';
import { sportName } from '../data/sportNames.ts';
import { habitEffects } from '../data/habits.ts';
import { sleepNeed, strainOf } from '../data/strain.ts';
import { migraineLinks } from '../data/migraine.ts';
import { insights, valueOf } from '../data/trends.ts';

const LANGUAGE: Record<string, string> = { en: 'English', cs: 'Czech', hi: 'Hindi', de: 'German', pl: 'Polish', es: 'Spanish' };

/**
 * What the owner lets the assistant have: the profile, the goals, how many days of the daily table (0: all there are), MOOP's
 * estimates (sleep need, habit journal, remarks), the workouts of those days, and how many days of the band's 5-minute readings
 * (0: none, -1: all there are).
 */
export type AiShare = { profile: boolean; goals: boolean; days: number; estimates: boolean; workouts: boolean; detail: number };
export const DEFAULT_SHARE: AiShare = { profile: true, goals: true, days: 14, estimates: true, workouts: true, detail: 2 };
export const ALL_SHARE: AiShare = { profile: true, goals: true, days: 0, estimates: true, workouts: true, detail: -1 };

/** Days from the first day the app holds to `today`, counted inclusive (at least 1). */
const daysHeld = (data: Pick<Data, 'days'>, today: string) => {
  const first = Object.keys(data.days).sort()[0];
  return first ? Math.max(1, Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000) + 1) : 1;
};

/** The instructions for the model: what it is, what it must not do, the language to answer in. */
export type About = { goal: string; health: string; routine: string; style: 'short' | 'detailed' | 'coach'; notes?: string[] };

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
  const notes = (a.notes ?? []).filter((n) => n.trim());
  return [
    lines.length ? `What the owner wrote about themselves:\n${lines.join('\n')}` : '',
    notes.length ? `Notes the owner saved for you:\n${notes.map((n) => `- ${n}`).join('\n')}` : '',
    STYLE[a.style] ?? '',
  ].filter(Boolean).join('\n');
}

export function systemPrompt(lang: string, about?: About | null, actions?: string): string {
  const extra = [aboutLines(about), actions ?? ''].filter(Boolean).join('\n\n');
  return [
    'You are a calm, practical coach inside MOOP, an app that reads a screenless fitness band (MoYoung / WOWME Vital).',
    'You get a summary of the owner\'s data. Base every statement on it; say so when the data is too thin.',
    'You are not a doctor: no diagnoses, no medication advice. If something looks worrying (very high resting heart rate, a resting',
    'heart rate well above usual for several days, very short sleep for a long time), suggest seeing a doctor in one sentence, without alarm.',
    'The band\'s values are approximate. It has no skin thermometer and its HRV comes from a few heartbeats, so neither is in the data.',
    'Keep answers short: at most about 150 words. Use short paragraphs, and "- " lists and',
    '**bold** for the key numbers where they help; no tables, no headings. In a follow-up, answer the new question only.',
    `Answer in ${LANGUAGE[lang] ?? 'English'}.`,
  ].join(' ') + (extra ? `\n\n${extra}` : '');
}

const fmt = (v: number | null, digits = 0) => (v === null ? '-' : v.toFixed(digits));

/** The data summary sent with each question: what `share` lets through, the daily table one day per line first. */
export function dataSummary(data: Data, today: string, now: number, share: AiShare = DEFAULT_SHARE): string {
  const p = data.profile;
  const age = new Date(now).getFullYear() - p.birthYear;
  const days = share.days > 0 ? share.days : daysHeld(data, today);
  const lines = [
    share.profile
      ? `Owner: ${p.male ? 'man' : 'woman'}, ${age} years, ${p.heightCm} cm, ${p.weightKg} kg${data.managed ? '' : ' (app defaults, maybe not real)'}.`
      : 'Owner: profile not shared (heart rate zones in the app assume their age).',
  ];
  if (share.goals) lines.push(`Daily goals: ${data.goals.steps} steps, ${data.goals.kcal} kcal, ${data.goals.minutes} active min.`);
  // migraine only once the owner has logged one, so the table stays as short as it was for everyone else
  const migraine = Object.keys(data.migraine ?? {}).length > 0;
  lines.push(`Last ${days} days (date | sleep h | sleep score | resting HR bpm | steps | strain 0-100 | habits ticked${migraine ? ' | migraine 0 none, 1 light, 2 moderate, 3 severe, - not recorded' : ''}):`);
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(today, -i);
    const v = (m: Parameters<typeof valueOf>[2]) => valueOf(data, key, m);
    const habits = data.tags[key] ? data.tags[key].tags.join(', ') || 'none' : '-';
    lines.push(`${key} | ${fmt(v('sleep'), 1)} | ${fmt(v('sleepScore'))} | ${fmt(v('resting'))} | ${fmt(v('steps'))} | ${fmt(strainOf(data, key)?.score ?? null)} | ${habits}${migraine ? ` | ${data.migraine?.[key] ?? '-'}` : ''}`);
  }
  if (share.estimates) {
    const need = sleepNeed(data, today);
    lines.push(`Sleep need tonight (MOOP's estimate): ${(need.minutes / 60).toFixed(1)} h (goal ${need.base / 60} h, +${need.strain} min strain, +${need.debt} min sleep debt, +${need.recovery} min low recovery).`);
    const effects = habitEffects(data, today);
    if (effects.length) {
      lines.push('Habit journal, next night and morning with the habit against logged days without it:');
      for (const e of effects) lines.push(`- ${e.habit}: sleep score ${e.sleep ?? '-'}, recovery ${e.recovery ?? '-'} (${e.withDays} days with, ${e.withoutDays} without)`);
    }
    const ml = migraine ? migraineLinks(data, today) : null;
    if (ml && ml.days) {
      lines.push(`Migraine, last 90 days: ${ml.days} days, average level ${ml.average}; before migraine days against other days: sleep score ${ml.sleep ?? '-'}, recovery ${ml.recovery ?? '-'}${ml.habits.length ? `; more often the day before: ${ml.habits.map((h) => `${h.habit} ${h.withPct} % vs ${h.withoutPct} %`).join(', ')}` : ''}.`);
    }
    const notes = insights(data, today);
    if (notes.length) {
      lines.push('Remarks MOOP computed:');
      for (const n of notes) lines.push(`- ${n.text.replace(/\{(\w+)\}/g, (_, k: string) => String(n.vars[k] ?? ''))}`);
    }
  }
  if (share.workouts) {
    const from = Date.parse(`${addDays(today, -(days - 1))}T00:00:00`);
    const workouts = data.workouts.filter((w) => w.start >= from);
    if (workouts.length) {
      lines.push(`Workouts in the last ${days} days:`);
      for (const w of workouts) {
        const how = w.detected ? ', recognised by the band' : w.fromHeartRate ? `, named by the owner from ${w.avgHr ? 'raised heart rate' : 'hours of movement, heart rate not measured'}` : '';
        const at = new Date(w.start);
        lines.push(`- ${dayKey(w.start)} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')} ${sportName(w.type, data.customSports).toLowerCase()} ${Math.round(w.seconds / 60)} min${w.avgHr ? `, avg HR ${w.avgHr}` : ''}${how}`);
      }
    }
  }
  if (share.detail) {
    const n = share.detail > 0 ? share.detail : daysHeld(data, today);
    lines.push('', 'The band\'s own readings:', heartRateText(data, today, now, { version: '', sport: (x) => sportName(x, data.customSports).toLowerCase(), workouts: share.workouts }, n).replace(/^MOOP  · /, '')
      // the age (and the effort limit that follows from it) only when the profile is shared
      .replace(share.profile ? /$^/ : / · age \d+ · max \d+ · effort from \d+ bpm/, ''));
  }
  return lines.join('\n');
}
