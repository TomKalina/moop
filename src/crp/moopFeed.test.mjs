// Run: node --test src/crp/moopFeed.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FEED, findMoop, holdsVersion } from './moopFeed.ts';

const answer = (status, body) => async (url) => ({ ok: status === 200, status, json: async () => ({ ...body, asked: url }), arrayBuffer: async () => new ArrayBuffer(0) });
const latest = { I7W3: { version: 'MOOP-I7W3-0.6.8', file: 'MOOP-I7W3-0.6.8.zip', md5: 'D41D8CD98F00B204E9800998ECF8427E', size: 305388, notes: { cs: 'Zkušební.', en: 'A test build.', x: 7 } } };

test('the newest MOOP firmware of the band\'s model is offered, with its notes, from vendor firmware and from an older MOOP one', async () => {
  const want = { version: 'MOOP-I7W3-0.6.8', url: `${FEED}/MOOP-I7W3-0.6.8.zip`, md5: 'd41d8cd98f00b204e9800998ecf8427e', size: 305388 };
  const notes = { cs: 'Zkušební.', en: 'A test build.' };
  assert.deepEqual(await findMoop('MOY-I7W3-1.3.2', answer(200, latest)), { offer: want, notes, installed: false, auto: false });
  assert.deepEqual(await findMoop('MOOP-I7W3-0.6.7', answer(200, latest)), { offer: want, notes, installed: false, auto: false });
  assert.equal((await findMoop('MOOP-I7W3-0.6.8', answer(200, latest))).installed, true);
  const bare = await findMoop('MOY-I7W3-1.3.2', answer(200, { I7W3: { ...latest.I7W3, notes: undefined } }));
  assert.deepEqual(bare.notes, {});
});

test('only a version the server marks for it may be installed by itself', async () => {
  const auto = async (v) => (await findMoop('MOOP-I7W3-0.6.7', answer(200, { I7W3: { ...latest.I7W3, auto: v } }))).auto;
  assert.deepEqual([await auto(true), await auto(false), await auto('true'), await auto(undefined)], [true, false, false, false]);
});

test('another model gets nothing; a server error or a strange answer is an error', async () => {
  assert.equal(await findMoop('MOY-I6Y3-1.2.0', answer(200, latest)), null);
  await assert.rejects(findMoop('MOY-I7W3-1.3.2', answer(503, {})), /answered 503/);
  await assert.rejects(findMoop('MOY-I7W3-1.3.2', answer(200, { I7W3: { ...latest.I7W3, file: '../x.zip' } })), /does not trust/);
  await assert.rejects(findMoop('MOY-I7W3-1.3.2', answer(200, { I7W3: { ...latest.I7W3, version: 'MOY-I7W3-1.3.3' } })), /does not trust/);
  await assert.rejects(findMoop('MOY-I7W3-1.3.2', answer(200, { I7W3: { ...latest.I7W3, version: 'MOOP-I6Y3-0.6.8' } })), /does not trust/);
  await assert.rejects(findMoop('unknown', answer(200, latest)), /version/);
});

test('a downloaded zip must hold both banks of the named version', () => {
  const one = new Uint8Array([1]);
  assert.equal(holdsVersion({ 'MOOP-I7W3-0.6.8_gr-A.bin': one, 'MOOP-I7W3-0.6.8_gr-B.bin': one }, 'MOOP-I7W3-0.6.8'), true);
  assert.equal(holdsVersion({ 'MOOP-I7W3-0.6.8_gr-A.bin': one }, 'MOOP-I7W3-0.6.8'), false);
  assert.equal(holdsVersion({ 'MOOP-I7W3-0.6.7_gr-A.bin': one, 'MOOP-I7W3-0.6.7_gr-B.bin': one }, 'MOOP-I7W3-0.6.8'), false);
});
