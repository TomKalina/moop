// Run: node --test src/ai/context.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyData } from '../data/model.ts';
import { dataSummary, systemPrompt, userPrompt } from './context.ts';

const NOW = new Date('2026-12-12T12:00:00+01:00').getTime();

test('the summary holds 14 days and nothing that identifies the band', () => {
  const d = emptyData();
  d.band = { ...d.band, id: 'EC:4B:12:37:FD:F8', name: 'WOWME Vital', firmware: 'MOY-I7W3-1.3.1' };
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
  assert.match(userPrompt('question', 'SUMMARY', ' Why am I tired? '), /^SUMMARY\n\nWhy am I tired\?$/);
  assert.match(userPrompt('week', 'S'), /last 7 days/);
});
