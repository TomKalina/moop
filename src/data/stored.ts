// The data as the device's storage holds them: one item a day, one for each other part. Pure; store.ts reads and writes the items.
import { refreshEnergy } from './efforts.ts';
import { type Data, emptyData, migrate, prune } from './model.ts';

const PARTS = ['sleep', 'spots', 'workouts', 'tags', 'band', 'profile', 'goals', 'live', 'managed', 'schema', 'removed', 'relax', 'dismissed', 'sports', 'customSports', 'hiddenSports', 'relabel', 'effortRules', 'sportIcons', 'todayLayout', 'questions', 'migraine', 'moves', 'recordings'] as const;
const DAY = 'day:';

/**
 * The stored items (by key, parsed) as `saved`, exactly what is stored, and as `data`, brought to the current layout. The next
 * save compares with `saved`, so it also writes what loading changed: with `data` taken for both, the version of the layout was
 * never stored and every start dropped the day totals again and read every day of the band anew.
 */
export function fromStored(all: ReadonlyMap<string, unknown>, now: number): { saved: Data; data: Data } {
  const saved = emptyData();
  for (const [k, v] of all) {
    if (k.startsWith(DAY)) saved.days[k.slice(DAY.length)] = v as Data['days'][string];
    else if ((PARTS as readonly string[]).includes(k) && (v !== null || !(k in saved))) (saved as Record<string, unknown>)[k] = v ?? undefined;
  }
  saved.band = { ...saved.band, timing: saved.band.timing ?? {}, silent: saved.band.silent ?? {} };
  if (!all.has('schema')) saved.schema = undefined;
  // nothing stored yet: the current layout, only not written yet
  const data = all.size ? saved : { ...saved, schema: emptyData().schema };
  return { saved, data: refreshEnergy(migrate(prune(data, now))) };
}

/** What a save writes and removes to bring the storage from `saved` to `data`. */
export function storedChanges(saved: Data, data: Data): { puts: [string, string][]; deletes: string[] } {
  const puts: [string, string][] = [];
  for (const [k, day] of Object.entries(data.days)) if (saved.days[k] !== day) puts.push([DAY + k, JSON.stringify(day)]);
  for (const k of PARTS) if (saved[k] !== data[k]) puts.push([k, JSON.stringify(data[k] ?? null)]);
  return { puts, deletes: Object.keys(saved.days).filter((k) => !(k in data.days)).map((k) => DAY + k) };
}
