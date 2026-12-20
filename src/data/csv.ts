// One row per day as CSV, for Excel, Numbers or Google Sheets. Pure, so the tests run it under node. Where the decimal mark is a
// comma (Czech, German, Polish, Spanish …) Excel expects ';' between the fields, so the caller picks both.
import type { Data } from './model.ts';
import { scoreOfDay, sleepOf, stageMinutes, summarize } from './scores.ts';

export type CsvFormat = { sep: ',' | ';'; decimalComma: boolean };

const COLUMNS = [
  'date', 'steps', 'kcal', 'distance_m', 'active_min', 'resting_hr', 'hr_avg', 'hr_min', 'hr_max', 'hrv_avg', 'spo2_avg', 'spo2_min',
  'stress_avg', 'skin_temp_avg', 'sleep_start', 'sleep_end', 'sleep_min', 'deep_min', 'light_min', 'rem_min', 'awake_min', 'sleep_score',
  'migraine', 'breaths_rest',
] as const;

const time = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Every stored day, oldest first; empty cells where the band has nothing. A UTF-8 BOM so Excel reads the accents. */
export function daysCsv(data: Data, f: CsvFormat): string {
  const num = (v: number | null | undefined, digits = 0) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return '';
    const s = digits ? v.toFixed(digits) : String(Math.round(v));
    return f.decimalComma ? s.replace('.', ',') : s;
  };
  const rows = Object.keys(data.days).sort().map((key) => {
    const s = summarize(data, data.days[key], key);
    const night = sleepOf(data, key).night;
    const m = night ? stageMinutes(night) : null;
    return [
      key, num(s.steps || null), num(s.kcal || null), num(s.distanceM || null), num(s.activeMin || null), num(s.restingHr),
      num(s.hr?.avg), num(s.hr?.min), num(s.hr?.max), num(s.hrv?.avg), num(s.spo2?.avg), num(s.spo2?.min), num(s.stress?.avg),
      num(s.temp?.avg, 1), night ? time(night.start) : '', night ? time(night.end) : '', num(m?.asleep), num(m?.deep), num(m?.light),
      num(m?.rem), num(m?.awake), num(scoreOfDay(data, key)?.score),
      num(data.migraine?.[key]), num(data.days[key].breaths, 1),
    ].join(f.sep);
  });
  return `﻿${[COLUMNS.join(f.sep), ...rows].join('\r\n')}\r\n`;
}
