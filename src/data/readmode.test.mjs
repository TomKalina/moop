// Run: node --test src/data/readmode.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayStart, emptyData, readMode } from './model.ts';

test('a full read when the last is 4 hours old or yesterday is not complete; else only today', () => {
  const now = Date.parse('2026-12-15T12:00:00');
  const d = emptyData();
  assert.equal(readMode(d, now), 'full', 'never read in full');
  d.band.fullSyncAt = now - 3_600_000;
  assert.equal(readMode(d, now), 'light');
  d.band.fullSyncAt = now - 5 * 3_600_000;
  assert.equal(readMode(d, now), 'full');
  d.band.fullSyncAt = now - 3_600_000;
  // yesterday read before its end: its evening is still on the band
  d.days['2026-12-14'] = { date: '2026-12-14', syncedAt: dayStart('2026-12-14') + 20 * 3_600_000, hr: [], hrv: [], spo2: [], stress: [], temp: [], strength: [], steps: [], kcal: [], active: [] };
  assert.equal(readMode(d, now), 'full');
  d.days['2026-12-14'].syncedAt = dayStart('2026-12-15') + 2 * 3_600_000;
  assert.equal(readMode(d, now), 'light');
});
