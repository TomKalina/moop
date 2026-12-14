// Run: node --test src/data/vibes.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { levelOf, VIBES } from './vibes.ts';

test('every rhythm has steps that last', () => {
  for (const v of VIBES) for (const k of [0, 30, 100]) {
    const steps = v.steps(k);
    assert.ok(steps.length > 0, v.id);
    assert.ok(steps.every((s) => s.ms >= 150), `${v.id} round ${k}`);
  }
});

test('rising gets faster and stronger, then steady', () => {
  const rise = VIBES.find((v) => v.id === 'rise');
  assert.ok(rise.steps(0)[0].ms > rise.steps(50)[0].ms);
  assert.equal(rise.steps(0)[0].level, 1);
  assert.equal(rise.steps(50)[0].level, 3);
  assert.equal(rise.steps(70).length, 1);
});

test('the chosen strength caps a step', () => {
  assert.equal(levelOf({ on: true, level: 3, ms: 500 }, 2), 2);
  assert.equal(levelOf({ on: true, level: 1, ms: 500 }, 3), 1);
});
