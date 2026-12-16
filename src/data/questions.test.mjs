// Run: node --test src/data/questions.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { answered, FRESH, later, questionOfDay, questionsFor, settle, shown } from './questions.ts';
import { addDays, emptyData } from './model.ts';

const TODAY = '2026-12-16';
/** A week of days: HRV 60 and resting heart rate 55 every night, today's as given; skin temperature as given per day. */
function week({ hrv = 60, resting = 55, temps = {} } = {}) {
  const data = emptyData();
  for (let i = 9; i >= 0; i--) {
    const k = addDays(TODAY, -i);
    const day = { date: k, hr: Array(288).fill(0), hrv: Array(288).fill(0), spo2: Array(288).fill(0), stress: Array(288).fill(0), temp: Array(288).fill(0), strength: Array(288).fill(0), steps: Array(48).fill(0), kcal: Array(48).fill(0), active: Array(48).fill(0), totals: { steps: 0, kcal: 0, distanceM: 0 } };
    const h = i === 0 ? hrv : 60;
    const r = i === 0 ? resting : 55;
    for (let s = 0; s < 72; s++) { day.hr[s] = r + (s % 3); if (s % 6 === 0) day.hrv[s] = h; day.temp[s] = 34 + (temps[k] ?? 0); }
    data.days[k] = day;
    const start = Date.parse(`${addDays(k, -1)}T23:00:00`);
    data.sleep.push({ start, end: start + 8 * 3_600_000, nap: false, stages: [{ at: start, stage: 'light' }] });
  }
  return data;
}

test('a usual morning asks nothing; a low HRV asks about the day before', () => {
  assert.deepEqual(questionsFor(week(), TODAY), []);
  const q = questionsFor(week({ hrv: 40 }), TODAY);
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'causes');
  assert.equal(q[0].day, '2026-12-15');
  assert.ok(q[0].hrvPct <= -25);
});

test('the day before already in the journal: no question', () => {
  const d = week({ hrv: 40 });
  d.tags['2026-12-15'] = { mood: 0, tags: [], note: '' };
  assert.deepEqual(questionsFor(d, TODAY), []);
});

test('temperature and resting heart rate up two days: feeling ill comes first', () => {
  const d = week({ resting: 62, temps: { [TODAY]: 0.8, '2026-12-15': 0.7 } });
  const q = questionsFor(d, TODAY);
  assert.equal(q[0].kind, 'sick');
});

test('the pace: unanswered doubles the wait up to a week, answers halve it down to a day', () => {
  const d = week({ hrv: 40 });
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
  const d = week({ hrv: 40 });
  const q = questionOfDay(d, TODAY, FRESH);
  assert.equal(questionOfDay(d, TODAY, answered(FRESH, q, TODAY)), null);
  assert.equal(questionOfDay(d, TODAY, later(FRESH, q, TODAY)), null);
  assert.deepEqual(questionsFor(week({ hrv: 40 }), '2026-12-16', answered(FRESH, q, TODAY, true)), []);
  const again = shown(FRESH, q, TODAY);
  assert.equal(questionOfDay(d, TODAY, again)?.id, q.id, 'the same question stays on screen all day');
});
