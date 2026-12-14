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
