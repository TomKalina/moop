// Run: node --test src/ui/i18n.test.mjs
// Every language has every text that Czech has, with the same {placeholders}.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cs } from './cs.ts';
import { de } from './de.ts';
import { es } from './es.ts';
import { hi } from './hi.ts';
import { pl } from './pl.ts';

const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

for (const [name, dict] of Object.entries({ hi, de, pl, es })) {
  test(`${name} has the same texts as cs`, () => {
    assert.deepEqual(Object.keys(dict).filter((k) => !(k in cs)), [], 'extra');
    assert.deepEqual(Object.keys(cs).filter((k) => !(k in dict)), [], 'missing');
    for (const k of Object.keys(dict)) assert.equal(holes(dict[k]), holes(k), `placeholders of "${k}"`);
  });
}
