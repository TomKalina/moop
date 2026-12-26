// Run: node --test src/data/autoUpdate.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calm, chosenOfficial, cutShort, decide, failed, givenUp, looks, seen, TOLD, tried, TRIES, turned, underWay } from './autoUpdate.ts';

const V = (v) => `MOOP-I7W3-${v}`;
const MOY = 'MOY-I7W3-1.3.2';
const at = (h, m = 0) => new Date(2026, 11, 26, h, m).getTime();
const on = turned({ on: false }, true, V('0.7.14'));
const offer = (v, auto = true) => ({ version: V(v), auto });
const good = { battery: 80, least: 50, free: true };

test('nothing happens unless the owner allowed it, and nothing at night', () => {
  assert.equal(looks({ on: false }, V('0.7.14'), at(12)), false);
  assert.equal(looks(on, V('0.7.14'), at(12)), true);
  assert.equal(looks(on, V('0.7.14'), at(3)), false);
  assert.equal(looks(on, V('0.7.14'), at(21)), false);
  assert.equal(looks(on, undefined, at(12)), false);
  assert.deepEqual(seen({ on: false }, V('0.7.14'), at(12)), { on: false });
  assert.deepEqual(underWay({ on: false }, V('0.7.15')), { on: false });
});

test('a server with nothing to install is asked again after six hours', () => {
  const a = { ...on, lookedAt: at(10) };
  assert.equal(looks(a, V('0.7.14'), at(15)), false);
  assert.equal(looks(a, V('0.7.14'), at(16)), true);
  assert.equal(looks(a, V('0.7.14'), at(9, 30)), true);
});

test('only a newer version the server marks for it is installed, compared number by number', () => {
  assert.equal(decide(on, V('0.7.14'), offer('0.7.15'), good), 'install');
  assert.equal(decide(on, V('0.7.9'), offer('0.7.10'), good), 'install');
  assert.equal(decide(on, V('0.7.14'), offer('0.7.15', false), good), 'no');
  assert.equal(decide(on, V('0.7.14'), offer('0.7.14'), good), 'no');
  assert.equal(decide(on, V('0.7.14'), offer('0.7.9'), good), 'no');
});

test('it waits for the battery and for the end of an effort', () => {
  assert.equal(decide(on, V('0.7.14'), offer('0.7.15'), { ...good, battery: 49 }), 'charge');
  assert.equal(decide(on, V('0.7.14'), offer('0.7.15'), { ...good, battery: undefined }), 'charge');
  assert.equal(decide(on, V('0.7.14'), offer('0.7.15'), { ...good, free: false }), 'wait');
  const hr = new Array(288).fill(0);
  hr[12 * 12] = 130;
  assert.equal(calm(hr, at(12, 3)), false);
  assert.equal(calm(hr, at(12, 20)), false);
  assert.equal(calm(hr, at(12, 25)), true);
  assert.equal(calm(undefined, at(12)), true);
});

test('an update cut short on the official firmware goes on at any hour; one that went through is told', () => {
  const cut = seen(underWay(tried(on, V('0.7.15')), V('0.7.15')), MOY, at(12));
  assert.equal(cutShort(cut, MOY), true);
  assert.equal(cut.bad, undefined);
  assert.equal(looks({ ...cut, lookedAt: at(2) }, MOY, at(3)), true);
  assert.equal(decide(cut, MOY, offer('0.7.15'), good), 'install');
  const through = seen(underWay(cut, V('0.7.15'), true), V('0.7.15'), 5);
  assert.deepEqual([through.started, through.ran, through.tries, through.last, through.tell], [undefined, V('0.7.15'), undefined, { version: V('0.7.15'), at: 5 }, TOLD.done]);
});

