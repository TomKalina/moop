// Run: node --test src/data/csv.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { daysCsv } from './csv.ts';
import { emptyData } from './model.ts';

function data() {
  const d = emptyData();
  d.days['2026-12-10'] = { date: '2026-12-10', syncedAt: 1, restingHr: 52, hr: [60, 70, 0], hrv: [40], spo2: [], stress: [], strength: [], temp: [34.25], steps: [1200], kcal: [40], active: [5], totals: { steps: 1200, kcal: 40, seconds: 0, distance: 900 } };
  const start = new Date('2026-12-09T23:00:00+01:00').getTime();
  d.sleep.push({ start, end: start + 240 * 60_000, stages: 'l'.repeat(200) + 'd'.repeat(40), nap: false });
  return d;
}

test('a day as a row, comma format', () => {
  const lines = daysCsv(data(), { sep: ',', decimalComma: false }).split('\r\n');
  assert.ok(lines[0].startsWith('﻿date,steps,kcal'));
  const row = lines[1].split(',');
  assert.equal(row[0], '2026-12-10');
  assert.equal(row[1], '1200');
  assert.equal(row[5], '52');
  assert.equal(row[13], '34.3');
  assert.equal(row[14], '23:00');
  assert.equal(lines.length, 3);
});

test('semicolons and decimal commas for Excel in Czech', () => {
  const row = daysCsv(data(), { sep: ';', decimalComma: true }).split('\r\n')[1].split(';');
  assert.equal(row[13], '34,3');
  assert.equal(row.length, 23);
});
