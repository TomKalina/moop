// Run: node --test src/data/day.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { centreFor, dayAdvice, recoveryTone, strainTarget, weekOf } from './day.ts';

test('the strain a recovery allows', () => {
  assert.equal(strainTarget(90), 80);
  assert.equal(strainTarget(66), 66);
  assert.equal(strainTarget(20), 41);
  assert.equal(strainTarget(99), 84);
  assert.equal(strainTarget(1), 31);
  assert.equal(strainTarget(null), null);
});

test('the middle of the rings by the hour', () => {
  const all = { recovery: true, strain: true };
  assert.equal(centreFor(8, true, all), 'recovery');
  assert.equal(centreFor(14, true, all), 'strain');
  assert.equal(centreFor(21, true, all), 'sleep');
  assert.equal(centreFor(14, true, { recovery: true, strain: false }), 'recovery');
  assert.equal(centreFor(8, true, { recovery: false, strain: true }), 'strain');
  assert.equal(centreFor(21, false, all), 'recovery', 'a past day: its recovery');
  assert.equal(centreFor(21, false, { recovery: false, strain: true }), 'strain');
});

test('colours and advice', () => {
  assert.deepEqual([80, 50, 20].map(recoveryTone), ['ok', 'warn', 'danger']);
  assert.match(dayAdvice(80, 10, 74, true), /train hard/);
  assert.match(dayAdvice(50, 10, 58, true), /normal training/);
  assert.match(dayAdvice(20, 10, 41, true), /rest or move lightly/);
  assert.match(dayAdvice(80, 75, 74, true), /reached today/);
  assert.equal(dayAdvice(null, 10, null, true), null);
  assert.equal(dayAdvice(80, 10, 74, false), null);
});

test('the week strip: today last in the newest week, older days in whole weeks before it', () => {
  const w = weekOf('2026-12-16', '2026-12-16');
  assert.deepEqual([w[0], w[6]], ['2026-12-10', '2026-12-16']);
  assert.deepEqual(weekOf('2026-12-10', '2026-12-16'), w);
  assert.deepEqual(weekOf('2026-12-09', '2026-12-16').slice(5), ['2026-12-08', '2026-12-09']);
});
