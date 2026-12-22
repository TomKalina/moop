// Bluetooth in the browser (Web Bluetooth: Chrome and Edge; not Safari, not Firefox). The phone has ble.native.ts with the same
// exports. The GATT layout and the order of the subscriptions follow the vendor's SDK (docs/PROTOCOL.md, 1.1–1.4).
import { type Found, type Transport, type TransportHandlers, UUID } from './types.ts';

export const BLE: 'web' | 'native' = 'web';
/** Without a way to read the negotiated MTU, a frame is written in parts that fit the smallest one. */
const CHUNK = 20;
const OPTIONAL = [UUID.service, 0x180f, 0x180d, 0x180a];
const devices = new Map<string, BluetoothDevice>();
const bt = (): Bluetooth | null => (typeof navigator !== 'undefined' && 'bluetooth' in navigator ? navigator.bluetooth : null);

export async function available(): Promise<boolean> {
  const b = bt();
  if (!b) return false;
  return b.getAvailability ? b.getAvailability().catch(() => true) : true;
}
/** The browser does not tell, and keeps no pairing a page could see or drop. */
export async function onTurnedOn(_run: () => void): Promise<void> {}
export async function bonded(_id: string): Promise<boolean> { return false; }
export async function forget(_id: string): Promise<void> {}
/** No permission to ask on the web: the browser's chooser is the permission. */
export async function askPermission(): Promise<boolean> { return true; }

/** The browser's chooser; must be called from a tap. `all` lists every device nearby. */
export async function choose(all = false): Promise<Found> {
  const b = bt();
  if (!b) throw new Error('no-bluetooth');
  const d = await b.requestDevice(
    all ? { acceptAllDevices: true, optionalServices: OPTIONAL }
      : { filters: [{ services: [UUID.service] }, { namePrefix: 'WOWME' }, { namePrefix: 'Vital' }, { namePrefix: 'MOY' }], optionalServices: OPTIONAL },
  );
  devices.set(d.id, d);
  return { id: d.id, name: d.name ?? '', rssi: 0 };
}

/** The web has no scan: `choose` is used instead. */
export async function scan(_seconds: number, _onFound: (f: Found) => void): Promise<void> {}

export const canRemember = () => typeof bt()?.getDevices === 'function';

/** A band this page was allowed before, where the browser keeps the permission. */
export async function known(id: string): Promise<Found | null> {
  const b = bt();
  if (!b?.getDevices) return null;
  const d = (await b.getDevices().catch(() => [])).find((x) => x.id === id);
  if (!d) return null;
  devices.set(d.id, d);
  return { id: d.id, name: d.name ?? '', rssi: 0 };
}

const bytes = (v: DataView) => new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength));
const withTimeout = <T,>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what}: no answer in ${ms / 1000} s`)), ms))]);

/** Opens the connection. `stop`: once it resolves, the attempt ends with an error and lets the band go. */
export async function open(f: Found, handlers: TransportHandlers, stop?: Promise<unknown>): Promise<Transport> {
  const stopped = new Promise<never>((_, no) => { void stop?.then(() => no(new Error('stopped'))); });
  stopped.catch(() => {});
  try {
    return await Promise.race([openGatt(f, handlers), stopped]);
  } catch (e) {
    // an attempt that ended half way holds the band's only connection otherwise
    devices.get(f.id)?.gatt?.disconnect();
    throw e;
  }
}

async function openGatt(f: Found, handlers: TransportHandlers): Promise<Transport> {
  const device = devices.get(f.id);
  if (!device?.gatt) throw new Error('The browser has no access to this band. Connect it again.');
  let gone = false;
  const onDisconnect = () => {
    if (gone) return;
    gone = true;
    device.removeEventListener('gattserverdisconnected', onDisconnect);
    handlers.disconnected();
  };
  device.addEventListener('gattserverdisconnected', onDisconnect);
  const server = await withTimeout(device.gatt.connect(), 20_000, 'connect');
  const service = await withTimeout(server.getPrimaryService(UUID.service), 15_000, 'service').catch(() => {
    throw new Error('This device is not a band with the CRP protocol (no service fdda).');
  });
  const writeChar = await service.getCharacteristic(UUID.write);
  // the Vital takes only writes without a response; another band may take only writes with one
  const noResponse = writeChar.properties.writeWithoutResponse;
  const subscribe = async (c: BluetoothRemoteGATTCharacteristic, on: (b: Uint8Array) => void) => {
    c.addEventListener('characteristicvaluechanged', () => { if (c.value) on(bytes(c.value)); });
    await c.startNotifications();
  };
  // replies first: a reply that comes before the subscription is lost
  await subscribe(await service.getCharacteristic(UUID.reply), handlers.reply);
  let stepsChar: BluetoothRemoteGATTCharacteristic | null = null;
  let batteryChar: BluetoothRemoteGATTCharacteristic | null = null;
  const optional = async (run: () => Promise<void>) => { await run().catch(() => {}); };
  await optional(async () => {
    batteryChar = await (await server.getPrimaryService(0x180f)).getCharacteristic(0x2a19);
    await subscribe(batteryChar, (b) => { if (b.length) handlers.battery(b[0]); });
  });
  await optional(async () => { stepsChar = await service.getCharacteristic(UUID.steps); await subscribe(stepsChar, handlers.steps); });
  await optional(async () => { await subscribe(await (await server.getPrimaryService(0x180d)).getCharacteristic(0x2a37), handlers.heartRate); });

  return {
    id: device.id,
    name: device.name ?? 'Band',
    async write(frame) {
      if (gone) throw new Error('The band is not connected.');
      for (let i = 0; i < frame.length; i += CHUNK) {
        const part = frame.slice(i, i + CHUNK);
        await withTimeout(noResponse ? writeChar.writeValueWithoutResponse(part) : writeChar.writeValueWithResponse(part), 5_000, 'write');
      }
    },
    async readBattery() {
      if (!batteryChar || gone) return null;
      const v = await (batteryChar as BluetoothRemoteGATTCharacteristic).readValue();
      return v.byteLength ? v.getUint8(0) : null;
    },
    async readSteps() {
      const c = stepsChar as BluetoothRemoteGATTCharacteristic | null;
      if (!c || gone || !c.properties.read) return null;
      return bytes(await c.readValue());
    },
    async readDeviceInfo() {
      const out: Record<string, Uint8Array> = {};
      const info = gone ? null : await server.getPrimaryService(0x180a).catch(() => null);
      if (!info) return out;
      for (const uuid of [0x2a23, 0x2a24, 0x2a25, 0x2a26, 0x2a27, 0x2a28, 0x2a29]) {
        const c = await info.getCharacteristic(uuid).catch(() => null);
        const v = c ? await c.readValue().catch(() => null) : null;
        if (v) out[uuid.toString(16)] = bytes(v);
      }
      return out;
    },
    disconnect() {
      if (device.gatt?.connected) device.gatt.disconnect();
      else onDisconnect();
    },
  };
}
