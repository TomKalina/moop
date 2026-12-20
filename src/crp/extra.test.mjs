// Run: node --test src/crp/extra.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cmd, decodeExtra } from './extra.ts';
import { frame, toHex } from './protocol.ts';

const f32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); return [...b]; };

test('breathing at rest (7/16): asked per day, read only when the band gives a plausible rate', () => {
  assert.equal(toHex(cmd.breaths(2)), toHex(frame(7, 16, [1, 2])));
  assert.deepEqual(decodeExtra(frame(7, 16, [1, 1, ...f32(14.5), ...f32(0.8)])), [{ type: 'breaths', day: 1, rate: 14.5, confidence: 0.800000011920929 }]);
  // none measured (confidence 0), a rate no one breathes at rest: nothing; the "current" form [0, …] MOOP does not ask for
  assert.deepEqual(decodeExtra(frame(7, 16, [1, 0, ...f32(15), ...f32(0)])), []);
  assert.deepEqual(decodeExtra(frame(7, 16, [1, 0, ...f32(60), ...f32(1)])), []);
  assert.equal(decodeExtra(frame(7, 16, [0, ...f32(15), ...f32(1)])), null);
});
