// Run: node --test src/state/updateByItself.test.mjs
// Firmware that updates by itself, and the week sent to the owner's server, through the real store: a pretend phone and a band
// with two banks (simPhone.mjs). What must hold in every end: the band runs a firmware, and the official one stays on it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { later, makeBand, newPhone, run, serve, setClock, showApp, startApp } from './simPhone.mjs';
import { TOLD, turned } from '../data/autoUpdate.ts';

const V = (v) => `MOOP-I7W3-${v}`;
const MOY = 'MOY-I7W3-1.3.2';
const feedAsked = (phone) => phone.requests.filter(([u]) => u.endsWith('/latest.json')).length;
const zipAsked = (phone) => phone.requests.filter(([u]) => u.endsWith('.zip')).length;
/** Whether the days were read (2/15) from the band while it ran `fw`. */
const daysRead = (band, fw, from = 0) => band.asked.slice(from).some(([f, q]) => f === fw && q === '2/15');

/** The app has known the band since this morning, and the owner allowed updates (`on`). */
async function known({ on = true, band = makeBand(), hour = 11 } = {}) {
  setClock(hour);
  const phone = newPhone(band);
  serve(V('0.7.15'));
  phone.storage.set('moop.band', JSON.stringify({ id: phone.address, name: 'WOWME Vital', firmware: band.firmware }));
  if (on) phone.storage.set('moop-firmware-auto', JSON.stringify(turned({ on: false }, true, band.firmware)));
  return { phone, band };
}
const stored = (phone) => JSON.parse(phone.storage.get('moop-firmware-auto') ?? '{}');
const read = async () => { const app = await startApp(); return { app, result: await run(app.backgroundSync()) }; };

test('allowed: the new version goes in, the official one stays, and the owner is told once', async () => {
  const { phone, band } = await known();
  const { app, result } = await read();
  assert.equal(result, 'read');
  assert.deepEqual(band.banks, { A: V('0.7.15'), B: MOY });
  assert.equal(band.runs, 'A');
  assert.deepEqual(band.history, [`starts ${MOY}`, `starts ${V('0.7.15')}`]);
  assert.equal(band.link, null, 'the band is let go');
  const a = stored(phone);
  assert.deepEqual([a.ran, a.started, a.last.version, a.tell], [V('0.7.15'), undefined, V('0.7.15'), TOLD.done]);
  // the days were read before, and nothing of the official firmware was taken for the owner's
  assert.deepEqual([daysRead(band, V('0.7.14')), daysRead(band, MOY)], [true, false]);
  showApp(true);
  await run(1_000);
  assert.equal(app.getState().notice, TOLD.done);
  assert.equal(stored(phone).tell, undefined);
});

test('not allowed: the server is never asked', async () => {
  const { phone, band } = await known({ on: false });
  assert.equal((await read()).result, 'read');
  assert.equal(phone.requests.length, 0);
  assert.deepEqual(band.history, []);
});

test('a version the server does not mark for it is left to the owner, and the server is asked again after six hours', async () => {
  const { phone, band } = await known();
  serve(V('0.7.15'), { auto: false });
  await read();
  await later(150);
  await read();
  assert.deepEqual([feedAsked(phone), zipAsked(phone), band.history.length], [1, 0, 0]);
  await later(240);
  await read();
  assert.equal(feedAsked(phone), 2);
});

test('it waits for the battery, and goes in once the band is charged', async () => {
  const { phone, band } = await known({ band: makeBand({ battery: 40 }) });
  await read();
  assert.deepEqual([stored(phone).waits, band.history.length, zipAsked(phone)], [V('0.7.15'), 0, 0]);
  band.battery = 80;
  await later(120);
  await read();
  assert.equal(band.firmware, V('0.7.15'));
  assert.equal(stored(phone).waits, undefined);
});

test('not at night, and not during an effort', async () => {
  const night = await known({ hour: 3 });
  await read();
  assert.deepEqual([feedAsked(night.phone), night.band.history.length], [0, 0]);
  // the pretend band is in training from five to six
  setClock(17, 40);
  const { band, phone } = await known({ hour: 17 });
  await later(40);
  await read();
  assert.deepEqual([zipAsked(phone), band.history.length], [0, 0]);
  await later(120);
  await read();
  assert.equal(band.firmware, V('0.7.15'));
});

test('the connection lost on the way: the band waits on the official firmware, whose days are not taken in, and the next read finishes it', async () => {
  const { phone, band } = await known({ band: makeBand({ dropAfter: 100, dropFor: 600_000 }) });
  await read();
  assert.equal(band.firmware, MOY);
  assert.equal(stored(phone).started?.version, V('0.7.15'));
  const from = band.asked.length;
  await later(120);
  await read();
  assert.deepEqual(band.banks, { A: V('0.7.15'), B: MOY });
  assert.equal(band.firmware, V('0.7.15'));
  assert.equal(daysRead(band, MOY, from), false);
  assert.equal(stored(phone).tell, TOLD.done);
});

