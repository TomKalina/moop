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
