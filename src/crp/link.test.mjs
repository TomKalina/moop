// Run: node --test src/crp/link.test.mjs
// The connection kept up (link.ts) and the pairing settled (pairing.ts) against a pretend phone and band that fail in every way
// seen or read about: on a clock of the test's own, so that minutes of trying take no time.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { LinkLost } from './band.ts';
import { BandLink } from './link.ts';
import { frame } from './protocol.ts';

const flush = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r)); };
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-22T10:00:00Z') }));
afterEach(() => mock.timers.reset());
/** Time passes in the app on screen. */
async function pass(seconds) {
  await flush();
  for (let i = 0; i < seconds * 10; i++) { mock.timers.tick(100); await flush(); }
}
const later = (ms) => new Promise((r) => setTimeout(r, ms));
const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0));

function world(o = {}) {
  const w = {
    /** The band: its firmware, the key of the phone it keeps, whether it can be reached, and what a press of its button does. */
    firmware: 'MOOP-I7W3-0.7.7', keeps: 'k1', near: true, presses: true, tellsBonded: true,
    /** What a pairing that does not fit does to the link: 'drop', 'locked', 'silent' or 'anew' (Android pairs by itself, the band
     * waits for its button); how the link ends at the edge of the range. */
    misfit: 'drop', edge: 0, mute: false, bondDrops: false,
    /** The phone: the key it keeps, and whether the app is on screen. */
    key: 'k1', attended: true, stored: 'MOOP-I7W3-0.7.6',
    links: 0, most: 0, opened: 0, buzzed: 0, forgotten: 0, confirmed: 0, says: [], log: [], conn: 'off', pairing: false, live: null,
    ...o,
  };
  const target = {
    id: 'aa', name: 'WOWME Vital', known: true,
    async open(b, stop) {
      let over = false;
      const ended = new Promise((_, no) => { void stop.then(() => no(new Error('stopped'))); });
      ended.catch(() => {});
      // the band holds one connection: while it does, nobody finds it
      if (!w.near || w.links) { await Promise.race([later(20_000), ended]); throw new Error('connect: no answer in 20 s'); }
      w.links++; w.opened++;
      w.most = Math.max(w.most, w.links);
      const end = (status) => { if (over) return; over = true; w.links--; w.live = null; b.handlers.disconnected(status); };
      w.live = { end };
      const fits = w.key && w.key === w.keeps;
      const wrong = w.key && w.keeps && !fits;
      let encrypted = false;
      let waiting = false;
      try {
        await Promise.race([later(300), ended]);
        if (wrong && w.misfit === 'drop') { end(5); throw new LinkLost(5); }
        if (w.edge > 0) { w.edge--; end(8); throw new LinkLost(8); }
      } catch (e) { end(0); throw e; }
      if (fits) setTimeout(() => { encrypted = true; }, 1_000);
      if (wrong && w.misfit === 'anew') {
        w.buzzed++; waiting = true;
        // the press: the band drops the phone it kept, then the two agree on new keys
        setTimeout(() => { waiting = false; if (w.presses && !over) w.keeps = null; }, w.presses ? 12_000 : 25_000);
        if (w.presses) setTimeout(() => { if (!over) { w.key = w.keeps = 'new'; encrypted = true; } }, 15_000);
      }
      const answer = (g, c, p) => setTimeout(() => { if (!over && !w.mute) b.handlers.reply(frame(g, c, p)); }, 50);
      b.transport = {
        id: 'aa', name: 'WOWME Vital',
        async write(f) {
          if (over) throw new Error('The band is not connected.');
          if (wrong && w.misfit === 'silent') return;
          const [g, c] = [f[4], f[5]];
          if (g === 3 && c === 3) answer(3, 3, ascii(w.firmware));
          if (!w.firmware.startsWith('MOOP')) return;
          const needed = !!w.keeps && !encrypted;
          if (g === 0x20 && c === 8) answer(0x20, 8, [needed ? 1 : 0, encrypted ? 1 : 0, waiting ? 1 : 0, ...(w.tellsBonded ? [w.keeps ? 1 : 0, 1, 0] : [])]);
          if (g === 4 && c === 0x12) { w.confirmed++; answer(4, 0x12, [0]); }
        },
        async readBattery() { return null; },
        async readSteps() { return null; },
        async bonded() { return !!w.key; },
        async bond() {
          w.buzzed++;
          await later(w.presses ? 4_000 : 25_000);
          if (over) return new Promise(() => {});
          if (!w.presses) { if (w.bondDrops) end(19); throw new Error('refused'); }
          w.key = w.keeps = `k${w.buzzed + 1}`;
          encrypted = true;
        },
        disconnect() { setTimeout(() => end(0), 200); },
      };
      return { id: 'aa', name: 'WOWME Vital' };
    },
    async bonded() { return !!w.key; },
    async forget() { w.key = null; w.forgotten++; },
  };
  const link = new BandLink({
    firmware: () => w.stored,
    attended: () => w.attended,
    note: (t) => w.log.push(t),
    prepare: (b) => { b.gapMs = 0; },
    conn: (s) => { w.conn = s; },
    pairing: (on) => { w.pairing = on; },
    ready: () => {},
    closed: () => {},
    problem: (p) => w.says.push(typeof p === 'string' ? p : p.message),
  });
  return { w, link, target };
}

