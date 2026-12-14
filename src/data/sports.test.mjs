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

test('own sports: added once by name, a new number each, a favourite at once', async () => {
  const { addCustomSport, emptyData } = await import('./model.ts');
  let d = addCustomSport(emptyData(), '  Climbing   wall ');
  d = addCustomSport(d, 'climbing WALL');
  d = addCustomSport(d, 'Yoga nidra');
  assert.deepEqual(d.customSports, [{ id: 2001, name: 'Climbing wall' }, { id: 2002, name: 'Yoga nidra' }]);
  assert.deepEqual(d.sports, [2001, 2002]);
  assert.equal(addCustomSport(d, '   '), d);
});

test('taking a sport off the lists: an unused own sport goes, anything else is hidden and comes back', async () => {
  const { addCustomSport, emptyData, removeSport, restoreSport } = await import('./model.ts');
  let d = addCustomSport(addCustomSport(emptyData(), 'Climbing'), 'Sauna');
  d.workouts = [{ start: 1, end: 2, seconds: 1, type: 2002, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: [] }];
  d = removeSport(d, 2001);
  assert.deepEqual(d.customSports.map((c) => c.id), [2002]);
  d = removeSport(removeSport(d, 2002), 4);
  assert.deepEqual(d.customSports.map((c) => c.id), [2002], 'a used one keeps its name');
  assert.deepEqual(d.hiddenSports, [2002, 4]);
  assert.deepEqual(d.sports, []);
  assert.deepEqual(restoreSport(d, 4).hiddenSports, [2002]);
});

test('a workout started as a stand-in kind is filed under the sport picked; any record can change its sport', async () => {
  const { emptyData, putWorkout, setWorkoutSport } = await import('./model.ts');
  const { bandKind, sportName } = await import('./sportNames.ts');
  assert.equal(bandKind(1001), 78); // CrossFit on the band: HIIT
  assert.equal(bandKind(2001), 18); // an own sport: free training
  assert.equal(bandKind(101), 101);
  const w = (start, type, extra = {}) => ({ start, end: start + 3_600_000, seconds: 3600, type, steps: 0, distanceM: 0, kcal: 0, goalType: 255, goalValue: 0, hr: [], ...extra });
  let d = emptyData();
  d.relabel = [{ at: 1_000_000, type: 1001 }];
  // the band's record starts a minute later than the tap
  d = putWorkout(d, w(1_060_000, 78));
  assert.equal(d.workouts[0].type, 1001);
  assert.deepEqual(d.relabel, []);
  // a detected walk at that time keeps its kind
  d.relabel = [{ at: 5_000_000, type: 1001 }];
  d = putWorkout(d, w(5_000_000, 252, { detected: true }));
  assert.equal(d.workouts[1].type, 252);
  d = setWorkoutSport(d, 5_000_000, 1004);
  assert.equal(d.workouts[1].type, 1004);
  assert.equal(sportName(1004), 'BJJ');
  assert.equal(sportName(2001, [{ id: 2001, name: 'Climbing' }]), 'Climbing');
});
