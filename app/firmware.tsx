// The band's firmware, opened from the Band page and the update card on Today: look for a newer version on the vendor's server
// or (with the owner's key) on the owner's MOOP firmware server, and install either over Bluetooth (src/crp/ota.ts), with the
// checks and the progress on one screen. A link moop://firmware?key=… opens it and saves the key.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { isMoopFirmware, parseFirmware } from '@/src/data/firmware';
import { pickBinary } from '@/src/state/files';
import { closeUpdate, feedKey, installUpdate, lookForMoop, lookForUpdate, otherBank, pickFirmwareFile, setFeedKey, switchBank, UPDATE_BATTERY, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Kicker, Screen, TextLink } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

/** The band reports its own restart timeout separately: then it did switch, it is only slow to come back. */
const SLOW_RESTART = 'The band has not come back with the new version yet.';

export default function Firmware() {
  const { C, S } = useTheme();
  const data = useData();
  const u = useApp((s) => s.fwUpdate);
  const conn = useApp((s) => s.conn);
  const current = parseFirmware(data.band.firmware)?.version ?? data.band.firmware ?? '?';
  const next = u?.offer ? parseFirmware(u.offer.version)?.version ?? u.offer.version : null;
  const percent = u?.phase === 'sending' && u.total ? Math.floor(((u.sent ?? 0) / u.total) * 100) : null;
  const connected = conn === 'on';
  const moop = isMoopFirmware(data.band.firmware);
  // MOOP firmware tells what its other bank holds: the firmware a tap starts again
  const [other, setOther] = useState<{ valid: boolean; version: string } | null>(null);
  useEffect(() => { if (moop && connected) void otherBank().then(setOther); }, [moop, connected, data.band.firmware]);
  // the key of the owner's MOOP firmware server: from a link that opened this screen, else as saved
  const { key } = useLocalSearchParams<{ key?: string }>();
  const [hasKey, setHasKey] = useState(false);
  const [keySaved, setKeySaved] = useState(false);
  useEffect(() => {
    if (!key) { void feedKey().then((k) => setHasKey(!!k)); return; }
    void setFeedKey(key).then(() => { setHasKey(true); setKeySaved(true); router.setParams({ key: undefined }); });
  }, [key]);
  const forgetKey = () => void setFeedKey('').then(() => { setHasKey(false); setKeySaved(false); });
  const fromMoop = u?.from === 'moop';

  return (
    <Screen title={t('Band firmware')} back>
      <Card>
        <Kicker>{t('Installed')}</Kicker>
        <Text style={[S.big, { marginTop: 4 }]}>{current}</Text>
        <Text style={[S.dim, { marginTop: 6 }]}>{t(moop ? 'MOOP firmware.' : 'Source: the official firmware of the band\'s maker (MoYoung), from its own server.')}</Text>
      </Card>

      {moop && other?.valid && (!u || u.phase === 'latest') ? (
        <Card>
          <Kicker>{t('The other bank')}</Kicker>
          <Text style={[S.text, { marginTop: 4 }]}>{t('It holds {v}. Switching takes a few seconds: the band checks that firmware and restarts into it.', { v: other.version || '?' })}</Text>
          <Btn style={{ marginTop: 10 }} label={t('Start {v}', { v: other.version || '?' })} onPress={() => void switchBank(other.version)} disabled={!connected} />
        </Card>
      ) : null}

      {Platform.OS === 'web' ? (
        <Card><Text style={S.text}>{t('Updating works in the Android app.')}</Text></Card>
      ) : !u || u.phase === 'latest' || (u.phase === 'failed' && !u.offer) ? (
        <Card>
          {keySaved ? <Text style={[S.text, { marginBottom: 8 }]}>{t('The key of your MOOP firmware server is saved.')}</Text> : null}
          {u?.phase === 'latest' ? <Text style={[S.text, { marginBottom: 8 }]}>{t(fromMoop ? 'The band runs the newest MOOP firmware.' : 'Your band has the newest firmware.')}</Text> : null}
          {u?.phase === 'failed' ? <Text style={[S.text, { color: C.warn, marginBottom: 8 }]}>{t(fromMoop ? 'MOOP could not get the firmware from your server.' : 'MOOP could not reach the vendor\'s server.')} <Text style={S.dim}>{u.error}</Text></Text> : null}
          <Btn primary label={t(moop ? 'Look for the official firmware' : 'Look for an update')} onPress={() => void lookForUpdate()} disabled={!data.band.firmware} />
          <Text style={[S.dim, { marginTop: 8 }]}>{t('MOOP asks the vendor\'s server with your band\'s model and firmware version only, not its address.')}</Text>
          {hasKey ? <Btn style={{ marginTop: 12 }} label={t('Look for MOOP firmware')} onPress={() => void lookForMoop()} disabled={!data.band.firmware} /> : null}
          <TextLink style={{ alignSelf: 'flex-start', marginTop: 4 }} label={t('Install firmware from a file…')} onPress={() => void pickFirmwareFile(pickBinary)} />
          {hasKey ? <TextLink style={{ alignSelf: 'flex-start' }} label={t('Forget the key of the MOOP firmware server')} onPress={forgetKey} /> : null}
        </Card>
      ) : (
        <Card style={u.phase === 'failed' ? { borderColor: C.warn } : undefined}>
          {u.phase === 'looking' ? <Text style={S.text}>{t('Looking for an update…')}</Text> : null}
          {u.phase === 'ready' ? (
            <>
              <Kicker>{t('Version {v} is out', { v: next ?? '' })}</Kicker>
              {u.offer?.moop ? <Text style={[S.dim, { marginTop: 4 }]}>{t('MOOP firmware, from your server.')}</Text> : null}
              {/* an update goes into the bank the band does not run: from MOOP firmware that is where the official one waits */}
              {moop && other?.valid && other.version.startsWith('MOY-') ? <Text style={[S.text, { color: C.warn, marginTop: 8 }]}>{t('This replaces {v} in the other bank, and the band then has no official firmware to go back to by itself. To keep it, start {v} first and update from there.', { v: other.version })}</Text> : null}
              <Text style={[S.text, { marginTop: 6 }]}>{t('Before you start: the band charged to at least {p} %, the phone next to it, and MOOP open until the end (a few minutes). At the end the band restarts.', { p: UPDATE_BATTERY })}</Text>
              {u.error === 'battery' ? <Text style={[S.text, { color: C.warn, marginTop: 8 }]}>{t('Charge the band to at least {p} % first (now {n} %).', { p: UPDATE_BATTERY, n: data.band.battery ?? '?' })}</Text> : null}
              <Btn primary style={{ marginTop: 12 }} label={t('Update to {v}', { v: next ?? '' })} onPress={() => void installUpdate()} disabled={!connected} />
              {!connected ? <Text style={[S.dim, { marginTop: 8 }]}>{t('Connect the band first.')}</Text> : null}
            </>
          ) : null}
          {u.phase === 'downloading' ? <Text style={S.text}>{t('Downloading the firmware…')}</Text> : null}
          {u.phase === 'sending' ? (
            <>
              <Text style={S.text}>{t('Sending the firmware to the band: {p} %', { p: percent ?? 0 })}</Text>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line, marginTop: 10, overflow: 'hidden' }}>
                <View style={{ height: 8, width: `${percent ?? 0}%`, backgroundColor: C.teal }} />
              </View>
              <Text style={[S.dim, { marginTop: 8 }]}>{t('Keep MOOP open and the phone next to the band.')}</Text>
            </>
          ) : null}
          {u.phase === 'restarting' ? <Text style={S.text}>{t('The band checks the new firmware and restarts…')}</Text> : null}
          {u.phase === 'done' ? (
            <>
              <Text style={S.text}>{t('Done: the band runs {v}.', { v: next ?? '' })}</Text>
              <Btn style={{ marginTop: 12 }} label={t('Close')} onPress={closeUpdate} />
            </>
          ) : null}
          {u.phase === 'failed' ? (
            <>
              <Text style={[S.text, { color: C.warn }]}>{t(u.error === SLOW_RESTART ? 'The band has not come back with the new version yet. Leave it on the charger for a few minutes, then connect again.' : 'The update did not go through. The band keeps its previous firmware.')}</Text>
              {u.error && u.error !== SLOW_RESTART ? <Text style={[S.dim, { marginTop: 6 }]}>{u.error}</Text> : null}
              <Btn style={{ marginTop: 12 }} label={t('Try again')} onPress={() => void (fromMoop ? lookForMoop() : lookForUpdate())} />
            </>
          ) : null}
        </Card>
      )}
    </Screen>
  );
}
