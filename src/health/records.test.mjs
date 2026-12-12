// Run: node --test src/health/records.test.mjs
process.env.TZ = 'Europe/Prague';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyData } from '../data/model.ts';
import { HEALTH_TYPES, healthRecords } from './records.ts';

const NOW = new Date('2026-12-10T14:20:00+01:00').getTime();
const slots = (n, fill) => Array.from({ length: n }, (_, i) => fill(i));

function data() {
  const d = emptyData();
  d.band.name = 'WOWME Vital';
  for (const [date, t] of [['2026-12-07', 34.0], ['2026-12-08', 34.2], ['2026-12-09', 34.4], ['2026-12-10', 34.6]]) {
    d.days[date] = {
      date, syncedAt: NOW,
      hr: slots(288, (i) => (i < 172 ? 60 + (i % 5) : 0)), hrv: slots(288, (i) => (i % 6 === 0 && i < 172 ? 40 : 0)),
      spo2: slots(288, (i) => (i === 24 ? 97 : i === 30 ? 255 : 0)), stress: slots(288, () => 0), strength: slots(288, () => 0),
      temp: slots(288, (i) => (i < 72 ? t : 0)), steps: slots(48, (i) => (i === 20 ? 500 : i === 40 ? 900 : 0)),
      kcal: slots(48, (i) => (i === 20 ? 20 : 0)), active: slots(48, () => 0), totals: { steps: 1400, kcal: 60, seconds: 0, distance: 1050 },
    };
  }
  d.sleep.push({ start: new Date('2026-12-09T23:00:00+01:00').getTime(), end: new Date('2026-12-09T23:05:00+01:00').getTime(), stages: 'llddr', nap: false });
  d.workouts.push({ start: new Date('2026-12-10T07:30:00+01:00').getTime(), end: new Date('2026-12-10T07:50:00+01:00').getTime(), seconds: 1200, type: 1, steps: 0, distanceM: 0, kcal: 0, goalType: 0, goalValue: 0, hr: [] });
  return d;
}

test('one day becomes Health Connect records with fixed ids', () => {
  // half a day back: only today (2026-12-10)
  const r = healthRecords(data(), NOW, HEALTH_TYPES, 0.5);
  const of = (type) => r.filter((x) => x.recordType === type);
  // today only: the step slot at 20:00 lies in the future and is left out
  assert.equal(of('Steps').length, 1);
  assert.equal(of('Steps')[0].count, 500);
  assert.equal(of('Steps')[0].metadata.clientRecordId, 'moop-steps-2026-12-10-20');
  assert.equal(of('HeartRate').length, 1);
  assert.equal(of('HeartRate')[0].samples.length, 172);
  assert.equal(of('OxygenSaturation').length, 1, 'a 255 "no reading" is not a value');
  assert.equal(of('Distance')[0].distance.value, 1050);
  // usual temperature = average of the 3 days before (34.0, 34.2, 34.4)
  const temp = of('SkinTemperature')[0];
  assert.equal(temp.baseline.value, 34.2);
  assert.equal(temp.deltas[0].delta.value, 0.4);
  assert.equal(of('ExerciseSession')[0].exerciseType, 56);
  assert.equal(of('ExerciseSession')[0].metadata.recordingMethod, 1);
});

test('sleep stages become runs; types without permission are left out', () => {
  const r = healthRecords(data(), NOW, ['SleepSession']);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].stages.map((s) => s.stage), [4, 5, 6]);
  assert.equal(r[0].stages[0].startTime, '2026-12-09T22:00:00.000Z');
  assert.equal(r[0].stages[2].endTime, '2026-12-09T22:05:00.000Z');
});

test('without 3 earlier days there is no usual temperature and no temperature record', () => {
  const d = data();
  delete d.days['2026-12-07'];
  assert.equal(healthRecords(d, NOW, ['SkinTemperature'], 0.5).length, 0);
});

test('after a send only the days read since go again', () => {
  const d = data();
  for (const k of ['2026-12-07', '2026-12-08', '2026-12-09']) d.days[k].syncedAt = NOW - 2 * 3_600_000;
  d.days['2026-12-10'].syncedAt = NOW;
  const r = healthRecords(d, NOW, ['HeartRate', 'Steps'], 7, NOW - 3_600_000);
  assert.deepEqual([...new Set(r.map((x) => x.metadata.clientRecordId.split('-').slice(1, 5).join('-')))].sort(), ['hr-2026-12-10', 'steps-2026-12-10']);
});
