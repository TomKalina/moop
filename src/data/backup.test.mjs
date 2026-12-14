// Run: node --test src/data/backup.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BackupError, mergeBackup, parseBackup } from './backup.ts';
import { emptyData } from './model.ts';

const NOW = new Date('2026-12-12T12:00:00+01:00').getTime();
const day = (date, syncedAt, steps) => ({ date, syncedAt, hr: [], hrv: [], spo2: [], stress: [], temp: [], strength: [], steps: [steps], kcal: [], active: [] });

test('a backup made by Export is read back', () => {
  const d = emptyData();
  d.days['2026-12-01'] = day('2026-12-01', NOW - 10 * 86_400_000, 100);
  d.sleep.push({ start: 1, end: 2, stages: 'l', nap: false });
  const text = JSON.stringify({ exportedAt: 'x', app: 'moop', ...d });
  const b = parseBackup(text, NOW);
  assert.equal(b.days['2026-12-01'].steps[0], 100);
  assert.equal(b.sleep.length, 1);
});

test('anything else is refused', () => {
  assert.throws(() => parseBackup('hello', NOW), BackupError);
  assert.throws(() => parseBackup('{"app":"other","days":{}}', NOW), BackupError);
});

test('merging keeps the later reading of a day and joins the rest', () => {
  const cur = emptyData();
  cur.days['2026-12-10'] = day('2026-12-10', NOW - 1000, 900);
  cur.days['2026-12-05'] = day('2026-12-05', NOW - 7 * 86_400_000, 1);
  cur.sleep.push({ start: 5, end: 6, stages: 'd', nap: false });
  const bak = emptyData();
  bak.days['2026-12-05'] = day('2026-12-05', NOW - 6 * 86_400_000, 500);
  bak.days['2026-12-01'] = day('2026-12-01', NOW - 10 * 86_400_000, 100);
  bak.sleep.push({ start: 1, end: 2, stages: 'l', nap: false }, { start: 5, end: 6, stages: 'l', nap: false });
  bak.profile = { ...bak.profile, heightCm: 190 };
  bak.managed = true;
  const m = mergeBackup(cur, bak);
  assert.deepEqual(Object.keys(m.days).sort(), ['2026-12-01', '2026-12-05', '2026-12-10']);
  assert.equal(m.days['2026-12-05'].steps[0], 500, 'the backup read that day later');
  assert.equal(m.days['2026-12-10'].steps[0], 900);
  assert.deepEqual(m.sleep.map((s) => [s.start, s.stages]), [[1, 'l'], [5, 'd']], 'the phone wins a session both hold');
  assert.equal(m.profile.heightCm, 190, 'this phone still had the default profile');
  assert.equal(m.managed, true);
});

test('favourite sports come back from a backup unless this phone has its own', () => {
  const d = emptyData();
  d.sports = [101, 13];
  const back = parseBackup(JSON.stringify({ app: 'moop', ...d, sports: [101, 'x', 13] }), NOW);
  assert.deepEqual(back.sports, [101, 13]);
  assert.deepEqual(mergeBackup(emptyData(), back).sports, [101, 13]);
  assert.deepEqual(mergeBackup({ ...emptyData(), sports: [2] }, back).sports, [2]);
});
