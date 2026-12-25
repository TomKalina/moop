// Run: node --test src/health/intervals.test.mjs
process.env.TZ = 'Europe/Vienna';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyData, emptyDay } from '../data/model.ts';
import { remember, toWrite, upload, wellnessEntries } from './intervals.ts';

const NOW = new Date('2026-12-25T08:00:00+01:00').getTime();

function data() {
  const d = emptyData();
  for (const date of ['2026-12-24', '2026-12-25']) {
    const day = emptyDay(date);
    d.days[date] = { ...day, syncedAt: NOW, hr: day.hr.map((_, i) => (date === '2026-12-24' || i < 90 ? 50 : 0)), hrv: day.hrv.map(() => 40), spo2: day.spo2.map(() => 96), totals: { steps: 1200, kcal: 0, seconds: 0, distance: 0 } };
  }
  // 23:00 to 07:00: 10 minutes awake, the rest light sleep
  d.sleep.push({ start: new Date('2026-12-24T23:00:00+01:00').getTime(), end: new Date('2026-12-25T07:00:00+01:00').getTime(), stages: 'a'.repeat(10) + 'l'.repeat(470), nap: false });
  return d;
}
const server = (status, days = []) => {
  const calls = [];
  const fetcher = async (url, init) => { calls.push({ url, ...init }); return new Response(JSON.stringify(init.method === 'GET' ? days : []), { status }); };
  return { calls, fetcher };
};

test('the night counts for the day it ends on; HRV is never sent', () => {
  const [before, today] = wellnessEntries(data(), NOW);
  assert.deepEqual(before, { id: '2026-12-24', steps: 1200 }, 'no night: no resting heart rate');
  assert.equal(today.id, '2026-12-25');
  assert.equal(today.sleepSecs, 470 * 60);
  assert.equal(today.restingHR, 50);
  assert.equal(today.avgSleepingHR, 50);
  assert.equal(today.spO2, 96);
  assert.ok(today.sleepScore > 0 && today.sleepScore <= 100);
  assert.ok(!('hrv' in today));
});

test('days the band was not read for are left out', () => assert.deepEqual(wellnessEntries(emptyData(), NOW), []));

test('the owner\'s own values stay, MOOP\'s earlier ones are brought up to date', () => {
  const e = [{ id: 'd', steps: 500, restingHR: 48, sleepSecs: 27000 }];
  assert.deepEqual(toWrite(e, [], {}), e);
  assert.deepEqual(toWrite(e, [{ id: 'd', steps: 900, restingHR: 52, sleepSecs: 20000 }], { d: { sleepSecs: 20000 } }), [{ id: 'd', sleepSecs: 27000 }]);
  assert.deepEqual(toWrite(e, [{ id: 'd', steps: 100, restingHR: 48, sleepSecs: 27000 }], {}), [{ id: 'd', steps: 500 }]);
  assert.deepEqual(toWrite(e, [{ id: 'd', locked: true }], {}), []);
});

test('what was sent is kept for 30 days', () => {
  assert.deepEqual(remember({ '2026-10-01': { steps: 1 }, '2026-12-25': { steps: 1, spO2: 95 } }, [{ id: '2026-12-25', steps: 2 }], NOW), { '2026-12-25': { steps: 2, spO2: 95 } });
});

test('upload reads first, then writes both days with the key as basic auth', async () => {
  const s = server(200);
  const out = await upload(data(), NOW, 'abc', {}, s.fetcher);
  assert.equal(out.length, 2);
  assert.deepEqual(s.calls.map((c) => c.method), ['GET', 'PUT']);
  assert.match(s.calls[0].url, /\/athlete\/0\/wellness\?oldest=2026-12-24&newest=2026-12-25$/);
  assert.match(s.calls[1].url, /\/athlete\/0\/wellness-bulk$/);
  assert.equal(s.calls[1].headers.Authorization, `Basic ${btoa('API_KEY:abc')}`);
  assert.deepEqual(JSON.parse(s.calls[1].body), out);
});

test('nothing new: nothing is written; without data the key is still tested', async () => {
  const same = server(200, wellnessEntries(data(), NOW));
  assert.deepEqual(await upload(data(), NOW, 'abc', {}, same.fetcher), []);
  assert.equal(same.calls.length, 1);
  await assert.rejects(upload(emptyData(), NOW, 'abc', {}, server(401).fetcher), /did not accept the key/);
});

test('errors say what to do and never hold the key', async () => {
  for (const [status, text] of [[401, /accept the key/], [403, /accept the key/], [429, /wait a little/], [500, /did not take/]]) {
    await assert.rejects(upload(data(), NOW, 'geheim', {}, server(status).fetcher), (e) => text.test(e.message) && !e.message.includes('geheim'));
  }
  await assert.rejects(upload(data(), NOW, 'geheim', {}, async () => { throw new TypeError('network geheim'); }), (e) => /cannot be reached/.test(e.message) && !e.message.includes('geheim'));
  await assert.rejects(upload(data(), NOW, 'schlüssel', {}, server(200).fetcher), /accept the key/);
});
