// Run: node --test src/ai/context.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyData } from '../data/model.ts';
import { dataSummary, systemPrompt } from './context.ts';

const NOW = new Date('2026-12-12T12:00:00+01:00').getTime();

test('the summary holds 14 days and nothing that identifies the band', () => {
  const d = emptyData();
  d.band = { ...d.band, id: 'C2:3A:5F:10:42:7E', name: 'WOWME Vital', firmware: 'MOY-I7W3-1.3.1' };
  d.days['2026-12-12'] = { date: '2026-12-12', syncedAt: 1, restingHr: 52, hr: [], hrv: [40, 50], spo2: [], stress: [], strength: [], temp: [], steps: [1000], kcal: [], active: [] };
  const s = dataSummary(d, '2026-12-12', NOW);
  assert.equal(s.split('\n').filter((l) => /^2026-\d\d-\d\d \|/.test(l)).length, 14);
  assert.match(s, /2026-12-12 \| - \| - \| 52 \| 45 \| 1000 \| -/);
  assert.doesNotMatch(s, /EC:4B|Vital|MOY-/);
  assert.match(s, /app defaults/);
});

test('prompts', () => {
  assert.match(systemPrompt('cs'), /Answer in Czech\.$/);
  assert.match(systemPrompt('xx'), /Answer in English\.$/);
});

test('what the owner wrote about themselves goes into the instructions', async () => {
  const { systemPrompt } = await import('./context.ts');
  const p = systemPrompt('cs', { goal: 'Half marathon in April', health: '', routine: 'Kids wake at 6', style: 'coach' });
  assert.match(p, /Their goal: Half marathon in April/);
  assert.match(p, /Their routine: Kids wake at 6/);
  assert.doesNotMatch(p, /Health and limits/);
  assert.match(p, /coach/);
  assert.doesNotMatch(systemPrompt('cs', { goal: '', health: '', routine: '', style: 'short' }), /wrote about themselves/);
});

test('the owner picks what goes in, up to everything', async () => {
  const { ALL_SHARE, DEFAULT_SHARE } = await import('./context.ts');
  const d = emptyData();
  d.profile.birthYear = 1992;
  for (const key of ['2026-11-01', '2026-12-12']) d.days[key] = { date: key, hr: Array(288).fill(0).map((_, i) => (i === 100 ? 140 : 0)), hrv: [], spo2: [], stress: [], temp: [], strength: [], steps: Array(48).fill(0), kcal: [], active: [] };
  d.workouts = [{ start: Date.parse('2026-12-12T18:00:00'), end: Date.parse('2026-12-12T19:00:00'), seconds: 3600, type: 101, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: [], fromHeartRate: true, avgHr: 140 }];
  const base = dataSummary(d, '2026-12-12', NOW);
  assert.equal(base, dataSummary(d, '2026-12-12', NOW, DEFAULT_SHARE));
  assert.match(base, /- 2026-12-12 18:00 hockey 60 min, avg HR 140, named by the owner from raised heart rate/);
  // by default today's and yesterday's 5-minute readings go with it
  assert.match(base, /The band's own readings:\nlast 2 days/);
  const all = dataSummary(d, '2026-12-12', NOW, ALL_SHARE);
  // from the first day held (1 Nov) to 12 Dec: 42 days in the table and in the readings
  assert.match(all, /^Last 42 days/m);
  assert.equal(all.split('\n').filter((l) => /^2026-\d\d-\d\d \|/.test(l)).length, 42);
  assert.match(all, /## 2026-11-01\nhr: _100,140,_187/);
  assert.match(all, /age \d+ · max \d+ · effort from/);
  const bare = dataSummary(d, '2026-12-12', NOW, { profile: false, goals: false, days: 14, estimates: false, workouts: false, detail: 7 });
  assert.match(bare, /profile not shared/);
  assert.doesNotMatch(bare, /years|Daily goals|Sleep need|hockey|age \d|effort from/);
  assert.match(bare, /## 2026-12-12\nhr: _100,140,_187/);
});
