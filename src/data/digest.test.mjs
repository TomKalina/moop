// Run: node --test src/data/digest.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { digest, hoursMinutes, reminderTime, usualBedtime } from './digest.ts';
import { emptyData } from './model.ts';

const NOW = new Date('2026-12-12T08:00:00+01:00').getTime();
const night = (date, hh, mm, minutes) => {
  const start = new Date(`${date}T${hh}:${mm}:00+01:00`).getTime();
  return { start, end: start + minutes * 60_000, stages: 'l'.repeat(minutes), nap: false };
};

test('usual bedtime is the median start, past midnight counts as late evening', () => {
  const d = emptyData();
  d.sleep.push(night('2026-12-08', '23', '10', 420), night('2026-12-09', '22', '50', 420), night('2026-12-11', '00', '20', 400));
  assert.equal(usualBedtime(d, NOW), 23 * 60 + 10);
  assert.deepEqual(reminderTime(d, NOW), { hour: 22, minute: 40 });
});

test('without three nights: the band\'s chronotype hour, else 22:30', () => {
  const d = emptyData();
  assert.deepEqual(reminderTime(d, NOW), { hour: 22, minute: 30 });
  d.band.chronotype = { state: 1, chronotype: 2, confident: true, bedtime: 24 };
  assert.equal(usualBedtime(d, NOW), 0);
  assert.deepEqual(reminderTime(d, NOW), { hour: 23, minute: 30 });
});

test('the digest of a morning', () => {
  const d = emptyData();
  d.sleep.push(night('2026-12-11', '23', '00', 432));
  const g = digest(d, NOW);
  assert.equal(g.key, '2026-12-12');
  assert.equal(g.sleepMin, 432);
  assert.equal(g.recovery, null, 'no HRV history yet');
  assert.equal(hoursMinutes(432), '7 h 12 min');
});
