// Run: node --test src/data/heartWatch.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { heartProblem } from './heartWatch.ts';
import { emptyData, emptyDay } from './model.ts';

const at = (s) => new Date(`${s}+01:00`).getTime();
/** Read at 20:00, steps in every half-hour from 7:00 to 19:00, the last heart rate in the 5-minute slot `last`. */
const worn = (last, timing = { hr: 2 }) => {
  const d = emptyData();
  d.band = { ...d.band, id: 'x', timing, lastSync: at('2026-12-12T20:00:00') };
  const day = emptyDay('2026-12-12');
  for (let i = 14; i < 38; i++) day.steps[i] = 200;
  if (last !== null) day.hr[last] = 62;
  d.days['2026-12-12'] = day;
  return d;
};

test('switched off: said, unless the owner chose it in MOOP', () => {
  const d = worn(200, { hr: 0 });
  assert.equal(heartProblem(d), 'off');
  d.band.timingWanted = { hr: 0 };
  assert.equal(heartProblem(d), null);
  d.band.timingWanted = { hr: 2 };
  assert.equal(heartProblem(d), 'off');
});

test('on, but no heart rate for hours of steps', () => {
  assert.equal(heartProblem(worn(200)), null, 'the last one at 16:40');
  assert.equal(heartProblem(worn(7 * 12)), 'silent', 'the last one at 7:00');
  assert.equal(heartProblem(worn(null)), 'silent', 'none at all');
  assert.equal(heartProblem(worn(7 * 12, { hr: 255 })), 'silent', 'a band that measures continuously');
});

test('a band not worn, just set, never read or silent about its setting is left alone', () => {
  const off = worn(7 * 12);
  off.days['2026-12-12'].steps.fill(0);
  assert.equal(heartProblem(off), null, 'no steps: on the table or charging');
  const set = worn(null);
  set.band.hrSetAt = at('2026-12-12T15:00:00');
  assert.equal(heartProblem(set), null, 'measuring was set five hours before the read');
  set.band.hrSetAt = at('2026-12-12T07:00:00');
  assert.equal(heartProblem(set), 'silent', 'set long ago and still nothing');
  assert.equal(heartProblem(worn(null, {})), null);
  assert.equal(heartProblem(emptyData()), null);
});
