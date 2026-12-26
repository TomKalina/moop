// The band's firmware, opened from the Band page and the update card on Today: the official firmware from the vendor's server,
// MOOP's own (experimental, from its server, installed only after the owner accepts a disclaimer) or a zip from a file, installed
// over Bluetooth (src/crp/ota.ts) into the bank the band does not run, with the checks and the progress on one screen. On MOOP
// firmware the screen also shows the other bank and starts it on a tap, and the owner can let newer MOOP firmware install by
// itself (off until the same disclaimer is accepted; rules in src/data/autoUpdate.ts).
import { type ReactNode, useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { turned } from '@/src/data/autoUpdate';
import { isMoopFirmware, parseFirmware } from '@/src/data/firmware';
import { changeAuto, useAutoUpdate } from '@/src/state/autoUpdate';
import { backgroundAvailable, backgroundWanted } from '@/src/state/background';
import { pickBinary } from '@/src/state/files';
import { closeUpdate, installUpdate, lookForMoop, lookForUpdate, otherBank, pickFirmwareFile, switchBank, UPDATE_BATTERY, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { LANG, t } from '@/src/ui/i18n';
import { Btn, Card, dateTime, Kicker, Screen, Toggle } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

/** The band reports its own restart timeout separately: then it did switch, it is only slow to come back. */
const SLOW_RESTART = 'The band has not come back with the new version yet.';

/** What the owner accepts before MOOP firmware goes into the band; `children`: how. */
function Risk({ children }: { children: ReactNode }) {
  const { C, S } = useTheme();
  return (
    <View style={{ marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.warn }}>
      <Text style={[S.text, { fontWeight: '600' }]}>{t('Alternative firmware MOOP (experimental)')}</Text>
      <Text style={[S.text, { marginTop: 6 }]}>{t('This firmware is not from the band\'s maker. It may damage the band or stop it working, erase the data in the band and void its warranty. You install it at your own risk. The author of MOOP gives no warranty and accepts no liability for any damage.')}</Text>
      {children}
    </View>
  );
}

/** Lets newer MOOP firmware install by itself, and says what waits and what was installed. */
function ByItself({ firmware }: { firmware: string | undefined }) {
  const { C, S } = useTheme();
  const auto = useAutoUpdate();
  const [asking, setAsking] = useState(false);
  const [reads, setReads] = useState(true);
  useEffect(() => { void backgroundWanted().then(setReads).catch(() => {}); }, []);
  const turn = (on: boolean) => { setAsking(false); void changeAuto((a) => turned(a, on, firmware)); };
  return (
    <Card>
      <View style={S.between}>
        <Text style={[S.h2, { flex: 1 }]}>{t('Update by itself')}</Text>
        <Toggle label={t('Update by itself')} value={auto.on || asking} onChange={(on) => (on ? setAsking(true) : turn(false))} />
      </View>
      <Text style={S.dim}>{t('After a read in the background MOOP asks its firmware server and installs a newer MOOP firmware: by day, with the band charged to at least {p} % and no effort going on. It takes a few minutes; the band restarts and does not measure meanwhile.', { p: UPDATE_BATTERY })}</Text>
      {asking && !auto.on ? (
        <Risk>
          <Btn primary style={{ marginTop: 10 }} label={t('I understand and install at my own risk')} onPress={() => turn(true)} />
          <Btn style={{ marginTop: 8 }} label={t('No')} onPress={() => setAsking(false)} />
        </Risk>
      ) : null}
      {auto.on && !reads ? <Text style={[S.text, { color: C.warn, marginTop: 8 }]}>{t('Reading in the background is off, so nothing is installed by itself. Turn it on on the Band page.')}</Text> : null}
      {auto.on && auto.waits ? <Text style={[S.text, { marginTop: 8 }]}>{t('{v} waits until the band is charged to at least {p} %.', { v: auto.waits, p: UPDATE_BATTERY })}</Text> : null}
      {auto.last ? <Text style={[S.dim, { marginTop: 8 }]}>{t('Last installed by itself: {v}, {when}', { v: auto.last.version, when: dateTime(auto.last.at) })}</Text> : null}
    </Card>
  );
}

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
  const demo = useApp((s) => s.demo);
  const allowed = useAutoUpdate().on;
  // MOOP firmware tells what its other bank holds: the firmware a tap starts again
  const [other, setOther] = useState<{ valid: boolean; version: string } | null>(null);
  useEffect(() => { if (moop && connected) void otherBank().then(setOther); }, [moop, connected, data.band.firmware]);
  const fromMoop = u?.from === 'moop' || !!u?.offer?.moop;
  // MOOP firmware (from its server or a file) installs only after the owner accepts the disclaimer, for each offer anew
  const offerIsMoop = !!u?.offer && (!!u.offer.moop || isMoopFirmware(u.offer.version));
  // an offer left from an earlier visit may be out of date: the screen opens with the choice again
  useEffect(() => { if (u?.phase === 'ready' || u?.phase === 'latest') closeUpdate(); }, []);
  const [accepted, setAccepted] = useState(false);
  useEffect(() => setAccepted(false), [u?.offer?.version, u?.offer?.fromFile]);
  const notes = u?.offer?.notes ? u.offer.notes[LANG] ?? u.offer.notes.en : undefined;

  return (
    <Screen title={t('Band firmware')} back>
      <Card>
        <Kicker>{t('Installed')}</Kicker>
        <Text style={[S.big, { marginTop: 4 }]}>{current}</Text>
        <Text style={[S.dim, { marginTop: 6 }]}>{t(moop ? 'MOOP firmware.' : 'Source: the official firmware of the band\'s maker (MoYoung), from its own server.')}</Text>
      </Card>

      {backgroundAvailable && !demo && (moop || allowed) ? <ByItself firmware={data.band.firmware} /> : null}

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
          {u?.phase === 'latest' ? <Text style={[S.text, { marginBottom: 8 }]}>{t(fromMoop ? 'The band runs the newest MOOP firmware.' : 'Your band has the newest firmware.')}</Text> : null}
          {u?.phase === 'failed' ? <Text style={[S.text, { color: C.warn, marginBottom: 8 }]}>{t(fromMoop ? 'MOOP could not reach its firmware server.' : 'MOOP could not reach the vendor\'s server.')} <Text style={S.dim}>{u.error}</Text></Text> : null}
          <Kicker>{t('Choose a firmware')}</Kicker>
          <Text style={[S.text, { marginTop: 8 }]}>{t('Official (MoYoung)')}</Text>
          <Text style={[S.dim, { marginTop: 2 }]}>{t('MOOP asks the vendor\'s server with your band\'s model and firmware version only, not its address.')}</Text>
          <Btn primary style={{ marginTop: 8 }} label={t(moop ? 'Look for the official firmware' : 'Look for an update')} onPress={() => void lookForUpdate()} disabled={!data.band.firmware} />
          <Text style={[S.text, { marginTop: 16 }]}>{t('MOOP (experimental)')}</Text>
          <Text style={[S.dim, { marginTop: 2 }]}>{t('MOOP\'s own firmware: real HRV, sleep without the maker\'s licence, more measurements. It is not from the band\'s maker and is still being tried.')}</Text>
          <Btn style={{ marginTop: 8 }} label={t('Look for MOOP firmware')} onPress={() => void lookForMoop()} disabled={!data.band.firmware} />
          <Btn style={{ marginTop: 16 }} label={t('Install firmware from a file…')} onPress={() => void pickFirmwareFile(pickBinary)} />
        </Card>
      ) : (
        <Card style={u.phase === 'failed' ? { borderColor: C.warn } : undefined}>
          {u.phase === 'looking' ? <Text style={S.text}>{t('Looking for an update…')}</Text> : null}
          {u.phase === 'ready' ? (
            <>
              <Kicker>{t('Version {v} is out', { v: next ?? '' })}</Kicker>
              {notes ? <Text style={[S.dim, { marginTop: 4 }]}>{notes}</Text> : null}
              {/* MOOP over MOOP goes by way of the official firmware, which stays on the band (store installUpdate) */}
              {moop && offerIsMoop && other?.valid && other.version.startsWith('MOY-') ? <Text style={[S.text, { marginTop: 8 }]}>{t('MOOP first starts {v} for a moment and installs from there: the official firmware stays on the band, the way back always there.', { v: other.version })}</Text> : null}
              <Text style={[S.text, { marginTop: 6 }]}>{t('Before you start: the band charged to at least {p} %, the phone next to it, and MOOP open until the end (a few minutes). At the end the band restarts.', { p: UPDATE_BATTERY })}</Text>
              {u.error === 'battery' ? <Text style={[S.text, { color: C.warn, marginTop: 8 }]}>{t('Charge the band to at least {p} % first (now {n} %).', { p: UPDATE_BATTERY, n: data.band.battery ?? '?' })}</Text> : null}
              {offerIsMoop ? (
                <Risk>
                  <View style={[S.between, { marginTop: 10, gap: 12 }]}>
                    <Text style={[S.text, { flex: 1 }]}>{t('I understand and install at my own risk')}</Text>
                    <Toggle label={t('I understand and install at my own risk')} value={accepted} onChange={setAccepted} />
                  </View>
                </Risk>
              ) : null}
              <Btn primary style={{ marginTop: 12 }} label={t('Update to {v}', { v: next ?? '' })} onPress={() => void installUpdate()} disabled={!connected || (offerIsMoop && !accepted)} />
              {!connected ? <Text style={[S.dim, { marginTop: 8 }]}>{t('Connect the band first.')}</Text> : null}
              <Btn style={{ marginTop: 12 }} label={t('Choose another firmware')} onPress={closeUpdate} />
            </>
          ) : null}
          {u.phase === 'reading' ? <Text style={S.text}>{t('MOOP first reads the data from the band; the update may erase them there…')}</Text> : null}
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
          {u.phase === 'switching' ? <Text style={S.text}>{t('The band goes back to the official firmware for a moment, so that it stays on the band; the update follows…')}</Text> : null}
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
              <Btn style={{ marginTop: 12 }} label={t('Try again')} onPress={() => (u.offer?.fromFile ? closeUpdate() : void (fromMoop ? lookForMoop() : lookForUpdate()))} />
            </>
          ) : null}
        </Card>
      )}
    </Screen>
  );
}
