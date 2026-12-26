// Run: node --test src/crp/ota.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BANK_BASE, crc16, decodeOta, imageProblem, md5, otaFrames, packetFor, runOta } from './ota.ts';

/** A made-up app image for `bank`: random bytes and the 48-byte image info the band checks. */
function image(bank, size = 5000, name = 'ble_app_band') {
  const bin = new Uint8Array(size + 48);
  for (let i = 0; i < size; i++) bin[i] = (i * 31 + 7) & 0xff;
  const v = new DataView(bin.buffer);
  let sum = 0;
  for (let i = 0; i < size; i++) sum = (sum + bin[i]) >>> 0;
  v.setUint16(size, 0x4744, true);
  v.setUint16(size + 2, 1, true);
  v.setUint32(size + 4, size, true);
  v.setUint32(size + 8, sum, true);
  v.setUint32(size + 12, BANK_BASE[bank], true);
  v.setUint32(size + 16, BANK_BASE[bank], true);
  for (let i = 0; i < name.length; i++) bin[size + 28 + i] = name.charCodeAt(i);
  return bin;
}

/** A band as it behaves in an update: answers 4/0, asks for each packet, reports the CRC, switches only on a commit. */
function band({ running = 1, corrupt = false, skipTo = null } = {}) {
  const out = [];
  const s = { received: [], total: 0, packet: 0, committed: false, aborted: false, frames: [] };
  const say = (cmd, payload) => out.push(Uint8Array.from([0xfd, 0xda, 0x10, 6 + payload.length, 4, cmd, ...payload]));
  const ask = (i) => say(1, [i >> 8, i & 0xff]);
  return {
    s,
    io: {
      async send(fr) {
        s.frames.push(Array.from(fr));
        if (fr[4] !== 4) return;
        if (fr[5] === 0) return say(0, [0, running]);
        const p = Array.from(fr.subarray(6));
        if (p.every((b) => b === 0xff)) { s.aborted = true; return; }
        if (p.every((b) => b === 0) && s.total === 0) { s.committed = true; return; }
        if (p.every((b) => b === 0)) { s.committed = true; return; }
        s.total = (p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3];
        ask(0);
      },
      async writeData(bytes) {
        s.packet = s.packet || bytes.length;
        s.received.push(...bytes);
        if (corrupt && s.received.length === bytes.length) s.received[0] ^= 1;
        if (s.received.length < s.total) ask(skipTo ?? s.received.length / s.packet);
        else { const crc = crc16(Uint8Array.from(s.received)); say(1, [0xff, 0xff, crc >> 8, crc & 0xff]); }
      },
      async next() { return out.length ? decodeOta(out.shift()) : null; },
    },
  };
}

test('the update goes to the bank the band does not run, packet by packet, and is confirmed when the CRC matches', async () => {
  const files = { 'MOY-I7W3-1.3.2_gr-A.bin': image('A'), 'MOY-I7W3-1.3.2_gr-B.bin': image('B') };
  const b = band({ running: 1 });
  const progress = [];
  const r = await runOta(b.io, files, 244, (sent, total) => progress.push([sent, total]));
  assert.deepEqual(r, { ok: true, bank: 'B' });
  assert.deepEqual(Uint8Array.from(b.s.received), files['MOY-I7W3-1.3.2_gr-B.bin']);
  assert.equal(b.s.committed, true);
  assert.deepEqual(b.s.frames[1], [0xfd, 0xda, 0x10, 10, 4, 1, 0, 0, 0x13, 0xb8], 'start with the length, big-endian (5048)');
  assert.deepEqual(progress.at(-1), [5048, 5048]);
  assert.equal(progress.length, Math.ceil(5048 / 244));
  // a band running B gets A
  const a = band({ running: 2 });
  assert.deepEqual(await runOta(a.io, files, 244), { ok: true, bank: 'A' });
});

test('a CRC that does not match is aborted, never confirmed', async () => {
  const b = band({ corrupt: true });
  const r = await runOta(b.io, { 'x_gr-B.bin': image('B') }, 244);
  assert.equal(r.ok, false);
  assert.match(r.error, /CRC/);
  assert.equal(b.s.committed, false);
  assert.equal(b.s.aborted, true);
});

