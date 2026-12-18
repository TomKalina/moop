// Run: node --test src/data/firmware.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareVersions, firmwareUpdate, parseFirmware } from './firmware.ts';

test('the firmware text of a MoYoung band', () => {
  assert.deepEqual(parseFirmware('MOY-I7W3-1.3.1'), { model: 'I7W', version: '1.3.1' });
  assert.equal(parseFirmware('1.3.1'), null);
  assert.equal(parseFirmware(undefined), null);
});

test('versions compare number by number', () => {
  assert.equal(compareVersions('1.3.1', '1.3.1'), 0);
  assert.equal(compareVersions('1.3.1', '1.3.2'), -1);
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('1.3', '1.3.0'), 0);
});

test('an update is offered only for an older firmware of a known model', () => {
  const newest = { I7W: '1.3.2' };
  assert.equal(firmwareUpdate('MOY-I7W3-1.3.1', newest), '1.3.2');
  assert.equal(firmwareUpdate('MOY-I7W3-1.3.2', newest), null);
  assert.equal(firmwareUpdate('MOY-I7W3-1.4.0', newest), null, 'a newer one than known: nothing');
  assert.equal(firmwareUpdate('MOY-I1W3-1.0.0', newest), null, 'a model not known');
  assert.equal(firmwareUpdate('MOY-I7W3-1.3.1'), '1.3.2', '1.3.2 is out since 17 December 2026');
  assert.equal(firmwareUpdate('MOY-I7W3-1.3.2'), null);
});
