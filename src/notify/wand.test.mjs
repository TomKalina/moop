// Run: node --test src/notify/wand.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shakeCounter, validHook } from './wand.ts';

/** Manual timers: `run()` fires the pending one. */
function manual() {
  let pending = null;
  return { set: (fn) => { pending = fn; return 1; }, clear: () => { pending = null; }, run: () => { const fn = pending; pending = null; fn?.(); } };
}

test('shakes close together are counted once they settle', () => {
  const t = manual();
  const got = [];
  const shake = shakeCounter((n) => got.push(n), t);
  shake(0); shake(300);
  t.run();
  shake(5000);
  t.run();
  assert.deepEqual(got, [2, 1]);
});

test('more than three shakes count as three', () => {
  const t = manual();
  const got = [];
  const shake = shakeCounter((n) => got.push(n), t);
  for (let i = 0; i < 5; i++) shake(i * 100);
  t.run();
  assert.deepEqual(got, [3]);
});

test('only http and https addresses', () => {
  assert.ok(validHook('http://homeassistant.local:8123/api/webhook/lights'));
  assert.ok(validHook('https://example.com/hook'));
  assert.ok(!validHook('javascript:alert(1)'));
  assert.ok(!validHook('intent://x'));
  assert.ok(!validHook(''));
});
