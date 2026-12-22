// Run: node --test protocol.test.mjs
// The captures are from a Colmi R11 (PulseLoop for Android, CRPDecoderTest.kt, CC BY 4.0); the dates are read in UTC.
process.env.TZ = 'UTC';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CRP,
  decodeFrame,
  setHonestHrv,
  decodeSteps,
  frame,
  frameLength,
  FrameAssembler,
  fromHex,
  isFrameStart,
  nearSleepRollover,
  queryHistory,
  querySleep,
  setTime,
  setUserInfo,
  timing,
  toHex,
} from './protocol.ts';

const at = (iso) => new Date(iso);

test('a frame is FD DA 10, the length with the header, the group, the command and the payload', () => {
  assert.equal(toHex(frame(1, 9, [1])), 'fdda1007010901');
  assert.equal(frame(3, 0).length, 6);
  assert.equal(frameLength(fromHex('fdda1014')), 20);
  assert.equal(frameLength(fromHex('fdda1105')), 261);
  assert.equal(frameLength(frame(2, 14, new Array(300).fill(0))), 306);
  assert.ok(isFrameStart(fromHex('fdda1006')) && !isFrameStart(fromHex('fd00')));
});

test('the commands match the vendor builders', () => {
  assert.equal(toHex(setUserInfo({ heightCm: 175, weightKg: 70, age: 30, male: true })), 'fdda100b0100af461e004b');
  assert.equal(toHex(timing(CRP.TIMING_HR, 5)), 'fdda1007010605');
  assert.equal(toHex(timing(CRP.TIMING_STRESS, 0)), 'fdda1007012700');
  assert.equal(toHex(queryHistory('hr')), 'fdda1008020f0000');
  assert.equal(toHex(queryHistory('hrv', 0, 2)), 'fdda100802100002');
  assert.equal(toHex(queryHistory('stress', 1)), 'fdda1008022f0100');
  assert.equal(toHex(querySleep(3)), 'fdda1007020e03');
});

test('the clock is the local wall clock written as GMT+8, with a zone byte of 8', () => {
  const f = setTime(new Date(2026, 11, 7, 10, 0, 0));
  assert.equal(toHex(f.subarray(0, 6)), 'fdda100b0101');
  const epoch = f[6] | (f[7] << 8) | (f[8] << 16) | (f[9] * 2 ** 24);
  assert.equal(epoch, Date.UTC(2026, 11, 7, 2, 0, 0) / 1000);
  assert.equal(f[10], 8);
});

test('the steps push is three little-endian 3-byte numbers, only the steps may come', () => {
  assert.deepEqual(decodeSteps(fromHex('e80300f401002a0000')), [{ type: 'activity', steps: 1000, distanceM: 500, kcal: 42 }]);
  assert.deepEqual(decodeSteps(fromHex('0a0000')), [{ type: 'activity', steps: 10, distanceM: 0, kcal: 0 }]);
  assert.deepEqual(decodeSteps(fromHex('0102')), []);
});

test('a spot measurement comes back on its own command, out of range is rejected', () => {
  assert.deepEqual(decodeFrame(frame(1, CRP.MEASURE_HR, [0x4a])), [{ type: 'spot', kind: 'hr', value: 74 }]);
  assert.deepEqual(decodeFrame(frame(1, CRP.MEASURE_SPO2, [98])), [{ type: 'spot', kind: 'spo2', value: 98 }]);
  for (const [cmd, p] of [[CRP.MEASURE_HR, [30]], [CRP.MEASURE_SPO2, [0xff]], [CRP.MEASURE_HR, []]]) {
    assert.equal(decodeFrame(frame(1, cmd, p))[0].type, 'rejected');
  }
  assert.deepEqual(decodeFrame(frame(1, 0, [0])), [{ type: 'ack', group: 1, cmd: 0 }]);
});

test('the firmware is a UTF-8 string; padding is trimmed, binary is an ack', () => {
  const v = [...new TextEncoder().encode('MOY-R1K3-2.1.6')];
  assert.deepEqual(decodeFrame(frame(3, CRP.FIRMWARE, v)), [{ type: 'firmware', version: 'MOY-R1K3-2.1.6' }]);
  assert.deepEqual(decodeFrame(frame(3, CRP.FIRMWARE, [...v, 0, 0])), [{ type: 'firmware', version: 'MOY-R1K3-2.1.6' }]);
  for (const p of [[0], [0xc3, 0x28, 0xa0, 0xff], [1, 2, 3, 0x41]]) assert.equal(decodeFrame(frame(3, CRP.FIRMWARE, p))[0].type, 'ack');
});

