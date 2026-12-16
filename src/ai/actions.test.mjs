// Run: node --test src/ai/actions.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { actionsPrompt, parseActions, resolveSport } from './actions.ts';

test('proposals are read off the end of an answer, and the answer keeps only its text', () => {
  const answer = [
    'Your CrossFit on Sunday is missing. I can add it.',
    '',
    '[[add_workout sport="CrossFit" date="2026-12-14" start="18:00" minutes="105"]]',
    '[[change_sport date="2026-12-11" start="1:59" sport="hiit"]]',
    '[[delete_workout date="2026-12-08" start="07:15"]]',
    '[[remember text="Trains CrossFit on Mondays and Wednesdays."]]',
    '[[add_workout sport="Climbing" date="2026-12-13" start="10:00" minutes="60"]]',
    '[[add_workout sport="Yoga" date="tomorrow" start="10:00" minutes="60"]]',
    '[[launch_rocket now="yes"]]',
    '[[set_goals steps="10000" minutes="45" kcal="3"]]',
    '[[set_goals steps="lots"]]',
  ].join('\n');
  const { text, actions } = parseActions(answer, [{ id: 2001, name: 'climbing' }]);
  assert.equal(text, 'Your CrossFit on Sunday is missing. I can add it.');
  assert.deepEqual(actions, [
    { kind: 'add', sport: 'CrossFit', type: 1001, date: '2026-12-14', start: '18:00', minutes: 105 },
    { kind: 'sport', date: '2026-12-11', start: '01:59', sport: 'hiit', type: 78 },
    { kind: 'delete', date: '2026-12-08', start: '07:15' },
    { kind: 'remember', text: 'Trains CrossFit on Mondays and Wednesdays.' },
    { kind: 'add', sport: 'Climbing', type: 2001, date: '2026-12-13', start: '10:00', minutes: 60 },
    { kind: 'goals', steps: 10000, minutes: 45 },
  ]);
});

test('sport names: the band\'s and MOOP\'s kinds, the owner\'s own; a new name is null; the band\'s guesses never', () => {
  assert.equal(resolveSport('Hockey'), 101);
  assert.equal(resolveSport(' bjj '), 1004);
  assert.equal(resolveSport('Running (detected)'), null);
  assert.equal(resolveSport('Sauna'), null);
  assert.equal(resolveSport('Sauna', [{ id: 2003, name: 'Sauna' }]), 2003);
});

test('the instructions name the time and the sports', () => {
  const p = actionsPrompt(['Hockey', 'CrossFit'], new Date(2026, 11, 14, 21, 5));
  assert.match(p, /^It is now 2026-12-14 21:05/);
  assert.match(p, /Hockey, CrossFit/);
  assert.match(p, /never say a change is done/);
  assert.match(p, /save it with remember: it is\nkept at once/);
});

test('follow-up questions: at most three, out of the text, empty ones dropped', () => {
  const r = parseActions(['Your HRV dipped after the late meal.', '[[next q="Why does a late meal lower HRV?"]]', '[[next q=" "]]',
    '[[next q="How did I sleep this week?"]]', '[[next q="What should I eat in the evening?"]]', '[[next q="One too many"]]'].join('\n'));
  assert.equal(r.text, 'Your HRV dipped after the late meal.');
  assert.deepEqual(r.next, ['Why does a late meal lower HRV?', 'How did I sleep this week?', 'What should I eat in the evening?']);
  assert.deepEqual(r.actions, []);
});
