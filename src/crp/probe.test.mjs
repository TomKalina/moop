// Run: node --test src/crp/probe.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Band } from './band.ts';
import { identityResults, macFromSystemId, PROBES, probeReport, probeResult } from './probe.ts';
import { frame } from './protocol.ts';
import { SimBand } from './sim.ts';

test('the survey only asks: no frame that sets, starts, erases or updates', () => {
  const ids = PROBES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'every probe has its own id');
  for (const p of PROBES) {
    const [g, c] = [p.frame[4], p.frame[5]];
    const sub = p.frame[6];
    // group 1 sets and measures: only the question of 1/42 (sub-command 0) is allowed; never the PIN 1/41
    if (g === 1) assert.deepEqual([c, sub], [42, 0], p.id);
    // group 3: no reset (0), shutdown (1), restart (14); the light only its question (sub-command 2)
    if (g === 3) assert.ok([3, 4, 6, 7, 13, 27].includes(c) || (c === 31 && sub === 2), p.id);
    // no firmware update (4), no writes of device info (5/1, 5/3, 5/6, 5/8, 5/12), factory tests only their two questions
    assert.notEqual(g, 4, p.id);
    if (g === 5) assert.ok([0, 2, 7, 13, 17].includes(c), p.id);
    if (g === 6) assert.ok([5, 6].includes(c), p.id);
    // group 7: no key (3), no end of sleep (11); apnoe, breathing, energy and cycle only their questions
    if (g === 7) assert.ok([0, 1, 4, 7, 8, 10, 12, 13, 14].includes(c) || (c === 15 && [0, 2, 3].includes(sub)) || (c === 16 && [0, 1].includes(sub)) || (c === 17 && sub === 0) || (c === 18 && sub === 0), p.id);
    // alarms and vibration only their questions, no find (9/2)
    if (g === 9) assert.ok((c === 0 && sub === 1) || (c === 1 && sub === 3), p.id);
    // recording: no start (1), delete (4), download (5), stream (7), config write (10); the mode only its question
    if (g === 10) assert.ok([0, 2, 9, 11, 13].includes(c) || (c === 14 && sub === 0), p.id);
    // flash log: only its state
    if (g === 12) assert.equal(c, 0, p.id);
  }
});

test('results in words, and the report', async () => {
  const fw = PROBES.find((p) => p.id === '3/3');
  assert.deepEqual(probeResult(fw, frame(3, 3, Array.from('MOY-I7W3-1.3.1', (ch) => ch.charCodeAt(0)))), { id: '3/3', answered: true, text: 'MOY-I7W3-1.3.1', hex: '4d4f592d493757332d312e332e31' });
  assert.equal(probeResult(PROBES.find((p) => p.id === '2/6'), frame(2, 6, [6])).text, 'every 30 min');
  assert.equal(probeResult(PROBES.find((p) => p.id === '3/6'), frame(3, 6, [71, 0x6e, 0x0f])).text, '71 %, 3950 mV');
  assert.equal(probeResult(PROBES.find((p) => p.id === '7/16/0'), frame(7, 16, [0, 1])).text, 'short reply (2 bytes)');
  assert.equal(probeResult(fw, null).answered, false);

  const band = new Band();
  band.gapMs = 0;
  band.transport = new SimBand(band.handlers, { delayMs: 0 });
  const results = [];
  for (const p of PROBES) results.push(probeResult(p, (await band.ask(p.frame, { match: p.match, timeoutMs: 40, tries: 1 }))?.frame ?? null));
  const answered = results.filter((r) => r.answered).map((r) => r.id);
  assert.ok(answered.includes('2/22/0.0') && answered.includes('7/14/0.0') && answered.includes('9/1/3'));
  assert.ok(!answered.includes('7/15/0'), 'the pretend band knows no apnoe');
  assert.match(probeReport(results), /## Device\n\+ Firmware version \[3\/3\]: MOY-I7W3-1\.3\.1/);
});

test('the address from the system id (MAC with FF FE in the middle, in either order)', () => {
  assert.equal(macFromSystemId(Uint8Array.from([0x7e, 0x42, 0x10, 0xfe, 0xff, 0x5f, 0x3a, 0xc2])), 'C2:3A:5F:10:42:7E');
  assert.equal(macFromSystemId(Uint8Array.from([0xc2, 0x3a, 0x5f, 0xff, 0xfe, 0x10, 0x42, 0x7e])), 'C2:3A:5F:10:42:7E');
  assert.equal(macFromSystemId(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])), null);
  const rows = identityResults({ '2a23': Uint8Array.from([0x7e, 0x42, 0x10, 0xfe, 0xff, 0x5f, 0x3a, 0xc2]), '2a29': Uint8Array.from([0x4d, 0x4f, 0x59]) });
  assert.deepEqual(rows.map((r) => [r.id, r.text]), [['mac', 'C2:3A:5F:10:42:7E'], ['dis/2a23', '7e4210feff5f3ac2'], ['dis/2a29', 'MOY']]);
  const report = probeReport(rows);
  assert.match(report, /^## Bluetooth identity\n\+ MAC address: C2:3A:5F:xx:xx:xx\n/);
  assert.match(report, /System ID: left out/);
  assert.ok(!report.includes('10:42:7E') && !report.includes('7e4210'), 'the shared report does not name the band');
  assert.equal(identityResults({})[0].answered, false);
});

test('readers on the Vital\'s own replies (survey of 10. 12. 2026)', () => {
  const read = (id, hex) => probeResult(PROBES.find((p) => p.id === id), Uint8Array.from([0xfd, 0xda, 0x10, 0, 0, 0, ...Buffer.from(hex, 'hex')])).text;
  assert.equal(read('5/2', '034937570b574f574d4520566974616c'), 'I7W, WOWME Vital');
  assert.equal(read('2/13/0', '00940d0000e0fd1c0000000000bc8d0300'), '3476 steps, 190 kcal, 2329 m');
  assert.equal(read('2/20/0', '01' + '00'.repeat(75)), '0 stored');
  assert.equal(read('2/6', 'ff'), 'continuous');
  assert.equal(read('2/16/0.0', '0000' + ['20', '31', '3a'].map((v) => v + '00' + '00'.repeat(10)).join('')), '3 values, 32–58 ms');
  assert.equal(read('7/4', '00'.repeat(108) + 'd4d6166b342a186b846f196b'), '3 stored');
});
