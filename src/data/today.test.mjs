// Run: node --test src/data/today.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardOrder, DEFAULT_LAYOUT, moveCard, toggleCard, toggleTile, visibleCards } from './today.ts';

test('by default every card but the AI assistant and guided breathing', () => {
  assert.deepEqual(visibleCards(undefined), ['effort', 'strain', 'activity', 'sleep', 'values', 'trends', 'workouts', 'journal']);
});

test('moving and hiding cards; a card a later version adds finds its place', () => {
  let l = moveCard(undefined, 'sleep', -1);
  l = moveCard(l, 'sleep', -1);
  assert.deepEqual(cardOrder(l).slice(0, 4), ['effort', 'sleep', 'strain', 'activity']);
  assert.equal(moveCard(l, 'effort', -1), l, 'the first stays first');
  l = toggleCard(l, 'trends', false);
  l = toggleCard(l, 'ai', true);
  assert.ok(!visibleCards(l).includes('trends'));
  assert.ok(visibleCards(l).includes('ai'));
  // an old layout without the journal and with a card that no longer exists
  const old = { ...DEFAULT_LAYOUT, order: ['sleep', 'gone', 'effort'] };
  const o = cardOrder(old);
  assert.equal(o.length, 10);
  assert.equal(o[0], 'sleep');
  assert.equal(o.indexOf('strain'), o.indexOf('effort') + 1, 'strain right after effort, as by default');
  assert.equal(o.indexOf('values'), o.indexOf('sleep') + 1, 'values right after sleep, as by default');
  assert.deepEqual(toggleTile(toggleTile(undefined, 'spo2', false), 'hr', false).hiddenTiles, ['spo2', 'hr']);
  assert.deepEqual(toggleTile({ ...DEFAULT_LAYOUT, hiddenTiles: ['spo2'] }, 'spo2', true).hiddenTiles, []);
});
