// Bluetooth on the phone (react-native-ble-manager); the browser has ble.ts with the same exports. The band needs no pairing:
// the app connects by address, checks the CRP service, subscribes to the replies first and then talks (docs/PROTOCOL.md).
import { PermissionsAndroid, Platform } from 'react-native';
import BleManager from 'react-native-ble-manager';

import { LinkLost } from '../crp/band.ts';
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

/** Tells when the owner turns Bluetooth on: a band out of reach only because of that is reached at once. */
export async function onTurnedOn(run: () => void): Promise<void> {
  await start();
  BleManager.onDidUpdateState(({ state }) => { if (state === 'on') run(); });
}

/** Whether the phone keeps a pairing with this band (Android; iOS does not say). */
export async function bonded(id: string): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  await start();
  return (await limit(BleManager.getBondedPeripherals(), 5_000, 'paired devices').catch(() => [])).some((p) => p.id === id);
}
/** Drops the phone's pairing with it: only while it is not connected, dropping it could end the link. */
export async function forget(id: string): Promise<void> {
  if (await bonded(id)) await limit(BleManager.removeBond(id), 5_000, 'unpairing');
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
/** No step waits for ever: the native library answers nothing at all when a link ends in the middle of some of them. */
function limit<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, no) => { timer = setTimeout(() => no(new Error(`${what}: no answer in ${ms / 1000} s`)), ms); })])
    .finally(() => clearTimeout(timer));
}

/** Opens the connection. `stop`: once it resolves, the attempt ends with an error and lets the band go. */
export async function open(f: Found, handlers: TransportHandlers, stop?: Promise<unknown>): Promise<Transport> {
  await start();
  const id = f.id;
  /** The link is up: only from then on an end belongs to it (the end of the one before can be told late). */
  let up = false;
  let gone = false;
  let status: number | undefined;
  let end: (e: Error) => void = () => {};
  const ended = new Promise<never>((_, no) => { end = no; });
  ended.catch(() => {});
  void stop?.then(() => end(new Error('stopped')));
  const step = <T,>(p: Promise<T>, ms: number, what: string) => limit(Promise.race([p, ended]), ms, what);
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
    end(new LinkLost(status));
    handlers.disconnected(status);
  };
  const discSub = BleManager.onDisconnectPeripheral((e) => {
    if (e.peripheral !== id || !up) return;
    status = e.status;
    close();
  });
  /** Lets the band go; it counts as gone even when the phone does not say so. */
  const release = () => limit(BleManager.disconnect(id), 5_000, 'disconnect').catch(() => {}).then(close);
  try {
    await step(BleManager.connect(id), 20_000, 'connect');
    up = true;
    // Android keeps the list of a paired band's services, and the official firmware and MOOP firmware lay it out differently:
    // after a switch between them the kept one sent writes to the wrong places and the band seemed to answer nothing until both
    // were restarted. It is read afresh on every connection.
    if (Platform.OS === 'android') await limit(BleManager.refreshCache(id), 3_000, 'refresh').catch(() => false);
    const info = await step(BleManager.retrieveServices(id), 15_000, 'services');
    if (!(info.services ?? []).some((s) => same(s.uuid, UUID.service))) throw new Error('This device is not a band with the CRP protocol (no service fdda).');
    const chars = info.characteristics ?? [];
    const has = (uuid: string) => chars.some((c) => same(c.characteristic, uuid));
    // write with a response unless the characteristic takes only writes without one (the Vital)
    const props = Object.values(chars.find((c) => same(c.characteristic, UUID.write))?.properties ?? {}).map(String);
    const noResponse = props.includes('WriteWithoutResponse') && !props.includes('Write');
    // iOS settles the MTU by itself (185 on current phones)
    const mtu = Platform.OS === 'android' ? await limit(BleManager.requestMTU(id, 247), 5_000, 'mtu').catch(() => 23) : 185;
    await step(BleManager.startNotification(id, UUID.service, UUID.reply), 5_000, 'replies');
    const optional = (service: string, uuid: string) => (has(uuid) && !gone ? limit(BleManager.startNotification(id, service, uuid), 5_000, 'notification').catch(() => {}) : undefined);
    await optional(UUID.batteryService, UUID.battery);
    await optional(UUID.service, UUID.steps);
    await optional(UUID.heartService, UUID.heart);
    // a link that ended in one of the steps that may fail, or a stop asked for meanwhile
    await Promise.race([ended, Promise.resolve()]);
    return {
      id,
      name: info.name ?? f.name ?? 'Band',
      async write(frame) {
        if (gone) throw new Error('The band is not connected.');
        const data = Array.from(frame);
        await limit(noResponse ? BleManager.writeWithoutResponse(id, UUID.service, UUID.write, data, 20) : BleManager.write(id, UUID.service, UUID.write, data, 20), 5_000, 'write');
      },
      async readBattery() {
        if (gone || !has(UUID.battery)) return null;
        const v = await limit(BleManager.read(id, UUID.batteryService, UUID.battery), 5_000, 'read');
        return v.length ? v[0] : null;
      },
      async readSteps() {
        if (gone || !has(UUID.steps)) return null;
        return Uint8Array.from(await limit(BleManager.read(id, UUID.service, UUID.steps), 5_000, 'read'));
      },
      async readDeviceInfo() { return {}; },
      mtu,
      ...(has(UUID.ota) ? {
        async writeData(bytes: Uint8Array) {
          if (gone) throw new Error('The band is not connected.');
          await limit(BleManager.writeWithoutResponse(id, UUID.service, UUID.ota, Array.from(bytes), bytes.length), 5_000, 'write');
        },
      } : {}),
      // MOOP firmware 0.7.0 lets a phone pair only after a press of its button; a pairing that no longer fits the band's is
      // dropped between two connections (crp/link.ts), not in the middle of this one (that could drop the link)
      ...(Platform.OS === 'android' ? {
        async bond() { await limit(BleManager.createBond(id), 45_000, 'pairing'); },
        bonded: () => bonded(id),
      } : {}),
      disconnect() { void release(); },
    };
  } catch (e) {
    // an end of the link in the middle of a step can show as that step's own failure: the reason counts
    const lost = gone && up;
    await release();
    throw lost ? new LinkLost(status) : e;
  }
}
