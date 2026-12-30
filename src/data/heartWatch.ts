// Whether the band still measures heart rate by itself. A band may lose the setting (an update of its firmware, its own app), and
// without the readings there is no resting heart rate, recovery or strain, with nothing to say why. Pure.
import { addDays, type Data, dayKey, slotAt } from './model.ts';

/** This long without a reading, before the last read of the band, is worth a word: a day off the wrist is shorter or has no steps. */
export const SILENT_MS = 12 * 3_600_000;
/** Half-hours with steps since the last reading: the band was worn, not lying on a table or charging. */
const WORN_HALF_HOURS = 6;

/**
 * `off`: automatic measuring is switched off and the owner did not choose so in MOOP. `silent`: it is on, yet the band counted
 * steps for hours without one heart rate. Null when all is well or the band did not say.
 */
export function heartProblem(data: Pick<Data, 'days' | 'band'>): 'off' | 'silent' | null {
  const { timing, timingWanted, hrSetAt, lastSync } = data.band;
  if (timing.hr === undefined || !lastSync) return null;
  if (timing.hr === 0) return timingWanted?.hr === 0 ? null : 'off';
  // three days are enough to look back: the last reading, or the moment the measuring was set, whichever came later
  const today = dayKey(lastSync);
  const keys = [addDays(today, -2), addDays(today, -1), today];
  let since = Math.max(slotAt(keys[0], 0), hrSetAt ?? 0);
  for (const k of keys) data.days[k]?.hr.forEach((v, i) => { if (v > 0) since = Math.max(since, slotAt(k, i)); });
  if (lastSync - since < SILENT_MS) return null;
  let worn = 0;
  for (const k of keys) data.days[k]?.steps.forEach((v, i) => { if (v > 0 && slotAt(k, i, 30) >= since) worn++; });
  return worn >= WORN_HALF_HOURS ? 'silent' : null;
}