test('wear state and SpO2 support', () => {
  assert.deepEqual(decodeFrame(frame(3, CRP.WEAR_STATE, [0])), [{ type: 'worn', worn: false }]);
  assert.deepEqual(decodeFrame(frame(3, CRP.WEAR_STATE, [1])), [{ type: 'worn', worn: true }]);
  for (const [b, ok] of [[0, false], [1, true], [2, true], [0xff, false], [3, false]]) {
    assert.deepEqual(decodeFrame(frame(2, CRP.SUPPORT_SPO2, [b])), [{ type: 'spo2Support', supported: ok }]);
  }
});

test('the assembler joins a reply split over notifications and drops a stray part', () => {
  const a = new FrameAssembler();
  const full = frame(2, 5, [1, 2, 3, 4]);
  assert.equal(a.append(full.subarray(0, 6)), null);
  assert.deepEqual(a.append(full.subarray(6)), full);
  assert.equal(new FrameAssembler().append(fromHex('01020304')), null);
  assert.deepEqual(new FrameAssembler().append(frame(1, 9, [0x50])), frame(1, 9, [0x50]));
});

const hrFrame =
  'fdda1098020f000000003a000000000000003c000000004b0000000054000000005200000000680000000063000000005400' +
  '0000006300000000006000000058000000004f00000000300000000063000000005a0000000060000000003f000000005c00' +
  '0000005000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000' +
  '0000';
const hrvFrame =
  'fdda109802100000000000002f00000000000000000000000000000020000000000000000000000000000000000000003200' +
  '0000000000000000000000000000000000001e00000000000000000021000000000000000000220000000000000000003300' +
  '0000000000000000000021000000000000000000000000000000000024000000000000000000380000000000000000002400' +
  '0000';

test('a captured heart-rate history part: one bpm per 5-minute slot from midnight, then the next part', () => {
  const events = decodeFrame(fromHex(hrFrame), at('2026-07-24T12:00:00Z'));
  const samples = events.filter((e) => e.type === 'sample');
  assert.equal(samples.length, 19);
  assert.deepEqual(samples[0], { type: 'sample', kind: 'hr', at: Date.parse('2026-07-24T00:10:00Z'), value: 58 });
  assert.ok(samples.some((s) => s.value === 104 && s.at === Date.parse('2026-07-24T02:30:00Z')));
  assert.deepEqual(samples.at(-1), { type: 'sample', kind: 'hr', at: Date.parse('2026-07-24T07:55:00Z'), value: 80 });
  assert.deepEqual(events.at(-1), { type: 'historyPart', kind: 'hr', day: 0, part: 0, next: 1 });
});

test('a captured HRV history part: two little-endian bytes a slot, 72 slots a part, four parts a day', () => {
  const events = decodeFrame(fromHex(hrvFrame), at('2026-07-24T12:00:00Z'));
  const samples = events.filter((e) => e.type === 'sample');
  assert.equal(samples.length, 11);
  assert.deepEqual(samples[0], { type: 'sample', kind: 'hrv', at: Date.parse('2026-07-24T00:10:00Z'), value: 47 });
  assert.ok(samples.some((s) => s.value === 32 && s.at === Date.parse('2026-07-24T00:50:00Z')));
  assert.deepEqual(decodeFrame(frame(2, CRP.HISTORY_HRV, [0, 3, ...new Array(144).fill(0)])).at(-1), { type: 'historyPart', kind: 'hrv', day: 0, part: 3, next: null });
  assert.deepEqual(decodeFrame(frame(2, CRP.HISTORY_HR, [0, 1, ...new Array(144).fill(0)])).at(-1).next, null);
});

test('HRV below 30 ms: the vendor\'s fillers dropped, MOOP firmware\'s real values kept', () => {
  const part = [0, 0, ...[27, 0, 22, 0, 5, 0, 45, 0], ...new Array(136).fill(0)];
  const values = () => decodeFrame(frame(2, CRP.HISTORY_HRV, part), at('2026-07-24T12:00:00Z')).filter((e) => e.type === 'sample').map((e) => e.value);
  assert.deepEqual(values(), [45]);
  setHonestHrv(true);
  try {
    assert.deepEqual(values(), [27, 22, 45]);
    assert.deepEqual(decodeFrame(frame(1, CRP.MEASURE_HRV, [18])), [{ type: 'spot', kind: 'hrv', value: 18 }]);
  } finally { setHonestHrv(false); }
  assert.deepEqual(decodeFrame(frame(1, CRP.MEASURE_HRV, [18])), [{ type: 'rejected', group: 1, cmd: CRP.MEASURE_HRV }]);
});

