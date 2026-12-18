// Run: node --test src/data/questions.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { answered, FRESH, later, questionOfDay, questionsFor, settle, shown } from './questions.ts';
import { addDays, emptyData } from './model.ts';

const TODAY = '2026-12-16';
/** Two weeks of days: resting heart rate 55 every night, today's and yesterday's as given. */
function week({ resting = 55, yesterday = 55 } = {}) {
  const data = emptyData();
  for (let i = 13; i >= 0; i--) {
    const k = addDays(TODAY, -i);
    const day = { date: k, hr: Array(288).fill(0), hrv: Array(288).fill(0), spo2: Array(288).fill(0), stress: Array(288).fill(0), temp: Array(288).fill(0), strength: Array(288).fill(0), steps: Array(48).fill(0), kcal: Array(48).fill(0), active: Array(48).fill(0), totals: { steps: 0, kcal: 0, distanceM: 0 } };
    const r = i === 0 ? resting : i === 1 ? yesterday : 55;
    for (let s = 0; s < 72; s++) day.hr[s] = r + (s % 3);
    data.days[k] = day;
    const start = Date.parse(`${addDays(k, -1)}T23:00:00`);
    data.sleep.push({ start, end: start + 8 * 3_600_000, nap: false, stages: 'l'.repeat(480) });
  }
  return data;
}

test('a usual morning asks nothing; a resting heart rate 5 above the usual asks about the day before', () => {
  assert.deepEqual(questionsFor(week(), TODAY), []);
  assert.deepEqual(questionsFor(week({ resting: 59 }), TODAY), []);
  const q = questionsFor(week({ resting: 61 }), TODAY);
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'causes');
  assert.equal(q[0].day, '2026-12-15');
  assert.equal(q[0].restingUp, 6);
});

test('the day before already in the journal: no question', () => {
  const d = week({ resting: 61 });
  d.tags['2026-12-15'] = { mood: 0, tags: [], note: '' };
  assert.deepEqual(questionsFor(d, TODAY), []);
});

test('resting heart rate up two days: feeling ill comes first; one day is not enough', () => {
  const q = questionsFor(week({ resting: 62, yesterday: 59 }), TODAY);
  assert.equal(q[0].kind, 'sick');
  assert.equal(q[0].restingUp, 7);
  assert.ok(questionsFor(week({ resting: 62 }), TODAY).every((x) => x.kind !== 'sick'));
});

test('the pace: unanswered doubles the wait up to a week, answers halve it down to a day', () => {
  const d = week({ resting: 61 });
  let s = FRESH;
  const q = questionOfDay(d, TODAY, s);
  s = shown(s, q, TODAY);
  // not answered: the next day the wait is 2 days from the day it was shown
  s = settle(s, '2026-12-17');
  assert.equal(s.wait, 2);
  assert.equal(s.next, '2026-12-18');
  assert.equal(questionOfDay(d, '2026-12-17', s), null);
  for (let i = 0; i < 5; i++) s = settle({ ...s, shown: { id: 'x', day: '2026-12-20' } }, '2026-12-21');
  assert.equal(s.wait, 7, 'never longer than a week');
  s = answered(s, q, TODAY);
  assert.equal(s.wait, 3);
  s = answered(s, q, TODAY);
  s = answered(s, q, TODAY);
  assert.equal(s.wait, 1);
  assert.equal(s.next, '2026-12-17');
});

test('answered, "not now" and "don\'t ask this" keep the question away', () => {
  const d = week({ resting: 61 });
  const q = questionOfDay(d, TODAY, FRESH);
  assert.equal(questionOfDay(d, TODAY, answered(FRESH, q, TODAY)), null);
  assert.equal(questionOfDay(d, TODAY, later(FRESH, q, TODAY)), null);
  assert.deepEqual(questionsFor(week({ resting: 61 }), '2026-12-16', answered(FRESH, q, TODAY, true)), []);
  const again = shown(FRESH, q, TODAY);
  assert.equal(questionOfDay(d, TODAY, again)?.id, q.id, 'the same question stays on screen all day');
});
