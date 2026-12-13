// Run: node --test src/ai/client.test.mjs — the answer read from a provider's reply, with fetch replaced.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { askAi, EmptyAnswer } from './client.ts';

const cfg = { baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'k', model: 'openrouter/auto' };
let sent = null;
const MSGS = [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }];
const reply = (body, status = 200) => { globalThis.fetch = async (_url, init) => { sent = JSON.parse(init.body); return { ok: status < 400, status, json: async () => body }; }; };

test('a plain answer, with room and low thinking asked of OpenRouter', async () => {
  reply({ choices: [{ finish_reason: 'stop', message: { content: ' Slept well. ' } }] });
  assert.equal(await askAi(cfg, MSGS), 'Slept well.');
  assert.ok(sent.max_tokens >= 4000);
  assert.deepEqual(sent.reasoning, { effort: 'low' });
});

test('no reasoning field for other providers', async () => {
  reply({ choices: [{ message: { content: 'ok' } }] });
  await askAi({ ...cfg, baseUrl: 'https://api.openai.com/v1' }, MSGS);
  assert.equal(sent.reasoning, undefined);
});

test('an answer in parts', async () => {
  reply({ choices: [{ message: { content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] } }] });
  assert.equal(await askAi(cfg, MSGS), 'ab');
});

test('a model that only thought is an empty answer with its reason', async () => {
  reply({ choices: [{ finish_reason: 'length', message: { content: null, reasoning: '…' } }] });
  await assert.rejects(askAi(cfg, MSGS), (e) => e instanceof EmptyAnswer && e.reason === 'length');
});

test('an error in a 200 reply is an error', async () => {
  reply({ error: { message: 'No endpoints found' } });
  await assert.rejects(askAi(cfg, MSGS), /No endpoints found/);
});
