// Run: node --test src/data/habits.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { habitEffects, markLogged, toggleHabit } from './habits.ts';
import { addDays, emptyData } from './model.ts';

const TODAY = '2026-12-12';

/** 20 logged days; alcohol on every other one, and the night after an alcohol day is 90 minutes shorter. */
function month() {
  let d = emptyData();
  for (let ago = 20; ago >= 1; ago--) {
    const key = addDays(TODAY, -ago);
    d = ago % 2 ? toggleHabit(d, key, 'alcohol', true) : markLogged(d, key);
  }
  for (let ago = 20; ago >= 0; ago--) {
    const key = addDays(TODAY, -ago);
    const drank = (ago + 1) % 2 === 1;
    const minutes = drank ? 360 : 450;
    const start = new Date(`${addDays(key, -1)}T23:00:00`).getTime();
    d.sleep.push({ start, end: start + minutes * 60_000, stages: 'l'.repeat(minutes), nap: false });
  }
  return d;
}

test('toggling keeps one entry per day', () => {
  let d = toggleHabit(emptyData(), TODAY, 'alcohol', true);
  d = toggleHabit(d, TODAY, 'alcohol', true);
  assert.deepEqual(d.tags[TODAY].tags, ['alcohol']);
  d = toggleHabit(d, TODAY, 'alcohol', false);
  assert.deepEqual(d.tags[TODAY].tags, []);
});

test('a habit before shorter nights shows a lower sleep score', () => {
  const e = habitEffects(month(), TODAY);
  assert.equal(e.length, 1);
  assert.equal(e[0].habit, 'alcohol');
  assert.equal(e[0].withDays, 10);
  assert.ok(e[0].sleep < 0, `sleep difference ${e[0].sleep}`);
});

test('too few days give nothing', () => {
  let d = emptyData();
  d = toggleHabit(d, addDays(TODAY, -1), 'alcohol', true);
  assert.deepEqual(habitEffects(d, TODAY), []);
});

test('"none of them": on clears the habits and logs the day, off un-logs it', async () => {
  const { noneOfThem, toggleHabit } = await import('./habits.ts');
  const { emptyData } = await import('./model.ts');
  let d = toggleHabit(emptyData(), '2026-12-17', 'alcohol', true);
  d = noneOfThem(d, '2026-12-17', true);
  assert.deepEqual(d.tags['2026-12-17'].tags, []);
  d = noneOfThem(d, '2026-12-17', false);
  assert.equal(d.tags['2026-12-17'], undefined);
});
