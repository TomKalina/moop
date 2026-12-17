// Reading a backup (the JSON of Me → Export) back in. Pure, so the tests run it under node. A backup is merged into what the app
// holds, never replaces it: the band keeps only about a week, so the phone may hold days the backup lacks and the other way round.
import { type Data, emptyData, migrate, prune } from './model.ts';

export class BackupError extends Error {}

/** The data in a backup file, brought to the current layout; throws BackupError if the text is not a MOOP backup. */
export function parseBackup(text: string, now: number): Data {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('This is not a MOOP backup (not JSON).');
  }
  const o = raw as Partial<Data> & { app?: string };
  if (!o || typeof o !== 'object' || o.app !== 'moop' || typeof o.days !== 'object' || o.days === null) throw new BackupError('This is not a MOOP backup.');
  const base = emptyData();
  const data: Data = {
    ...base,
    days: o.days,
    sleep: Array.isArray(o.sleep) ? o.sleep : [],
    spots: Array.isArray(o.spots) ? o.spots : [],
    workouts: Array.isArray(o.workouts) ? o.workouts : [],
    tags: o.tags && typeof o.tags === 'object' ? o.tags : {},
    migraine: o.migraine && typeof o.migraine === 'object' ? Object.fromEntries(Object.entries(o.migraine).filter(([, v]) => typeof v === 'number')) as Record<string, number> : undefined,
    band: { ...base.band, ...(o.band ?? {}), timing: o.band?.timing ?? {}, silent: {} },
    profile: o.profile ? { ...base.profile, ...o.profile } : base.profile,
    goals: o.goals ? { ...base.goals, ...o.goals } : base.goals,
    managed: o.managed,
    sports: Array.isArray(o.sports) ? o.sports.filter((x) => typeof x === 'number') : undefined,
    customSports: Array.isArray(o.customSports) ? o.customSports.filter((c) => typeof c?.id === 'number' && typeof c?.name === 'string') : undefined,
    hiddenSports: Array.isArray(o.hiddenSports) ? o.hiddenSports.filter((x) => typeof x === 'number') : undefined,
    sportIcons: o.sportIcons && typeof o.sportIcons === 'object' ? o.sportIcons : undefined,
    todayLayout: o.todayLayout && Array.isArray(o.todayLayout.order) && Array.isArray(o.todayLayout.hidden) ? { ...o.todayLayout, hiddenTiles: Array.isArray(o.todayLayout.hiddenTiles) ? o.todayLayout.hiddenTiles : [] } : undefined,
    effortRules: o.effortRules && typeof o.effortRules.reserve === 'number' && typeof o.effortRules.minutes === 'number' ? o.effortRules : undefined,
    schema: o.schema ?? 1,
  };
  return migrate(prune(data, now));
}

const byStart = <T extends { start: number }>(a: T[], b: T[]) => [...new Map([...a, ...b].map((x) => [x.start, x])).values()].sort((x, y) => x.start - y.start);

/**
 * `current` with everything of `backup` it lacks. A day both hold keeps the one read later from the band; sleep, workouts and
 * measurements are joined by their start. Profile and goals come from the backup only while this phone still has the defaults.
 */
export function mergeBackup(current: Data, backup: Data): Data {
  const days = { ...backup.days };
  for (const [k, d] of Object.entries(current.days)) {
    const b = days[k];
    if (!b || (d.syncedAt ?? 0) >= (b.syncedAt ?? 0)) days[k] = d;
  }
  // what was deleted on either side stays deleted
  const removed = [...new Set([...(backup.removed ?? []), ...(current.removed ?? [])])];
  const kept = <T extends { start: number }>(xs: T[]) => xs.filter((x) => !removed.includes(x.start));
  return {
    ...current,
    days,
    sleep: kept(byStart(backup.sleep, current.sleep)),
    workouts: kept(byStart(backup.workouts, current.workouts)),
    spots: [...new Map([...backup.spots, ...current.spots].map((s) => [`${s.kind}@${s.at}`, s])).values()].sort((a, b) => a.at - b.at),
    tags: { ...backup.tags, ...current.tags },
    migraine: backup.migraine || current.migraine ? { ...backup.migraine, ...current.migraine } : undefined,
    profile: current.managed ? current.profile : backup.profile,
    goals: current.managed ? current.goals : backup.goals,
    managed: current.managed || backup.managed,
    removed,
    sports: current.sports?.length ? current.sports : backup.sports,
    // the owner's own sports of both, by number (this phone's name wins); hidden on either side stays hidden
    customSports: [...new Map([...(backup.customSports ?? []), ...(current.customSports ?? [])].map((c) => [c.id, c])).values()],
    hiddenSports: [...new Set([...(backup.hiddenSports ?? []), ...(current.hiddenSports ?? [])])],
    effortRules: current.effortRules ?? backup.effortRules,
    sportIcons: { ...backup.sportIcons, ...current.sportIcons },
    todayLayout: current.todayLayout ?? backup.todayLayout,
    relax: [...new Map([...(backup.relax ?? []), ...(current.relax ?? [])].map((r) => [r.at, r])).values()].sort((a, b) => a.at - b.at),
  };
}
