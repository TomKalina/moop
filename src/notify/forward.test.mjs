// Run: node --test src/notify/forward.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { forwardKind, KIND, RATE_MS } from './forward.ts';

const ALL = new Set(['calls', 'sms', 'chat', 'email', 'social', 'other']);
const p = (pkg, extra = {}) => ({ pkg, ongoing: false, groupSummary: false, category: null, at: 1000, ...extra });

test('known apps get their kind; WhatsApp is 4, not KakaoTalk 8', () => {
  assert.equal(forwardKind(p('com.whatsapp'), 'cz.kaln.moop', ALL, [], new Map()), KIND.whatsapp);
  assert.equal(KIND.whatsapp, 4);
  assert.equal(forwardKind(p('org.telegram.messenger'), 'cz.kaln.moop', ALL, [], new Map()), KIND.telegram);
  assert.equal(forwardKind(p('com.google.android.gm'), 'cz.kaln.moop', ALL, [], new Map()), KIND.gmail);
});

test('a ringing call is a call, even while ongoing; other ongoing ones are quiet', () => {
  assert.equal(forwardKind(p('com.google.android.dialer', { ongoing: true, category: 'call' }), 'x', ALL, [], new Map()), KIND.call);
  assert.equal(forwardKind(p('com.spotify.music', { ongoing: true, category: 'transport' }), 'x', ALL, [], new Map()), null);
});

test('own notifications, group summaries and quiet categories are skipped', () => {
  assert.equal(forwardKind(p('cz.kaln.moop'), 'cz.kaln.moop', ALL, [], new Map()), null);
  assert.equal(forwardKind(p('com.whatsapp', { groupSummary: true }), 'x', ALL, [], new Map()), null);
  assert.equal(forwardKind(p('com.android.vending', { category: 'progress' }), 'x', ALL, [], new Map()), null);
});

test('switched-off groups stay quiet; unknown apps are "other"', () => {
  assert.equal(forwardKind(p('com.whatsapp'), 'x', new Set(['calls']), [], new Map()), null);
  assert.equal(forwardKind(p('com.example.shop'), 'x', ALL, [], new Map()), KIND.other);
  assert.equal(forwardKind(p('com.example.shop'), 'x', new Set(['chat']), [], new Map()), null);
});

test('a kind the band does not list falls back to "other", or nothing', () => {
  assert.equal(forwardKind(p('org.telegram.messenger'), 'x', ALL, [0, 1, 4, 128], new Map()), KIND.other);
  assert.equal(forwardKind(p('org.telegram.messenger'), 'x', ALL, [0, 1, 4], new Map()), null);
});

test('one buzz per app within the rate limit', () => {
  const last = new Map();
  assert.equal(forwardKind(p('com.whatsapp', { at: 1000 }), 'x', ALL, [], last), KIND.whatsapp);
  assert.equal(forwardKind(p('com.whatsapp', { at: 1000 + RATE_MS - 1 }), 'x', ALL, [], last), null);
  assert.equal(forwardKind(p('org.telegram.messenger', { at: 1500 }), 'x', ALL, [], last), KIND.telegram);
  assert.equal(forwardKind(p('com.whatsapp', { at: 1000 + RATE_MS }), 'x', ALL, [], last), KIND.whatsapp);
});