test('an update by hand is not told as MOOP\'s own, and goes on when it was cut short', () => {
  const hand = underWay(on, V('0.7.15'));
  assert.equal(cutShort(hand, MOY), true);
  assert.equal(cutShort(hand, V('0.7.14')), false);
  const through = seen(underWay(hand, V('0.7.15'), true), V('0.7.15'), 5);
  assert.deepEqual([through.ran, through.started, through.tell, through.last], [V('0.7.15'), undefined, undefined, undefined]);
});

test('three tries of a version, then never again by itself; the next version starts anew', () => {
  let a = on;
  for (let i = 1; i <= TRIES; i++) {
    assert.equal(decide(a, V('0.7.14'), offer('0.7.15'), good), 'install');
    a = failed(tried(a, V('0.7.15')), V('0.7.15'));
    assert.equal(a.tell, i < TRIES ? undefined : TOLD.failed);
  }
  a = seen(a, V('0.7.14'), at(12));
  assert.equal(a.ran, V('0.7.14'));
  assert.equal(decide(a, V('0.7.14'), offer('0.7.15'), good), 'no');
  assert.equal(decide(a, V('0.7.14'), offer('0.7.16'), good), 'install');
  assert.equal(tried(a, V('0.7.16')).tries.n, 1);
  // one that ended before it touched the band (the download, the read before it) is no try
  assert.equal(failed(a, V('0.7.16')), a);
});

test('after the last try on the official firmware the band is read as usual again', () => {
  const cut = { ...underWay(on, V('0.7.15')), tries: { version: V('0.7.15'), n: TRIES } };
  assert.equal(decide(cut, MOY, offer('0.7.15'), good), 'no');
  const a = seen(givenUp(cut), MOY, at(12));
  assert.equal(cutShort(a, MOY), false);
  assert.equal(looks(a, MOY, at(12)), false);
  assert.equal(a.tell, TOLD.failed);
  assert.equal(a.bad, undefined);
});

test('a version the band gave up is not installed again, a newer one is', () => {
  for (const before of [{ ...on, ran: V('0.7.15') }, failed(underWay(tried(on, V('0.7.15')), V('0.7.15'), true), V('0.7.15'))]) {
    const a = seen(before, MOY, at(12));
    assert.deepEqual([a.bad, a.ran, a.started, a.tell], [V('0.7.15'), undefined, undefined, TOLD.gaveUp]);
    assert.equal(seen(a, MOY, at(13)), a);
    assert.equal(looks(a, MOY, at(12)), true);
    assert.equal(decide(a, MOY, offer('0.7.15'), good), 'no');
    assert.equal(decide(a, MOY, offer('0.7.16'), good), 'install');
    // an older one put back by hand: still not the bad one
    assert.equal(decide(seen(a, V('0.7.14'), at(13)), V('0.7.14'), offer('0.7.15'), good), 'no');
    // the bad one put back by hand: the owner wants it
    assert.equal(seen(a, V('0.7.15'), at(13)).bad, undefined);
  }
});

test('the official firmware chosen by the owner is left alone', () => {
  const a = seen(chosenOfficial(on), MOY, at(12));
  assert.equal(a.tell, undefined);
  assert.equal(looks(a, MOY, at(12)), false);
  assert.equal(looks(turned({ on: false }, true, MOY), MOY, at(12)), false);
});

test('an older one put back by hand: the version before does not come back by itself, a newer one does', () => {
  const before = { ...on, ran: V('0.7.15') };
  for (const b of [before, underWay(before, V('0.7.14'), true)]) {
    const a = seen(b, V('0.7.14'), at(12));
    assert.deepEqual([a.ran, a.started, a.bad, a.tell], [V('0.7.14'), undefined, V('0.7.15'), undefined]);
    assert.equal(decide(a, V('0.7.14'), offer('0.7.15'), good), 'no');
    assert.equal(decide(a, V('0.7.14'), offer('0.7.16'), good), 'install');
    // the next read keeps it
    assert.equal(seen(a, V('0.7.14'), at(13)), a);
  }
});
