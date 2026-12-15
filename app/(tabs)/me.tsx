import Constants from 'expo-constants';
import { setStringAsync } from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { healthAvailable, healthName, openHealthSettings } from '@/src/health/connect';
import { setTheme, useThemeChoice } from '@/src/state/appearance';
import { disableHealth, enableHealth, sendToHealth, useHealth } from '@/src/state/health';
import { daysCsv } from '@/src/data/csv';
import { heartRateText } from '@/src/data/efforts';
import { ALL_SHARE, dataSummary } from '@/src/ai/context';
import { dayKey } from '@/src/data/model';
import { reminderTime } from '@/src/data/digest';
import { pickFile, saveFile } from '@/src/state/files';
import { notifyAvailable, setBedtime, setMorning, setStressReminder, setWeekly, useNotify } from '@/src/state/notify';
import { widgetAvailable } from '@/src/widget';
import { deleteAllData, exportData, restoreBackup, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { supportUrl } from '@/src/ui/dayCards';
import { LOCALE, t } from '@/src/ui/i18n';
import { ago, Btn, Card, Item, num, Screen, Seg, sport, Toggle } from '@/src/ui/kit';
import { C, S, THEME_CHOICES, type ThemeChoice } from '@/src/ui/theme';

// the version this build was made with (app.json), the same on the phone and on the web
const VERSION = Constants.expoConfig?.version ?? '';

const THEMES: Record<ThemeChoice, [string, string]> = {
  system: ['System', 'Light or dark, as the phone is set'],
  light: ['Light mode', 'White cards on a cool grey'],
  dark: ['Dark mode', 'Aurora: deep dark with glass cards'],
  neon: ['Neon', 'Pure black for OLED screens, vivid colours'],
  wallpaper: ['From the wallpaper', 'Colours of your wallpaper (Material You), light or dark as the phone is set'],
};

/** Android only: sending the band's data on to Health Connect, from where the owner shares it with other apps. */
function HealthCard() {
  const data = useData();
  const demo = useApp((s) => s.demo);
  const h = useHealth();
  return (
    <Card>
      <View style={S.between}>
        <Text style={[S.h2, { flex: 1 }]}>{healthName}</Text>
        <Toggle label={t('Send to Health Connect')} value={h.on} disabled={h.busy || demo} onChange={(on) => void (on ? enableHealth(data) : disableHealth())} />
      </View>
      <Text style={S.dim}>{Platform.OS === 'ios'
        ? t('Writes steps, heart rate, blood oxygen, sleep and workouts to Apple Health on this iPhone after each read of the band. Nothing goes to the internet.')
        : t('Writes steps, heart rate, HRV, blood oxygen, skin temperature, sleep and workouts to Health Connect on this phone after each read of the band. From there you choose which apps may read them. Nothing goes to the internet.')}</Text>
      {h.on && h.lastAt ? <Text style={[S.dim, { marginTop: 8 }]}>{`${t('Last sent {when}: {n} records', { when: ago(h.lastAt), n: h.lastCount ?? 0 })}${h.lastMs ? ` (${(h.lastMs / 1000).toFixed(1)} s)` : ''}`}</Text> : null}
      {h.error ? <Text style={[S.dim, { marginTop: 8, color: C.danger }]}>{t(h.error)}</Text> : null}
      {h.refused?.length ? <Text style={[S.dim, { marginTop: 8, color: C.danger }]}>{t('Health Connect did not take: {types}', { types: h.refused.join(', ') })}</Text> : null}
      {h.on ? (
        <View style={[S.row, { marginTop: 10 }]}>
          <Btn small style={{ flex: 1 }} label={h.busy ? t('Sending…') : t('Send now')} disabled={h.busy} onPress={() => void sendToHealth(data, true)} />
          <Btn small style={{ flex: 1 }} label={t('Open Health Connect')} onPress={openHealthSettings} />
        </View>
      ) : null}
    </Card>
  );
}

/** Picks a backup file and merges it in; the outcome is shown under the buttons. */
/** The morning and weekly summaries, the bedtime reminder and the home screen widget (phone only). */
function NotifyCard() {
  const data = useData();
  const n = useNotify();
  const [refused, setRefused] = useState(false);
  const at = reminderTime(data, Date.now());
  const time = n.bedtimeAt ?? `${at.hour}:${String(at.minute).padStart(2, '0')}`;
  return (
    <Card>
      <Text style={S.h2}>{t('Notifications')}</Text>
      <View style={[S.between, { marginTop: 6 }]}>
        <View style={{ flex: 1 }}><Text style={S.text}>{t('Morning summary')}</Text><Text style={S.dim}>{t('Recovery, sleep and score after the first read of the band in the morning.')}</Text></View>
        <Toggle label={t('Morning summary')} value={n.morning} onChange={(on) => void setMorning(on).then((ok) => setRefused(!ok))} />
      </View>
      <View style={[S.between, { marginTop: 12 }]}>
        <View style={{ flex: 1 }}><Text style={S.text}>{t('Weekly summary')}</Text><Text style={S.dim}>{t('On Sunday evening: sleep, steps and resting heart rate of the week against the week before.')}</Text></View>
        <Toggle label={t('Weekly summary')} value={!!n.weekly} onChange={(on) => void setWeekly(on).then((ok) => setRefused(!ok))} />
      </View>
      <View style={[S.between, { marginTop: 12 }]}>
        <View style={{ flex: 1 }}><Text style={S.text}>{t('Calm-down reminder')}</Text><Text style={S.dim}>{t('When the band measures high stress by day, a reminder offers two minutes of slow breathing (at most every 3 hours).')}</Text></View>
        <Toggle label={t('Calm-down reminder')} value={(n.stress ?? 0) > 0} onChange={(on) => void setStressReminder(on ? 70 : 0).then((ok) => setRefused(!ok))} />
      </View>
      {(n.stress ?? 0) > 0 ? (
        <View style={{ marginTop: 6 }}>
          <Text style={[S.dim, { marginBottom: 4 }]}>{t('From stress level')}</Text>
          <Seg label={t('From stress level')} value={n.stress ?? 70} options={[60, 70, 80].map((v) => ({ value: v, label: String(v) }))} onChange={(v) => void setStressReminder(v)} />
        </View>
      ) : null}
      <View style={[S.between, { marginTop: 12 }]}>
        <View style={{ flex: 1 }}><Text style={S.text}>{t('Bedtime reminder')}</Text><Text style={S.dim}>{t('Every day at {time}, 30 minutes before your usual bedtime from the last nights.', { time })}</Text></View>
        <Toggle label={t('Bedtime reminder')} value={n.bedtime} onChange={(on) => void setBedtime(on, data).then((ok) => setRefused(!ok))} />
      </View>
      {refused ? <Text style={[S.dim, { marginTop: 8, color: C.danger }]}>{t('Android did not allow notifications for MOOP. Allow them in the system settings.')}</Text> : null}
      <Text style={[S.dim, { marginTop: 8 }]}>{t('Made on this phone; nothing is sent.')}</Text>
      {widgetAvailable ? <Text style={[S.dim, { marginTop: 8 }]}>{t('Widget: hold your finger on the home screen → Widgets → MOOP.')}</Text> : null}
    </Card>
  );
}

/** A new GitHub issue with what helps to find a problem: versions of the app, the system and the band's firmware. No address of
 * the band, no data, no log (the communication log can be added by hand). */
function issueUrl(band: { name?: string; firmware?: string }) {
  const body = [
    '**What happened?**', '', '', '**What did you expect?**', '', '',
    '---',
    `MOOP ${VERSION} · ${Platform.OS} ${String(Platform.Version)}`,
    `Band: ${band.name ?? '?'} · firmware ${band.firmware ?? '?'}`,
    'Tip: Band → Communication log → Share, and paste the log here if it helps.',
  ].join('\n');
  return `https://github.com/TomKalina/moop/issues/new?body=${encodeURIComponent(body)}`;
}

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
    ? t('The browser saved {file} to your downloads. Keep it in Drive or e-mail it to yourself; on the new phone open Me → Restore from a backup.', { file })
    : t('The backup file {file} is ready. Keep it in Drive or e-mail it to yourself; on the new phone open Me → Restore from a backup.', { file });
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

export default function Me() {
  const data = useData();
  const demo = useApp((s) => s.demo);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState('');
  const theme = useThemeChoice();
  const p = data.profile;
  return (
    <Screen tabs title={t('Me')}>
      <View style={S.list}>
        <Item first title={t('Profile')} sub={`${p.male ? t('Man') : t('Woman')}, ${new Date().getFullYear() - p.birthYear} ${t('years')}, ${p.heightCm} cm, ${p.weightKg} kg${data.managed ? '' : ` · ${t('default values so far')}`}`} onPress={() => router.push('/profile')} />
        <Item title={t('Daily goals')} sub={`${num(data.goals.steps)} ${t('steps')}, ${data.goals.kcal} kcal, ${data.goals.minutes} min`} onPress={() => router.push('/goals')} />
        <Item title={t('Sports')} sub={data.sports?.length ? data.sports.map(sport).join(', ') : t('Favourites, your own sports, "Was it a workout?"')} onPress={() => router.push('/sports')} />
        <Item title={t('Calm down')} sub={t('Guided breathing with the band')} onPress={() => router.push('/relax')} />
        <Item title={t('About MOOP')} sub={t('What it does, privacy, supported bands')} onPress={() => router.push('/about')} />
        {/* to the web page, not to a payment: Google Play allows no other way of paying inside the app */}
        <Item title={t('Report a problem')} sub={t('Opens a new issue on GitHub with the app and band version filled in')} onPress={() => void Linking.openURL(issueUrl(data.band))} />
        <Item title={t('Support MOOP')} sub={t('Help it come to iPhone: a small gift on GitHub Sponsors')} onPress={() => void Linking.openURL(supportUrl())} />
      </View>
      <Text style={[S.kicker, { marginTop: 12, marginLeft: 4 }]}>{t('Appearance')}</Text>
      <View style={S.list} accessibilityRole="radiogroup">
        {THEME_CHOICES.map((c, i) => (
          <Item key={c} first={i === 0} title={t(THEMES[c][0])} sub={t(THEMES[c][1])} onPress={() => setTheme(c, '/me')}
            right={<Text style={{ color: C.text, fontSize: 18, minWidth: 18 }} accessibilityLabel={theme === c ? t('Selected') : undefined}>{theme === c ? '✓' : ''}</Text>} />
        ))}
      </View>
      {healthAvailable ? <HealthCard /> : null}
      {notifyAvailable ? <NotifyCard /> : null}
      <Card>
        <Text style={S.h2}>{t('My data')}</Text>
        <Text style={[S.dim, { marginBottom: 10 }]}>{t('On this device: {d} days, {s} sleep records and {w} workouts. Nothing is sent to any server unless you use the AI assistant.', { d: Object.keys(data.days).length, s: data.sleep.length, w: data.workouts.length })}</Text>
        <Btn label={t('Export for Excel (CSV)')} onPress={() => void exportCsv(data)} />
        <Btn style={{ marginTop: 10 }} label={t('Save a backup')} onPress={() => void backup(demo, setNote)} />
        <Btn style={{ marginTop: 10 }} label={t('Restore from a backup')} onPress={() => void restore(setNote)} />
        <Btn style={{ marginTop: 10 }} label={t('Copy heart rate of 7 days')} onPress={() => void setStringAsync(heartRateText(data, dayKey(Date.now()), Date.now(), { version: VERSION, sport }))
          .then(() => setNote(t('Copied: heart rate every 5 minutes, steps, sleep and workouts of the last 7 days, as text to paste where you want. No name and no band address.')))
          .catch(() => setNote(t('Copying failed.')))} />
        <Btn style={{ marginTop: 10 }} label={t('Copy all data')} onPress={() => { const text = dataSummary(data, dayKey(Date.now()), Date.now(), ALL_SHARE); void setStringAsync(text)
          .then(() => setNote(t('Copied: everything MOOP keeps ({n} characters): profile, goals, every day, MOOP\'s estimates, workouts and the band\'s readings, as text to paste where you want. No name and no band address.', { n: num(text.length) })))
          .catch(() => setNote(t('Copying failed.'))); }} />
        {note ? <Text style={[S.dim, { marginTop: 8 }]}>{note}</Text> : null}
        <View style={{ height: 1, backgroundColor: C.line, marginTop: 18, marginBottom: 8 }} />
        {sure ? <View style={[S.row, { marginTop: 10 }]}><Btn danger style={{ flex: 1 }} label={t('Yes, delete everything')} onPress={() => { void deleteAllData(); setSure(false); }} /><Btn style={{ flex: 1 }} label={t('No')} onPress={() => setSure(false)} /></View>
          : <Btn danger style={{ marginTop: 10 }} label={t('Delete the data on this device')} onPress={() => setSure(true)} />}
      </Card>
      {VERSION ? <Text style={[S.dim, { textAlign: 'center', marginTop: 12 }]}>{t('MOOP version {v}', { v: VERSION })}</Text> : null}
    </Screen>
  );
}
