// My data, opened from Me: export, backup and restore, copying as text, sending to a server of the owner's own, and deleting
// everything on this device.
import Constants from 'expo-constants';
import { setStringAsync } from 'expo-clipboard';
import { useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';

import { ALL_SHARE, dataSummary } from '@/src/ai/context';
import { daysCsv } from '@/src/data/csv';
import { heartRateText } from '@/src/data/efforts';
import { isMoopFirmware } from '@/src/data/firmware';
import { dayKey } from '@/src/data/model';
import { shareHost } from '@/src/data/share';
import { pickFile, saveFile, shareText } from '@/src/state/files';
import { forgetShare, useShare } from '@/src/state/share';
import { deleteAllData, exportData, restoreBackup, shareNow, shareTo, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { LOCALE, t } from '@/src/ui/i18n';
import { ago, Btn, Card, dateTime, Item, num, Screen, Section, sport } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const VERSION = Constants.expoConfig?.version ?? '';

/** CSV for Excel: where the decimal mark is a comma, Excel wants ';' between the fields. */
function exportCsv(data: Parameters<typeof daysCsv>[0]) {
  const decimalComma = (1.5).toLocaleString(LOCALE).includes(',');
  return saveFile(`moop-days-${new Date().toISOString().slice(0, 10)}.csv`, daysCsv(data, { sep: decimalComma ? ';' : ',', decimalComma }), 'text/csv');
}

/** Saves the backup file and says where it went and how to use it, since saving alone shows nothing. */
async function backup(demo: boolean, show: (text: string) => void) {
  const file = `moop-backup-${new Date().toISOString().slice(0, 10)}.json`;
  await saveFile(file, exportData());
  const where = Platform.OS === 'web'
    ? t('The browser saved {file} to your downloads. Keep it in Drive or e-mail it to yourself; on the new phone open Me → My data → Restore from a backup.', { file })
    : t('The backup file {file} is ready. Keep it in Drive or e-mail it to yourself; on the new phone open Me → My data → Restore from a backup.', { file });
  show(`${demo ? `${t('Demo: the file holds made-up data.')} ` : ''}${where}`);
}

async function restore(show: (text: string) => void) {
  try {
    const text = await pickFile();
    if (text === null) return;
    show(t('Backup restored. The app now holds {n} days.', { n: restoreBackup(text) }));
  } catch (e) {
    show(t(e instanceof Error ? e.message : String(e)));
  }
}

/** The week to a server of the owner's own after a read (state/share.ts); off until the address is pasted. */
function SendByItself() {
  const { C, S } = useTheme();
  const s = useShare();
  const [address, setAddress] = useState('');
  return (
    <>
      <Section>{t('Send by itself')}</Section>
      <Card>
        <Text style={S.text}>{t('For the author of the band\'s firmware or your own server: after a read, at most every three hours, MOOP sends the last 7 days there by itself, so that faults can be found.')}</Text>
        <Text style={[S.dim, { marginTop: 6 }]}>{t('It sends heart rate and the band\'s other readings, steps, sleep, workouts, battery, your age and the communication log with the band. No name and no band address.')}</Text>
        {s.on && s.url ? (
          <>
            <Text style={[S.text, { marginTop: 10 }]}>{t('Sending to {host}. Last sent: {when}.', { host: shareHost(s.url), when: ago(s.lastAt) })}</Text>
            {s.note ? (
              <View style={{ marginTop: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line }}>
                <Text style={S.dim}>{t('Message from the server, {when}', { when: dateTime(s.note.at) })}</Text>
                <Text selectable style={[S.text, { marginTop: 4 }]}>{s.note.text}</Text>
              </View>
            ) : null}
            <View style={[S.row, { marginTop: 12 }]}>
              <Btn style={{ flex: 1 }} label={t(s.busy ? 'Sending…' : 'Send now')} disabled={s.busy} onPress={() => void shareNow()} />
              <Btn style={{ flex: 1 }} label={t('Stop sending')} disabled={s.busy} onPress={() => void forgetShare()} />
            </View>
          </>
        ) : (
          <>
            <TextInput accessibilityLabel={t('Address with the key')} style={[S.input, { marginTop: 10 }]} value={address} onChangeText={setAddress} placeholder="https://…/#…" placeholderTextColor={C.faint}
              autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Btn primary style={{ marginTop: 10 }} label={t(s.busy ? 'Sending…' : 'Turn on and send')} disabled={s.busy || !address.trim()} onPress={() => void shareTo(address)} />
          </>
        )}
        {s.error ? <Text style={[S.text, { color: C.warn, marginTop: 8 }]}>{t(s.error)}</Text> : null}
      </Card>
    </>
  );
}

export default function MyData() {
  const { C, S } = useTheme();
  const data = useData();
  const demo = useApp((s) => s.demo);
  const sharing = useShare().on;
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState('');
  const copy = (text: string, done: string) => void setStringAsync(text).then(() => setNote(done)).catch(() => setNote(t('Copying failed.')));
  const week = () => heartRateText(data, dayKey(Date.now()), Date.now(), { version: VERSION, sport, band: true });
  const all = () => dataSummary(data, dayKey(Date.now()), Date.now(), ALL_SHARE);
  const share = (name: string, text: string) => void shareText(name, text)
    .then((r) => setNote(r === 'copied' ? t('This browser cannot share, so the text is copied: paste it into ChatGPT, Claude or where you want.') : ''))
    .catch(() => setNote(t('Sharing failed.')));
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <Screen title={t('My data')} back>
      <Text style={[S.dim, { marginBottom: 4 }]}>{t('On this device: {d} days, {s} sleep records and {w} workouts. Nothing is sent to any server unless you use the AI assistant or turn on sending to your own server.', { d: Object.keys(data.days).length, s: data.sleep.length, w: data.workouts.length })}</Text>
      {note ? <View style={[S.banner, { borderColor: C.ok, backgroundColor: C.okBg }]}><Text style={S.text}>{note}</Text></View> : null}

      <Section>{t('Backup')}</Section>
      <View style={S.list}>
        <Item first title={t('Save a backup')} sub={t('One file with everything, to keep in Drive or move to a new phone')} onPress={() => void backup(demo, setNote)} />
        <Item title={t('Restore from a backup')} sub={t('Merges a backup file into what is here')} onPress={() => void restore(setNote)} />
      </View>

      <Section>{t('Send to an AI app')}</Section>
      <View style={S.list}>
        <Item first icon="share" title={t('Share 7 days')} sub={t('Heart rate, steps, sleep and workouts to ChatGPT, Claude or another app; no name and no band address')} onPress={() => share(`moop-7-days-${stamp}.txt`, week())} />
        <Item icon="share" title={t('Share all data')} sub={t('Everything MOOP keeps; a long text goes as a file')} onPress={() => share(`moop-all-data-${stamp}.txt`, all())} />
      </View>

      <Section>{t('Export and copying')}</Section>
      <View style={S.list}>
        <Item first title={t('Export for Excel (CSV)')} sub={t('One row a day')} onPress={() => void exportCsv(data)} />
        <Item title={t('Copy heart rate of 7 days')} sub={t('Heart rate every 5 minutes, steps, sleep and workouts')} onPress={() => copy(week(),
          t('Copied: heart rate every 5 minutes, steps, sleep and workouts of the last 7 days, as text to paste where you want. No name and no band address.'))} />
        <Item title={t('Copy all data')} sub={t('Everything MOOP keeps, as text')} onPress={() => { const text = all();
          copy(text, t('Copied: everything MOOP keeps ({n} characters): profile, goals, every day, MOOP\'s estimates, workouts and the band\'s readings, as text to paste where you want. No name and no band address.', { n: num(text.length) })); }} />
      </View>

      {Platform.OS !== 'web' && !demo && (sharing || isMoopFirmware(data.band.firmware)) ? <SendByItself /> : null}

      <Card style={{ marginTop: 18 }}>
        <Text style={S.h2}>{t('Delete the data on this device')}</Text>
        <Text style={[S.dim, { marginBottom: 6 }]}>{t('Save a backup first if you may want the data back.')}</Text>
        {sure ? <View style={[S.row, { marginTop: 6 }]}><Btn danger style={{ flex: 1 }} label={t('Yes, delete everything')} onPress={() => { void deleteAllData(); setSure(false); }} /><Btn style={{ flex: 1 }} label={t('No')} onPress={() => setSure(false)} /></View>
          : <Btn danger style={{ marginTop: 6 }} label={t('Delete the data on this device')} onPress={() => setSure(true)} />}
      </Card>
    </Screen>
  );
}
