// Bluetooth on the phone (react-native-ble-manager); the browser has ble.ts with the same exports. The band needs no pairing:
// the app connects by address, checks the CRP service, subscribes to the replies first and then talks (docs/PROTOCOL.md).
import { PermissionsAndroid, Platform } from 'react-native';
import BleManager from 'react-native-ble-manager';

import { type Found, type Transport, type TransportHandlers, UUID } from './types.ts';

export const BLE: 'web' | 'native' = 'native';

let started: Promise<void> | null = null;
const start = () => (started ??= BleManager.start({ showAlert: false }));

/** Android 12+ asks for "Nearby devices" (scan and connect); older Android for the location a scan needs there. iOS asks by itself. */
export async function askPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const wanted =
    Number(Platform.Version) >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}

export async function available(): Promise<boolean> {
  await start();
  return (await BleManager.checkState()) === 'on';
}

/** The phone has no chooser: the screen "scan" lists the devices and the owner taps one. */
export async function choose(_all = false): Promise<Found> { throw new Error('scan'); }
export const canRemember = () => true;
/** A remembered band is reached by its address, without a scan. */
export async function known(id: string): Promise<Found | null> { return { id, name: '', rssi: 0 }; }

/**
 * The devices the phone holds already (a band held by the vendor's app does not advertise), the bonded ones, then every named
 * device nearby for `seconds`.
 */
export async function scan(seconds: number, onFound: (f: Found) => void): Promise<void> {
  await start();
  const list = async (run: Promise<{ id: string; name?: string; rssi?: number }[]>) => {
    for (const p of await run.catch(() => [])) if (p.name) onFound({ id: p.id, name: p.name, rssi: p.rssi ?? 0 });
  };
  await list(BleManager.getConnectedPeripherals([]));
  if (Platform.OS === 'android') await list(BleManager.getBondedPeripherals());
  const seen = new Set<string>();
  const sub = BleManager.onDiscoverPeripheral((p) => {
    const name = p.name ?? p.advertising?.localName;
    if (!name || seen.has(p.id)) return;
    seen.add(p.id);
    onFound({ id: p.id, name, rssi: p.rssi });
  });
  try {
    await BleManager.scan({ seconds, allowDuplicates: false });
    await new Promise((r) => setTimeout(r, seconds * 1000 + 300));
  } finally {
    sub.remove();
    await BleManager.stopScan().catch(() => {});
  }
}

const same = (a: string, b: string) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x === y || y.startsWith(`0000${x}-`) || x.startsWith(`0000${y}-`);
};
const withTimeout = <T,>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what}: no answer in ${ms / 1000} s`)), ms))]);

export async function open(f: Found, handlers: TransportHandlers): Promise<Transport> {
  await start();
  const id = f.id;
  let gone = false;
  const valueSub = BleManager.onDidUpdateValueForCharacteristic(({ peripheral, characteristic, value }) => {
    if (peripheral !== id || gone) return;
    const bytes = Uint8Array.from(value);
    if (same(characteristic, UUID.reply)) handlers.reply(bytes);
    else if (same(characteristic, UUID.steps)) handlers.steps(bytes);
    else if (same(characteristic, UUID.battery)) { if (bytes.length) handlers.battery(bytes[0]); }
    else if (same(characteristic, UUID.heart)) handlers.heartRate(bytes);
  });
  const close = () => {
    if (gone) return;
    gone = true;
    valueSub.remove();
    discSub.remove();
    handlers.disconnected();
  };
  const discSub = BleManager.onDisconnectPeripheral(({ peripheral }) => { if (peripheral === id) close(); });
  try {
    await withTimeout(BleManager.connect(id), 40_000, 'connect');
    // Android keeps the list of a paired band's services, and the official firmware and MOOP firmware lay it out differently:
    // after a switch between them the kept one sent writes to the wrong places and the band seemed to answer nothing until both
    // were restarted. It is read afresh on every connection.
    if (Platform.OS === 'android') await BleManager.refreshCache(id).catch(() => false);
    const info = await withTimeout(BleManager.retrieveServices(id), 15_000, 'services');
    if (!(info.services ?? []).some((s) => same(s.uuid, UUID.service))) throw new Error('This device is not a band with the CRP protocol (no service fdda).');
    const chars = info.characteristics ?? [];
    const has = (uuid: string) => chars.some((c) => same(c.characteristic, uuid));
    // write with a response unless the characteristic takes only writes without one (the Vital)
    const props = Object.values(chars.find((c) => same(c.characteristic, UUID.write))?.properties ?? {}).map(String);
    const noResponse = props.includes('WriteWithoutResponse') && !props.includes('Write');
    // iOS settles the MTU by itself (185 on current phones)
    const mtu = Platform.OS === 'android' ? await BleManager.requestMTU(id, 247).catch(() => 23) : 185;
    await BleManager.startNotification(id, UUID.service, UUID.reply);
    if (has(UUID.battery)) await BleManager.startNotification(id, UUID.batteryService, UUID.battery).catch(() => {});
    if (has(UUID.steps)) await BleManager.startNotification(id, UUID.service, UUID.steps).catch(() => {});
    if (has(UUID.heart)) await BleManager.startNotification(id, UUID.heartService, UUID.heart).catch(() => {});
    return {
      id,
      name: info.name ?? f.name ?? 'Band',
      async write(frame) {
        if (gone) throw new Error('The band is not connected.');
        const data = Array.from(frame);
        await withTimeout(noResponse ? BleManager.writeWithoutResponse(id, UUID.service, UUID.write, data, 20) : BleManager.write(id, UUID.service, UUID.write, data, 20), 5_000, 'write');
      },
      async readBattery() {
        if (gone || !has(UUID.battery)) return null;
        const v = await BleManager.read(id, UUID.batteryService, UUID.battery);
        return v.length ? v[0] : null;
      },
      async readSteps() {
        if (gone || !has(UUID.steps)) return null;
        return Uint8Array.from(await BleManager.read(id, UUID.service, UUID.steps));
      },
      async readDeviceInfo() { return {}; },
      mtu,
      ...(has(UUID.ota) ? {
        async writeData(bytes: Uint8Array) {
          if (gone) throw new Error('The band is not connected.');
          await withTimeout(BleManager.writeWithoutResponse(id, UUID.service, UUID.ota, Array.from(bytes), bytes.length), 5_000, 'write');
        },
      } : {}),
      // MOOP firmware 0.7.0 lets a phone pair only after a press of its button; a pairing that no longer fits the band's is
      // dropped by the store (unbond) and the next connection pairs, not in the middle of this one (that could drop the link)
      ...(Platform.OS === 'android' ? {
        async bond() {
          await withTimeout(BleManager.createBond(id), 45_000, 'pairing');
        },
        async bonded() {
          return (await BleManager.getBondedPeripherals().catch(() => [])).some((p) => p.id === id);
        },
        async unbond() {
          if (!(await BleManager.getBondedPeripherals().catch(() => [])).some((p) => p.id === id)) return false;
          await BleManager.removeBond(id).catch(() => {});
          return true;
        },
      } : {}),
      disconnect() { void BleManager.disconnect(id).catch(() => {}).finally(close); },
    };
  } catch (e) {
    await BleManager.disconnect(id).catch(() => {});
    close();
    throw e;
  }
}
