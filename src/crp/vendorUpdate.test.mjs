// Run: node --test src/crp/vendorUpdate.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { zipSync } from 'fflate';

import { md5 } from './ota.ts';
import { downloadUpdate, findUpdate } from './vendorUpdate.ts';

const json = (o) => async (url) => ({ ok: true, status: 200, json: async () => ({ ...o, asked: url }), arrayBuffer: async () => new ArrayBuffer(0) });
const offer = { code: 0, version: 'MOY-I7W3-1.3.2', url: 'https://qn-hscdn2.moyoung.com/files/x.zip', md5: 'D41D8CD98F00B204E9800998ECF8427E', size: 530314 };

test('the server is asked with the model and version only, and a newer version of the same model is offered', async () => {
  let asked = '';
  const o = await findUpdate('MOY-I7W3-1.3.1', async (url) => { asked = url; return json(offer)(url); });
  assert.deepEqual(o, { version: 'MOY-I7W3-1.3.2', url: offer.url, md5: 'd41d8cd98f00b204e9800998ecf8427e', size: 530314 });
  assert.match(asked, /version=MOY-I7W3-1\.3\.1/);
  assert.match(asked, /mac=02%3A00%3A00%3A00%3A00%3A00/, 'a placeholder, not the band\'s address');
});

test('no offer when the band is up to date, the model differs or the version is not newer; a strange answer is refused', async () => {
  assert.equal(await findUpdate('MOY-I7W3-1.3.2', json({ code: 300012, message: 'Currently the latest version' })), null);
  assert.equal(await findUpdate('MOY-I7W3-1.3.1', json({ ...offer, version: 'MOY-I6Y3-1.3.2' })), null);
  assert.equal(await findUpdate('MOY-I7W3-1.3.2', json(offer)), null);
  await assert.rejects(findUpdate('MOY-I7W3-1.3.1', json({ ...offer, url: 'https://example.com/x.zip' })), /does not trust/);
  await assert.rejects(findUpdate('unknown', json(offer)), /version/);
});

test('a download is checked against its MD5 before it is unpacked', async () => {
  const zip = zipSync({ 'MOY-I7W3-1.3.2_gr-A.bin': new Uint8Array([1, 2, 3]), 'MOY-I7W3-1.3.2_gr-B.bin': new Uint8Array([4, 5]) });
  const get = async () => ({ ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) });
  const files = await downloadUpdate({ version: 'x', url: 'u', md5: md5(zip), size: zip.length }, get);
  assert.deepEqual(Object.keys(files).sort(), ['MOY-I7W3-1.3.2_gr-A.bin', 'MOY-I7W3-1.3.2_gr-B.bin']);
  assert.deepEqual(Array.from(files['MOY-I7W3-1.3.2_gr-B.bin']), [4, 5]);
  await assert.rejects(downloadUpdate({ version: 'x', url: 'u', md5: '0'.repeat(32), size: 0 }, get), /damaged/);
});

test('MOOP firmware: the official firmware is looked for as the oldest version of its model; a zip needs both banks', async () => {
  const { findOfficial, zipImages } = await import('./vendorUpdate.ts');
  let asked = '';
  const o = await findOfficial('MOOP-I7W3-0.1.0', async (url) => { asked = url; return json(offer)(url); });
  assert.equal(o.version, 'MOY-I7W3-1.3.2');
  assert.match(asked, /version=MOY-I7W3-0\.0\.1/);
  const good = zipSync({ 'MOOP-I7W3-0.1.0_gr-A.bin': new Uint8Array([1]), 'MOOP-I7W3-0.1.0_gr-B.bin': new Uint8Array([2]) });
  assert.equal(zipImages(good).version, 'MOOP-I7W3-0.1.0');
  assert.throws(() => zipImages(zipSync({ 'MOOP-I7W3-0.1.0_gr-A.bin': new Uint8Array([1]) })), /bank A and one for bank B/);
  assert.throws(() => zipImages(zipSync({ 'x_gr-A.bin': new Uint8Array([1]), 'y_gr-B.bin': new Uint8Array([2]) })), /bank A and one for bank B/);
});
