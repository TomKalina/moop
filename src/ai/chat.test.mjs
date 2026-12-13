// Run: node --test src/ai/chat.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyData } from '../data/model.ts';
import { apiMessages, suggestions } from './chat.ts';

const m = (role, text, extra = {}) => ({ role, text, at: 1, ...extra });

test('the conversation is sent with the data in the instructions, reports as their prompt', () => {
  const out = apiMessages('SYS', 'DATA', [m('user', 'Report of today', { prompt: 'Give me a report' }), m('assistant', 'You slept well.'), m('user', 'And today?')]);
  assert.equal(out[0].role, 'system');
  assert.match(out[0].content, /^SYS\n\n.*\nDATA$/s);
  assert.deepEqual(out.slice(1).map((x) => x.content), ['Give me a report', 'You slept well.', 'And today?']);
});

test('failed answers are left out and the history is cut to start with the owner', () => {
  const long = Array.from({ length: 14 }, (_, i) => m(i % 2 ? 'assistant' : 'user', `t${i}`));
  const out = apiMessages('S', 'D', [...long, m('assistant', '', { error: 'x' })]);
  assert.equal(out[1].role, 'user');
  assert.ok(out.length <= 11);
  assert.ok(!out.some((x) => x.content === ''));
});

test('without data there are still general questions', () => {
  const s = suggestions(emptyData(), '2026-12-12');
  assert.ok(s.length >= 2);
  assert.ok(s.every((x) => x.label && x.prompt));
});