test('a wrong or damaged image never starts a transfer', async () => {
  for (const files of [{ 'x_gr-A.bin': image('B') }, { 'x_gr-B.bin': image('A') }, { 'x_gr-B.bin': image('B', 5000, 'other_app') }, {}]) {
    const b = band();
    const r = await runOta(b.io, files, 244);
    assert.equal(r.ok, false);
    assert.equal(b.s.total, 0, 'no start frame');
  }
  const broken = image('B');
  broken[100] ^= 0xff;
  assert.equal(imageProblem(broken, 'B'), 'damaged (checksum)');
  assert.equal(imageProblem(broken.subarray(0, 4000), 'B'), 'not a firmware image of this band');
});

test('a band that asks out of order or stops asking is aborted', async () => {
  const skip = band({ skipTo: 5 });
  const r = await runOta(skip.io, { 'x_gr-B.bin': image('B') }, 244);
  assert.match(r.error, /out of order/);
  assert.equal(skip.s.aborted, true);
  const silent = band();
  silent.io.writeData = async () => {};
  const r2 = await runOta(silent.io, { 'x_gr-B.bin': image('B') }, 244);
  assert.match(r2.error, /stopped/);
  assert.equal(silent.s.committed, false);
});

test('frames, packets and checksums', () => {
  assert.deepEqual(Array.from(otaFrames.query()), [0xfd, 0xda, 0x10, 6, 4, 0]);
  assert.deepEqual(Array.from(otaFrames.commit()), [0xfd, 0xda, 0x10, 10, 4, 1, 0, 0, 0, 0]);
  assert.deepEqual(decodeOta(Uint8Array.from([0xfd, 0xda, 0x10, 8, 4, 0, 0, 1])), { type: 'otaState', active: 0, bank: 1 });
  assert.deepEqual(decodeOta(Uint8Array.from([0xfd, 0xda, 0x10, 10, 4, 1, 0xff, 0xff, 0x12, 0x34])), { type: 'otaEnd', crc: 0x1234 });
  assert.equal(decodeOta(Uint8Array.from([0xfd, 0xda, 0x10, 7, 2, 1, 0])), null);
  assert.equal(packetFor(247), 244);
  assert.equal(packetFor(185), 180);
  assert.equal(packetFor(23), 20);
  // CRC-16/CCITT: from 0xFFFF the standard check value; md5 test vectors
  assert.equal(crc16(new TextEncoder().encode('123456789'), 0xffff), 0x29b1);
  assert.equal(md5(new Uint8Array()), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(md5(new TextEncoder().encode('abc')), '900150983cd24fb0d6963f7d28e17f72');
});

test('MOOP firmware: the other bank and the switch', () => {
  assert.deepEqual(Array.from(otaFrames.switchBank()), [0xfd, 0xda, 0x10, 8, 4, 0x11, 0x53, 0x57]);
  const other = Uint8Array.from([0xfd, 0xda, 0x10, 21, 4, 0x10, 1, ...new TextEncoder().encode('MOY-I7W3-1.3.2')]);
  assert.deepEqual(decodeOta(other), { type: 'otaOther', valid: true, version: 'MOY-I7W3-1.3.2' });
  assert.deepEqual(decodeOta(Uint8Array.from([0xfd, 0xda, 0x10, 7, 4, 0x11, 1])), { type: 'otaSwitch', result: 1 });
});

test('how the MOOP firmware saves the battery: the longer answer since 0.7.13 and the one before', () => {
  const head = [2, 1, 0x34, 0x12, 0, 0, 1, 2, 3, 4, 0x6e, 0x0f, 0xfa, 0x00, 0];
  const say = (p) => decodeOta(Uint8Array.from([0xfd, 0xda, 0x10, 6 + p.length, 4, 0x13, ...p]));
  assert.deepEqual(say([...head, 1, 0x10, 0x0e, 0, 0, 0x84, 3, 0, 0, 0xff, 0xff, 0xff, 0xff]), { type: 'power', deep: true, fails: 1, upS: 3600, deepS: 900, wakes: 0xffffffff, reason: 2, pc: 0x1234 });
  assert.deepEqual(say(head.with(1, 0)), { type: 'power', deep: false, fails: null, upS: null, deepS: null, wakes: null, reason: 2, pc: 0x1234 });
  assert.equal(say(head.slice(0, 14)), null);
  assert.deepEqual(Array.from(otaFrames.runNote(1)), [0xfd, 0xda, 0x10, 7, 4, 0x15, 1]);
  assert.deepEqual(decodeOta(Uint8Array.from([0xfd, 0xda, 0x10, 10, 4, 0x15, 1, 0, 0x0a, 0xff])), { type: 'runNote', index: 1, data: '000aff' });
});
