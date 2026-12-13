// The widget's ring picture: a valid PNG of the right size, coloured where the arcs are and clear outside them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';

import { drawRings, encodePng } from './ringsPng.ts';

const rings = [{ share: 0.99, color: '#0F9DB0' }, { share: 0.94, color: '#8C6CE8' }, { share: 0.7, color: '#E8553F' }];

test('the PNG has its signature, size and pixels', () => {
  const size = 96;
  const png = encodePng(drawRings(rings, size), size, size);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer);
  assert.equal(view.getUint32(16), size);
  assert.equal(view.getUint32(20), size);
  const idatLen = view.getUint32(33);
  const raw = inflateSync(png.subarray(41, 41 + idatLen));
  assert.equal(raw.length, size * (size * 4 + 1));
});

test('the outer ring is coloured at the top and the corners are clear', () => {
  const size = 220;
  const px = drawRings(rings, size);
  const at = (x, y) => [...px.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];
  assert.deepEqual(at(110, 6).slice(0, 3), [0x0f, 0x9d, 0xb0]);
  assert.equal(at(110, 6)[3], 255);
  assert.equal(at(2, 2)[3], 0);
  assert.equal(at(110, 110)[3], 0);
});
