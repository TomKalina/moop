// Run: node --test src/data/today.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardOrder, DEFAULT_LAYOUT, hiddenCards, moveCard, toggleCard, toggleTile, visibleCards } from './today.ts';

test('by default every card but strain and sleep, the AI assistant and guided breathing', () => {
  assert.deepEqual(visibleCards(undefined), ['question', 'effort', 'words', 'activity', 'sleep', 'values', 'trends', 'workouts', 'journal']);
});

test('a layout saved before version 2 gets the strain card hidden once; switched on again it stays', () => {
  const old = { order: ['effort', 'strain', 'sleep'], hidden: ['ai'], hiddenTiles: [] };
  assert.ok(!visibleCards(old).includes('strain'));
  assert.deepEqual(hiddenCards(old), ['ai', 'strain']);
  const back = toggleCard(old, 'strain', true);
  assert.equal(back.v, 2);
  assert.ok(visibleCards(back).includes('strain'));
  assert.ok(!visibleCards(back).includes('ai'));
});

test('moving and hiding cards; a card a later version adds finds its place', () => {
  let l = moveCard(undefined, 'sleep', -1);
  l = moveCard(l, 'sleep', -1);
  l = moveCard(l, 'sleep', -1);
  assert.deepEqual(cardOrder(l).slice(0, 5), ['question', 'effort', 'sleep', 'words', 'strain']);
  l = toggleCard(l, 'strain', true);
  assert.equal(moveCard(l, 'question', -1), l, 'the first stays first');
  l = toggleCard(l, 'trends', false);
  l = toggleCard(l, 'ai', true);
  assert.ok(!visibleCards(l).includes('trends'));
  assert.ok(visibleCards(l).includes('ai'));
  // an old layout without the journal and with a card that no longer exists
  const old = { ...DEFAULT_LAYOUT, order: ['sleep', 'gone', 'effort'] };
  const o = cardOrder(old);
  assert.equal(o.length, 12);
  assert.equal(o[0], 'question', 'a new card with nothing before it by default goes first');
  assert.equal(o[1], 'sleep');
  assert.equal(o.indexOf('words'), o.indexOf('effort') + 1, 'the day in words right after effort, as by default');
  assert.equal(o.indexOf('strain'), o.indexOf('words') + 1, 'then strain');
  assert.equal(o.indexOf('values'), o.indexOf('sleep') + 1, 'values right after sleep, as by default');
  assert.deepEqual(toggleTile(toggleTile(undefined, 'spo2', false), 'hr', false).hiddenTiles, ['spo2', 'hr']);
  assert.deepEqual(toggleTile({ ...DEFAULT_LAYOUT, hiddenTiles: ['spo2'] }, 'spo2', true).hiddenTiles, []);
});