test('the app killed on the way: the next start finishes it', async () => {
  const { phone, band } = await known();
  const app = await startApp();
  void app.backgroundSync();
  for (let i = 0; i < 600 && !band.transfer?.packets; i++) await run(1_000);
  assert.ok(band.transfer.packets > 0);
  await startApp(); // the system ends it; nothing runs until the next background read
  assert.deepEqual([band.firmware, band.banks.A], [MOY, 'half written']);
  await later(120);
  await read();
  assert.deepEqual([band.firmware, band.banks.B], [V('0.7.15'), MOY]);
  assert.equal(stored(phone).tell, TOLD.done);
});

test('a firmware the band gives up is told, and only a newer one goes in after it', async () => {
  const { phone, band } = await known({ band: makeBand({ broken: V('0.7.15') }) });
  await read();
  await later(120);
  await read();
  assert.equal(band.firmware, MOY);
  assert.deepEqual([stored(phone).bad, stored(phone).tell], [V('0.7.15'), TOLD.gaveUp]);
  const n = band.history.length;
  for (let i = 0; i < 4; i++) { await later(120); await read(); }
  assert.equal(band.history.length, n);
  setClock(11, 0, 27);
  serve(V('0.7.16'));
  await read();
  assert.deepEqual([band.firmware, band.banks.B], [V('0.7.16'), MOY]);
});

test('one the band gives up two hours after it was read is not put back either', async () => {
  const { phone, band } = await known();
  await read();
  assert.equal(band.firmware, V('0.7.15'));
  band.runs = 'B';
  await later(120);
  await read();
  assert.deepEqual([stored(phone).bad, band.firmware], [V('0.7.15'), MOY]);
});

test('a damaged download never reaches the band and is no try', async () => {
  const { phone, band } = await known();
  serve(V('0.7.15'), { damaged: true });
  await read();
  assert.deepEqual([band.history.length, band.firmware, stored(phone).tries], [0, V('0.7.14'), undefined]);
  serve(V('0.7.15'));
  await later(120);
  await read();
  assert.equal(band.firmware, V('0.7.15'));
});

test('a band that refuses the way over the official firmware keeps its own, and MOOP stops after three tries', async () => {
  const { phone, band } = await known({ band: makeBand({ refuses: true }) });
  setClock(9);
  for (let i = 0; i < 5; i++) { await read(); await later(130); }
  assert.deepEqual(band.banks, { A: V('0.7.14'), B: MOY });
  assert.deepEqual([band.firmware, band.history.length], [V('0.7.14'), 0]);
  assert.equal(stored(phone).tell, TOLD.failed);
  assert.equal(band.asked.filter(([, q]) => q === '4/17').length, 3);
});

test('the app opened in the middle: it goes on, says so and keeps the band', async () => {
  const { band } = await known();
  const app = await startApp();
  const done = app.backgroundSync();
  for (let i = 0; i < 600 && !band.transfer?.packets; i++) await run(1_000);
  showApp(true);
  await run(500);
  assert.match(app.getState().notice, /updating the band's firmware by itself/);
  await run(done);
  assert.equal(band.firmware, V('0.7.15'));
  assert.notEqual(band.link, null);
});

test('the week goes to the owner\'s server without the band\'s address, at most every three hours', async () => {
  const { phone } = await known({ on: false });
  const sent = () => phone.requests.filter(([u]) => u === 'https://data.example.com/');
  const app = await startApp();
  await run(app.backgroundSync());
  assert.equal(sent().length, 0);
  await run(app.shareTo(`https://data.example.com/#${'aB3_-'.repeat(8)}`));
  assert.equal(sent().length, 1);
  assert.deepEqual(JSON.parse(phone.storage.get('moop-share')).note.text, 'Baterie drží.');
  const { method, headers, body } = sent()[0][1];
  assert.equal(method, 'POST');
  assert.equal(headers.Authorization, `Bearer ${'aB3_-'.repeat(8)}`);
  assert.match(body, /heart rate/i);
  assert.doesNotMatch(body, /C1:02:A3:04:B5:06|c1 ?02 ?a3 ?04 ?b5 ?06|06 ?b5 ?04 ?a3 ?02 ?c1/i);
  await later(120);
  await run(app.backgroundSync());
  assert.equal(sent().length, 1);
  await later(120);
  await run(app.backgroundSync());
  assert.equal(sent().length, 2);
  // the key is not among the app's plain settings
  assert.equal([...phone.storage].some(([k, v]) => k === 'moop-share' && v.includes('aB3_-aB3_-')), false);
});