test('a pairing that fits: connected, no button, the new firmware confirmed', async () => {
  const { w, link, target } = world();
  void link.connect(target, true);
  await pass(5);
  assert.equal(w.conn, 'on');
  assert.deepEqual([w.buzzed, w.forgotten, w.says], [0, 0, []]);
  assert.equal(link.band.connected, true);
});

test('a link that drops while the pairing is settled is not kept as connected, and the next one works', async () => {
  const { w, link, target } = world();
  void link.connect(target, true);
  await pass(0.7);
  assert.equal(w.conn, 'connecting');
  w.live.end(8);
  await pass(0.5);
  assert.equal(w.conn, 'off');
  assert.equal(link.band, null);
  await pass(5);
  assert.equal(w.conn, 'on');
  assert.deepEqual([w.opened, w.buzzed, w.forgotten], [2, 0, 0]);
});

for (const misfit of ['drop', 'locked', 'silent']) {
  test(`a pairing that does not fit (${misfit}): dropped after three connections, then one press of the button`, async () => {
    const { w, link, target } = world({ key: 'old', misfit });
    void link.connect(target, true);
    await pass(75);
    assert.equal(w.conn, 'on');
    assert.deepEqual([w.forgotten, w.buzzed, w.key === w.keeps], [1, 1, true]);
    assert.equal(w.opened, 4);
  });
}

test('Android pairs anew by itself: its pairing is waited for, not given up in the middle', async () => {
  const { w, link, target } = world({ key: 'old', misfit: 'anew' });
  void link.connect(target, true);
  await pass(5);
  assert.deepEqual([w.conn, w.pairing], ['connecting', true]);
  await pass(15);
  assert.deepEqual([w.conn, w.pairing, w.opened, w.buzzed, w.forgotten], ['on', false, 1, 1, 0]);
  assert.ok(w.log.includes('paired anew') && !w.log.includes('encrypted with the pairing the phone keeps'));
});

test('Android pairs anew and nobody presses: said once, the band is left in peace until the app is opened', async () => {
  const { w, link, target } = world({ key: 'old', misfit: 'anew', presses: false });
  void link.connect(target, true);
  await pass(300);
  assert.deepEqual([w.conn, w.says, w.buzzed, w.pairing], ['off', ['refused'], 1, false]);
  w.presses = true;
  void link.wake(target);
  await pass(20);
  assert.equal(w.conn, 'on');
});

test('the band keeps no phone: the pairing goes at once, one press', async () => {
  const { w, link, target } = world({ keeps: null });
  void link.connect(target, true);
  await pass(12);
  assert.equal(w.conn, 'on');
  assert.deepEqual([w.forgotten, w.buzzed, w.opened], [1, 1, 2]);
  assert.ok(w.confirmed >= 1, 'the firmware is confirmed before the button is waited for');
});

test('one silent connection, or a few at the edge of the range, do not cost the pairing', async () => {
  const { w, link, target } = world({ mute: true });
  void link.connect(target, true);
  await pass(7);
  assert.equal(w.conn, 'off');
  w.mute = false;
  await pass(5);
  assert.equal(w.conn, 'on');
  w.edge = 6;
  w.live.end(8);
  await pass(300);
  assert.equal(w.conn, 'on');
  assert.equal(w.edge, 0);
  assert.deepEqual([w.forgotten, w.buzzed], [0, 0]);
});

test('in the background nothing is paired and no pairing is dropped', async () => {
  const { w, link, target } = world({ key: 'old', misfit: 'locked', attended: false });
  void link.connect(target, true);
  await pass(300);
  assert.notEqual(w.conn, 'on');
  assert.deepEqual([w.forgotten, w.buzzed], [0, 0]);
  const none = world({ key: null, attended: false });
  void none.link.connect(none.target, true);
  await pass(60);
  assert.deepEqual([none.w.conn, none.w.buzzed, none.w.opened, none.w.says], ['off', 0, 1, []]);
  // a band that keeps no phone answers anyone: read, and paired when the owner opens the app
  const open = world({ keeps: null, attended: false });
  void open.link.connect(open.target, true);
  await pass(5);
  assert.deepEqual([open.w.conn, open.w.forgotten, open.w.buzzed], ['on', 0, 0]);
});

