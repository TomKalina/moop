// My data, opened from Me: export, backup and restore, copying as text, and deleting everything on this device.
import Constants from 'expo-constants';
import { setStringAsync } from 'expo-clipboard';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { ALL_SHARE, dataSummary } from '@/src/ai/context';
import { daysCsv } from '@/src/data/csv';
import { heartRateText } from '@/src/data/efforts';
import { dayKey } from '@/src/data/model';
import { pickFile, saveFile, shareText } from '@/src/state/files';
import { deleteAllData, exportData, restoreBackup, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { LOCALE, t } from '@/src/ui/i18n';
import { Btn, Card, Item, num, Screen, Section, sport } from '@/src/ui/kit';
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

export default function MyData() {
  const { C, S } = useTheme();
  const data = useData();
  const demo = useApp((s) => s.demo);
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
      <Text style={[S.dim, { marginBottom: 4 }]}>{t('On this device: {d} days, {s} sleep records and {w} workouts. Nothing is sent to any server unless you use the AI assistant.', { d: Object.keys(data.days).length, s: data.sleep.length, w: data.workouts.length })}</Text>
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

      <Card style={{ marginTop: 18 }}>
        <Text style={S.h2}>{t('Delete the data on this device')}</Text>
        <Text style={[S.dim, { marginBottom: 6 }]}>{t('Save a backup first if you may want the data back.')}</Text>
        {sure ? <View style={[S.row, { marginTop: 6 }]}><Btn danger style={{ flex: 1 }} label={t('Yes, delete everything')} onPress={() => { void deleteAllData(); setSure(false); }} /><Btn style={{ flex: 1 }} label={t('No')} onPress={() => setSure(false)} /></View>
          : <Btn danger style={{ marginTop: 6 }} label={t('Delete the data on this device')} onPress={() => setSure(true)} />}
      </Card>
    </Screen>
  );
}
