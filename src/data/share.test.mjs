// Run: node --test src/data/share.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { noteOf, parseShareAddress, shareDue, shareHost, withoutAddress } from './share.ts';

const KEY = 'aB3_-'.repeat(8);

test('the pasted address: https and a key, nothing else', () => {
  assert.deepEqual(parseShareAddress(` https://data.example.com/#${KEY}\n`), { url: 'https://data.example.com/', key: KEY });
  assert.deepEqual(parseShareAddress(`https://data.example.com#${KEY}`), { url: 'https://data.example.com/', key: KEY });
  assert.deepEqual(parseShareAddress(`https://data.example.com:8443/moop/in#${KEY}`), { url: 'https://data.example.com:8443/moop/in', key: KEY });
  for (const bad of ['', 'https://data.example.com/', `http://data.example.com/#${KEY}`, 'https://data.example.com/#short', `https://user:pw@example.com/#${KEY}`,
    `https://data.example.com/?x=1#${KEY}`, `https://data.example.com/ #${KEY}`, `${KEY}`]) assert.equal(parseShareAddress(bad), null, bad);
  assert.equal(shareHost('https://data.example.com:8443/moop/in'), 'data.example.com:8443');
});

test('at most every three hours, and again after the clock was moved back', () => {
  const h = 3_600_000;
  assert.equal(shareDue(undefined, 0), true);
  assert.equal(shareDue(10 * h, 12 * h), false);
  assert.equal(shareDue(10 * h, 13 * h), true);
  assert.equal(shareDue(10 * h, 9 * h), true);
});

test('the note: plain text of a limited length, or none', () => {
  assert.deepEqual(noteOf({ note: { at: 5, text: ' Vše v pořádku. ' } }), { at: 5, text: 'Vše v pořádku.' });
  assert.equal(noteOf({ note: { at: 5, text: 'x'.repeat(5_000) } }).text.length, 2_000);
  for (const none of [null, undefined, 'x', {}, { note: null }, { note: { at: 'x', text: 'y' } }, { note: { at: 5, text: 7 } }, { note: { at: 5, text: ' ' } }]) assert.equal(noteOf(none), null);
});

test('the band\'s address leaves the text, however it is written', () => {
  const id = 'C1:02:A3:04:B5:06';
  assert.equal(withoutAddress('Device C1:02:A3:04:B5:06 disconnected', id), 'Device … disconnected');
  assert.equal(withoutAddress('< fd da 10 c1 02 a3 04 b5 06 00', id), '< fd da 10 … 00');
  assert.equal(withoutAddress('< fdda1006b504a302c100', id), '< fdda10…00');
  assert.equal(withoutAddress('hr: 60,61,62', id), 'hr: 60,61,62');
  assert.equal(withoutAddress('hr: 60,61,62', undefined), 'hr: 60,61,62');
});
