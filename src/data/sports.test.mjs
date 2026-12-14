// Run: node --test src/data/sports.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sportsFirst, toggleSport } from './model.ts';

test('a favourite is added at the end and taken out again', () => {
  assert.deepEqual(toggleSport(undefined, 101), [101]);
  assert.deepEqual(toggleSport([101], 13), [101, 13]);
  assert.deepEqual(toggleSport([101, 13], 101), [13]);
});

test('favourites first, kept to what the band can record; the fallback while there are none', () => {
  assert.deepEqual(sportsFirst([101, 13], [1, 2]), [101, 13]);
  assert.deepEqual(sportsFirst([], [1, 2]), [1, 2]);
  assert.deepEqual(sportsFirst(undefined, [1, 2]), [1, 2]);
  // the band records no hockey: only fitness is left of the favourites
  assert.deepEqual(sportsFirst([101, 13], [1, 2], [1, 2, 13]), [13]);
  // none of the favourites can be recorded: the fallback, also kept to the band's list
  assert.deepEqual(sportsFirst([101], [1, 2, 99], [1, 2, 13]), [1, 2]);
});