test('no press: the owner is told, the band does not buzz again until the app is opened or Connect tapped', async () => {
  const { w, link, target } = world({ key: null, presses: false });
  void link.connect(target, true);
  await pass(300);
  assert.equal(w.conn, 'off');
  assert.deepEqual(w.says, ['refused']);
  assert.equal(w.buzzed, 2);
  assert.equal(w.pairing, false);
  w.presses = true;
  void link.wake(target);
  await pass(10);
  assert.equal(w.conn, 'on');
});

test('no press on a band that answers anyway: read, asked once', async () => {
  const { w, link, target } = world({ key: null, keeps: null, presses: false, bondDrops: true });
  void link.connect(target, true);
  await pass(120);
  assert.equal(w.conn, 'on');
  assert.equal(w.buzzed, 1);
});

test('the pairing ends at once when the link does', async () => {
  const { w, link, target } = world({ key: null });
  void link.connect(target, true);
  await pass(2);
  assert.equal(w.pairing, true);
  w.live.end(8);
  await pass(0.5);
  assert.equal(w.pairing, false);
});

test('stop lets the band go, also in the middle of an attempt, and nothing is tried after it', async () => {
  for (const at of [0.1, 0.6, 5]) {
    const { w, link, target } = world();
    void link.connect(target, true);
    await pass(at);
    assert.equal(w.links, 1);
    let ended = false;
    void link.stop().then(() => { ended = true; });
    await pass(1);
    assert.deepEqual([ended, w.links, w.conn, link.trying], [true, 0, 'off', false]);
    await pass(100);
    assert.equal(w.opened, 1);
  }
});

test('the app opened in the moment a stop lets the band go: connected again', async () => {
  for (const at of [0.1, 0.6, 5]) {
    const { w, link, target } = world();
    void link.connect(target, true);
    await pass(at);
    void link.stop();
    void link.wake(target);
    await pass(5);
    assert.deepEqual([w.conn, w.opened, w.most], ['on', 2, 1]);
  }
});

test('a new connection waits until the old one is let go: never two at once', async () => {
  const { w, link, target } = world();
  void link.connect(target, true);
  await pass(5);
  void link.connect({ ...target, id: 'bb' });
  void link.connect(target);
  await pass(8);
  assert.deepEqual([w.conn, w.links, w.most], ['on', 1, 1]);
  assert.equal(w.opened, 2);
});

test('a connection that only looks alive is found out when the app is opened', async () => {
  const { w, link, target } = world();
  void link.connect(target, true);
  await pass(5);
  w.mute = true;
  void link.wake(target);
  await pass(7);
  w.mute = false;
  await pass(6);
  assert.equal(w.conn, 'on');
  assert.deepEqual([w.opened, w.forgotten], [2, 0]);
});

test('a band out of reach: said after a while, tried on, and connected within a minute of its return', async () => {
  const { w, link, target } = world({ near: false });
  void link.connect(target, true);
  await pass(1200);
  assert.ok(w.says.length && w.says.every((s) => s === 'away'));
  assert.equal(w.opened, 0);
  w.near = true;
  await pass(85);
  assert.equal(w.conn, 'on');
  assert.equal(w.forgotten, 0);
});

test('a phone that slept through the questions does not take it for silence', async () => {
  const { w, link, target } = world({ mute: true });
  void link.connect(target, true);
  for (let n = 0; n < 5; n++) {
    while (w.links !== 1) await pass(0.1);
    await pass(0.6);
    // the app is put away in the middle of the questions: the clock runs, its timers do not
    mock.timers.setTime(Date.now() + 600_000);
    while (w.links) await pass(0.1);
  }
  assert.equal(w.log.filter((l) => l.includes('slept')).length, 5);
  w.mute = false;
  await pass(80);
  assert.equal(w.conn, 'on');
  assert.equal(w.forgotten, 0);
});

test('a band picked from the list that cannot be used: its error, one try', async () => {
  const { w, link, target } = world({ near: false });
  void link.connect({ ...target, known: false });
  await pass(100);
  assert.deepEqual([w.conn, w.says], ['off', ['connect: no answer in 20 s']]);
});

test('vendor firmware is asked nothing about pairing', async () => {
  const { w, link, target } = world({ firmware: 'MOY-I7W3-1.3.2', key: null, keeps: null });
  void link.connect(target, true);
  await pass(2);
  assert.deepEqual([w.conn, w.buzzed, w.confirmed], ['on', 0, 0]);
});
