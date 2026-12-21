// The band itself: connection, battery, find it, alarms, settings, the survey of functions, power and the log.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { applyBackground, backgroundAvailable, backgroundWanted, setBackgroundWanted } from '@/src/state/background';

import { firmwareUpdate, isMoopFirmware, NEWEST_FIRMWARE, parseFirmware } from '@/src/data/firmware';
import { BLE_KIND, canRemember, connect, connectAny, connectDemo, disconnect, find, resync, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Rings } from '@/src/ui/charts';
import { ago, Btn, Card, Item, Screen, Section, Toggle } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

export default function Band() {
  const { C, S } = useTheme();
  const b = useApp((s) => s.data.band);
  const conn = useApp((s) => s.conn);
  const finding = useApp((s) => s.finding);
  const syncing = useApp((s) => s.sync);
  const demo = useApp((s) => s.demo);
  const on = conn === 'on';
  const goScan = (r: 'ok' | 'scan') => { if (r === 'scan') router.push('/scan'); };
  const hasBand = !!b.id && b.id !== 'sim';
  const fw = parseFirmware(b.firmware);
  const newer = firmwareUpdate(b.firmware);
  const [bg, setBg] = useState<boolean | null>(null);
  useEffect(() => { void backgroundWanted().then(setBg); }, []);
  // a band connected for the first time starts the schedule
  useEffect(() => { void applyBackground(hasBand).catch(() => {}); }, [hasBand]);
  return (
    <Screen tabs title={t('Band')}>
      <Card>
        <View style={[S.row, { gap: 16 }]}>
          {b.battery !== undefined ? (
            <Rings size={94} items={[{ value: Math.min(100, b.battery) / 100, color: b.battery <= 15 ? C.danger : C.teal, label: t('battery') }]}>
              <Text style={[S.big, { fontSize: 21 }]}>{Math.min(100, b.battery)} %</Text>
            </Rings>
          ) : null}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[S.h2, { fontSize: 22, marginBottom: 0 }]}>{b.name || t('No band')}</Text>
            <Text style={[S.text, on && { color: C.pillText }]}>{on ? t('Connected') : conn === 'connecting' ? t('Connecting') : t('Not connected')}</Text>
            {b.battery !== undefined ? <Text style={S.dim}>{b.battery > 100 ? t('charging') : `${t('battery')} · ${ago(b.batteryAt)}`}</Text> : null}
          </View>
        </View>
        <View style={{ marginVertical: 10, gap: 4 }}>
          <View style={S.between}><Text style={S.dim}>{t('Last read')}</Text><Text style={S.text}>{ago(b.lastSync)}</Text></View>
          {fw || b.firmware ? (
            <View style={S.between}>
              <Text style={S.dim}>{t('Firmware')}</Text>
              <Text style={[S.text, newer ? { color: C.teal } : null]}>{fw ? (newer ? t('{cur}, {v} is out', { cur: fw.version, v: newer }) : NEWEST_FIRMWARE[fw.model] ? t('{v}, the newest known', { v: fw.version }) : fw.version) : b.firmware}</Text>
            </View>
          ) : null}
          {/* MOOP firmware too: its screen switches back to the vendor's firmware and installs another */}
          {fw || isMoopFirmware(b.firmware) ? <Btn small style={{ alignSelf: 'flex-start', marginTop: 6 }} label={t('Firmware update')} onPress={() => router.push('/firmware')} /> : null}
          {b.worn === false ? <Text style={S.dim}>{t('the band is not on the wrist')}</Text> : null}
        </View>
        <View style={[S.row, { flexWrap: 'wrap' }]}>
          {on ? (
            <>
              <Btn primary style={{ flex: 1 }} disabled={!!syncing} label={syncing ? t('Reading') : t('Read everything again')} onPress={() => void resync()} />
              <Btn label={t('Disconnect')} onPress={disconnect} />
            </>
          ) : (
            <>
              <Btn primary style={{ flex: 1 }} disabled={conn === 'connecting'} label={t('Connect the band')} onPress={() => void connectAny().then(goScan)} />
              {BLE_KIND === 'web' ? <Btn disabled={conn === 'connecting'} label={t('All devices')} onPress={() => void connect(true)} /> : null}
            </>
          )}
        </View>
        {!on && !demo ? (
          <>
            {b.id && !canRemember() ? <Text style={[S.dim, { marginTop: 8 }]}>{t('This browser does not remember the band after a reload, so it must be picked again.')}</Text> : null}
            <Text style={[S.dim, { marginVertical: 8 }]}>{t('A band held by the vendor\'s app cannot be found. Force-stop that app first (Android: Settings → Apps → the app → Force stop).')}</Text>
            <Btn small label={t('Try the demo without a band')} onPress={() => void connectDemo()} />
          </>
        ) : null}
      </Card>
      {backgroundAvailable && bg !== null ? (
        <Card>
          <View style={S.between}>
            <Text style={[S.h2, { flex: 1 }]}>{t('Read in the background')}</Text>
            <Toggle label={t('Read in the background')} value={bg} onChange={(v) => { setBg(v); void setBackgroundWanted(v, hasBand).catch(() => {}); }} />
          </View>
          <Text style={S.dim}>{t('Every few hours, also with MOOP closed, the phone reads the band and passes the data on to Health Connect if that is on. Android picks the exact time to save battery.')}</Text>
        </Card>
      ) : null}
      <Section>{t('On the band')}</Section>
      <View style={S.list}>
        <Item first icon="band" disabled={!on} title={finding ? t('Stop finding') : t('Find the band')} sub={finding ? t('The band is vibrating') : t('The band starts to vibrate')} onPress={() => void find(!finding)} />
        <Item icon="today" disabled={!on} title="Happy Band" sub={t('Vibration rhythms: pulse, heartbeat, wave, rising')} onPress={() => router.push('/happy')} />
        <Item icon="sport_timer" title={t('Alarms')} sub={b.alarms ? t('{n} on', { n: b.alarms.filter((a) => a.on).length }) : t('read from the band')} onPress={() => router.push('/alarms')} />
      </View>
      <Section>{t('Settings and help')}</Section>
      <View style={S.list}>
        <Item first icon="settings" title={t('Band settings')} sub={t('Heart rate alert, move reminder, vibration, measuring')} onPress={() => router.push('/band-settings')} />
        <Item title={t('Test all functions')} sub={t('Measures and tries everything once; the result for finding problems')} onPress={() => router.push('/selftest')} />
        <Item title={t('Survey of functions')} sub={t('What this band answers, hidden functions included')} onPress={() => router.push('/probe')} />
        <Item title={t('Restart and power off')} sub={t('Restart, power off, factory reset')} onPress={() => router.push('/power')} />
        <Item title={t('Communication log')} sub={t('For finding problems')} onPress={() => router.push('/log')} />
      </View>
      {b.gomoreKey === false ? <View style={[S.banner, { borderColor: C.warn }]}><Text style={S.text}>{t('The band\'s licence for its steps and sleep algorithm is not valid, so the band counts no steps, calories or sleep. Only the band\'s official app can renew it: open Da Halo with the band once, then force-stop it so MOOP can reach the band again.')}</Text></View> : null}
    </Screen>
  );
}
