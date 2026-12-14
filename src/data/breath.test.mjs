// Run: node --test src/data/breath.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fullness, phaseAt, RHYTHMS } from './breath.ts';

const calm = RHYTHMS.find((r) => r.id === 'calm');
const box = RHYTHMS.find((r) => r.id === 'box');

test('calm breathing: 4 s in, 6 s out, then again', () => {
  assert.equal(phaseAt(calm, 0).phase, 'in');
  assert.equal(phaseAt(calm, 3999).phase, 'in');
  assert.equal(phaseAt(calm, 4000).phase, 'out');
  assert.equal(phaseAt(calm, 10_000).phase, 'in');
  assert.equal(phaseAt(calm, 10_000).round, 1);
  assert.equal(phaseAt(calm, 7000).progress, 0.5);
});

test('box breathing holds full and rests empty', () => {
  assert.equal(phaseAt(box, 5000).phase, 'hold');
  assert.equal(phaseAt(box, 13_000).phase, 'rest');
  assert.equal(fullness('hold', 0.3), 1);
  assert.equal(fullness('rest', 0.3), 0);
  assert.equal(fullness('out', 0.25), 0.75);
});

test('the paced rhythm slows down to a target set by recovery', async () => {
  const { pacedRhythm, phasesOf, phaseAt } = await import('./breath.ts');
  const low = pacedRhythm(20);
  assert.deepEqual(phasesOf(low, 0).map((p) => p.s), [4, 4]);
  assert.deepEqual(phasesOf(low, 6).map((p) => p.s), [4, 8]);
  assert.deepEqual(phasesOf(pacedRhythm(80), 10).map((p) => p.s), [4, 6]);
  // round 0 is 8 s long, so 8.5 s is in the breath in of round 1
  const at = phaseAt(low, 8500);
  assert.equal(at.round, 1);
  assert.equal(at.phase, 'in');
});