test('a sleeper\'s heart rate below 40 is kept from MOOP firmware', () => {
  const values = () => decodeFrame(frame(2, CRP.HISTORY_HR, [0, 0, 38, 29, 42, ...new Array(141).fill(0)]), at('2026-07-24T12:00:00Z')).filter((e) => e.type === 'sample').map((e) => e.value);
  assert.deepEqual(values(), [42]);
  setHonestHrv(true);
  try {
    assert.deepEqual(values(), [38, 42]);
    assert.deepEqual(decodeFrame(frame(1, CRP.MEASURE_HR, [38])), [{ type: 'spot', kind: 'hr', value: 38 }]);
    assert.deepEqual(decodeFrame(frame(1, CRP.MEASURE_HR, [0])), [{ type: 'rejected', group: 1, cmd: CRP.MEASURE_HR }]);
  } finally { setHonestHrv(false); }
});

test('an empty history part has no samples but still asks for the next part; a wild day is an ack', () => {
  const events = decodeFrame(frame(2, CRP.HISTORY_SPO2, new Array(146).fill(0)));
  assert.deepEqual(events, [{ type: 'historyPart', kind: 'spo2', day: 0, part: 0, next: 1 }]);
  assert.deepEqual(decodeFrame(frame(2, CRP.HISTORY_HR, [20, 0, 60])), [{ type: 'ack', group: 2, cmd: CRP.HISTORY_HR }]);
});

const sleepNight =
  '0001010702011301013702020901021302022501022d02030201031302031801032103' +
  '040801040e03043001050002051501052502052d01053403053901061102063301063a03071301072c000805';

test('a captured night: 418 minutes, 245 light, 110 deep, 63 REM, the closing awake adds nothing', () => {
  const [night, ...rest] = decodeFrame(frame(2, CRP.SLEEP, [...fromHex(sleepNight)]), at('2026-07-22T11:00:00Z'));
  assert.equal(rest.length, 0);
  assert.equal(night.stages.length, 418);
  assert.equal(night.stages.filter((s) => s === 'light').length, 245);
  assert.equal(night.stages.filter((s) => s === 'deep').length, 110);
  assert.equal(night.stages.filter((s) => s === 'rem').length, 63);
  assert.equal(night.start, Date.parse('2026-07-22T01:07:00Z'));
});

test('a night is anchored on the wake day, the evening before when it starts before midnight', () => {
  const now = at('2026-07-22T11:00:00Z');
  const after = decodeFrame(frame(2, CRP.SLEEP, [0, 1, 1, 0, 0, 8, 0]), now)[0];
  assert.equal(after.start, Date.parse('2026-07-22T01:00:00Z'));
  assert.equal(after.stages.length, 420);
  const before = decodeFrame(frame(2, CRP.SLEEP, [0, 1, 23, 0, 0, 6, 0]), now)[0];
  assert.equal(before.start, Date.parse('2026-07-21T23:00:00Z'));
  // after 20:00 the coming night is day 0, so last night is day 1
  const evening = decodeFrame(frame(2, CRP.SLEEP, [1, 1, 1, 0, 0, 8, 0]), at('2026-07-22T21:00:00Z'))[0];
  assert.equal(evening.start, Date.parse('2026-07-22T01:00:00Z'));
});

test('a long awake run splits a night and a nap; a short one stays in the night', () => {
  const now = at('2026-07-22T12:00:00Z');
  const two = decodeFrame(frame(2, CRP.SLEEP, [0, 1, 1, 0, 0, 3, 0, 1, 5, 0, 0, 6, 0]), now);
  assert.deepEqual(two.map((b) => [b.start, b.stages.length]), [[Date.parse('2026-07-22T01:00:00Z'), 120], [Date.parse('2026-07-22T05:00:00Z'), 60]]);
  const one = decodeFrame(frame(2, CRP.SLEEP, [0, 1, 1, 0, 0, 2, 0, 2, 2, 30, 0, 4, 0]), now);
  assert.equal(one.length, 1);
  assert.equal(one[0].stages.length, 180);
  assert.equal(one[0].stages.filter((s) => s === 'awake').length, 30);
  assert.deepEqual(decodeFrame(frame(2, CRP.SLEEP, [0])), []);
  assert.deepEqual(decodeFrame(frame(2, CRP.SLEEP, [0, 1, 2, 3])), []);
});

test('sleep is not asked for around 20:00', () => {
  assert.ok(nearSleepRollover(new Date(2026, 6, 22, 19, 57)));
  assert.ok(nearSleepRollover(new Date(2026, 6, 22, 20, 4)));
  assert.ok(!nearSleepRollover(new Date(2026, 6, 22, 20, 5)));
  assert.ok(!nearSleepRollover(new Date(2026, 6, 22, 8, 0)));
});

