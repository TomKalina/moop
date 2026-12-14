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

test('the week is summed up on Sunday evening or Monday morning only', async () => {
  const { weekToSum } = await import('./digest.ts');
  assert.equal(weekToSum(new Date('2026-12-13T19:00:00').getTime()), '2026-12-13');
  assert.equal(weekToSum(new Date('2026-12-14T08:00:00').getTime()), '2026-12-13');
  assert.equal(weekToSum(new Date('2026-12-13T10:00:00').getTime()), null);
  assert.equal(weekToSum(new Date('2026-12-15T19:00:00').getTime()), null);
});

test('a week against the week before', async () => {
  const { weekDigest } = await import('./digest.ts');
  const { addDays, emptyData } = await import('./model.ts');
  const d = emptyData();
  for (let ago = 0; ago < 14; ago++) {
    const key = addDays('2026-12-13', -ago);
    const minutes = ago < 7 ? 450 : 420;
    const start = new Date(`${addDays(key, -1)}T23:00:00`).getTime();
    d.sleep.push({ start, end: start + minutes * 60_000, stages: 'l'.repeat(minutes), nap: false });
  }
  const w = weekDigest(d, '2026-12-13');
  assert.equal(w.sleepMin, 450);
  assert.equal(w.sleepDiff, 30);
  assert.equal(w.steps, null);
});

test('the stress reminder: recent high stress by day, not too often', async () => {
  const { recentStress, stressReminderDue } = await import('./digest.ts');
  const { emptyData } = await import('./model.ts');
  const now = new Date('2026-12-14T15:00:00').getTime();
  const d = emptyData();
  d.spots.push({ kind: 'stress', at: now - 30 * 60_000, value: 78 });
  const s = recentStress(d, now);
  assert.equal(s.value, 78);
  assert.ok(stressReminderDue(s, 70, now, undefined));
  assert.ok(!stressReminderDue(s, 80, now, undefined));
  assert.ok(!stressReminderDue(s, 70, now, now - 3_600_000));
  assert.ok(!stressReminderDue(s, 70, new Date('2026-12-14T22:00:00').getTime(), undefined));
  assert.equal(recentStress(d, now + 3 * 3_600_000), null);
});
