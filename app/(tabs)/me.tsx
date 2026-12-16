import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';

import { healthAvailable, healthName, openHealthSettings } from '@/src/health/connect';
import { setTheme, useThemeChoice } from '@/src/state/appearance';
import { disableHealth, enableHealth, sendToHealth, useHealth } from '@/src/state/health';
import { reminderTime } from '@/src/data/digest';
import { notifyAvailable, setBedtime, setMorning, setStressReminder, setWeekly, useNotify } from '@/src/state/notify';
import { widgetAvailable } from '@/src/widget';
import { useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { supportUrl } from '@/src/ui/dayCards';
import { t } from '@/src/ui/i18n';
import { Icon } from '@/src/ui/icons';
import { ago, Btn, Card, Item, num, Screen, Section, Seg, sport, Toggle } from '@/src/ui/kit';
import { C, S, THEME_CHOICES, type ThemeChoice, themeSwatch } from '@/src/ui/theme';

// the version this build was made with (app.json), the same on the phone and on the web
const VERSION = Constants.expoConfig?.version ?? '';

// a short name under each picture, the longer description read out
const THEMES: Record<ThemeChoice, [string, string]> = {
  system: ['System', 'Light or dark, as the phone is set'],
  light: ['Light look', 'White cards on a cool grey'],
  dark: ['Dark look', 'Aurora: deep dark with glass cards'],
  neon: ['Neon', 'Pure black for OLED screens, vivid colours'],
  wallpaper: ['Wallpaper', 'Colours of your wallpaper (Material You), light or dark as the phone is set'],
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

/** The theme choices as small pictures of the page, a card and the accent. */
function ThemePicker() {
  const theme = useThemeChoice();
  return (
    <View style={[S.card, { flexDirection: 'row', gap: 10, padding: 12 }]} accessibilityRole="radiogroup">
      {THEME_CHOICES.map((c) => {
        const sw = themeSwatch(c);
        const on = theme === c;
        return (
          <Pressable key={c} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${t(THEMES[c][0])}: ${t(THEMES[c][1])}`} onPress={() => setTheme(c, '/me')} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <View style={{ alignSelf: 'stretch', height: 60, borderRadius: 14, overflow: 'hidden', borderWidth: on ? 2 : 1, borderColor: on ? C.violet : C.line, backgroundColor: sw.bg, justifyContent: 'flex-end', padding: 7 }}>
              {sw.split ? <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '50%', backgroundColor: sw.split }} /> : null}
              <View style={{ height: 18, borderRadius: 6, backgroundColor: sw.card, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: sw.accent }} />
              </View>
            </View>
            <Text style={[S.dim, { fontSize: 12 }, on && { color: C.pillText, fontWeight: '700' }]} numberOfLines={1}>{t(THEMES[c][0])}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function Me() {
  const data = useData();
  const p = data.profile;
  const goals: [string, string][] = [[num(data.goals.steps), t('steps')], [String(data.goals.kcal), 'kcal'], [`${data.goals.minutes} min`, t('of movement')]];
  return (
    <Screen tabs title={t('Me')}>
      <Card onPress={() => router.push('/profile')} label={t('Profile')}>
        <View style={S.row}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.pill, alignItems: 'center', justifyContent: 'center' }}><Icon name="me" size={24} color={C.pillText} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[S.text, { fontWeight: '600' }]}>{t('Profile')}</Text>
            <Text style={S.dim}>{`${p.male ? t('Man') : t('Woman')}, ${new Date().getFullYear() - p.birthYear} ${t('years')}, ${p.heightCm} cm, ${p.weightKg} kg${data.managed ? '' : ` · ${t('default values so far')}`}`}</Text>
          </View>
          <Icon name="next" size={18} color={C.faint} />
        </View>
      </Card>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Daily goals')} onPress={() => router.push('/goals')} style={({ pressed }) => [{ flexDirection: 'row', gap: 8, marginVertical: 4 }, pressed && { opacity: 0.7 }]}>
        {goals.map(([v, unit]) => (
          <View key={unit} style={[S.stat, { minWidth: 0 }]}>
            <Text style={S.statValue} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
            <Text style={[S.dim, { fontSize: 12 }]} numberOfLines={1}>{t('daily goal')} · {unit}</Text>
          </View>
        ))}
      </Pressable>

      <Section>{t('Body and training')}</Section>
      <View style={S.list}>
        <Item first title={t('Sports')} sub={data.sports?.length ? data.sports.map(sport).join(', ') : t('Favourites, your own sports, "Was it a workout?"')} onPress={() => router.push('/sports')} />
        <Item title={t('Calm down')} sub={t('Guided breathing with the band')} onPress={() => router.push('/relax')} />
      </View>

      <Section>{t('My data')}</Section>
      <View style={S.list}>
        <Item first icon="lock" title={t('Backup, export and copying')} sub={t('{d} days · {s} nights · {w} workouts · only on this device', { d: Object.keys(data.days).length, s: data.sleep.length, w: data.workouts.length })} onPress={() => router.push('/data')} />
      </View>
      {healthAvailable ? <HealthCard /> : null}
      {notifyAvailable ? <NotifyCard /> : null}

      <Section>{t('Appearance')}</Section>
      <ThemePicker />

      <Section>{t('About the app')}</Section>
      <View style={S.list}>
        <Item first title={t('About MOOP')} sub={t('What it does, privacy, supported bands')} onPress={() => router.push('/about')} />
        {/* to the web page, not to a payment: Google Play allows no other way of paying inside the app */}
        <Item title={t('Report a problem')} sub={t('Opens a new issue on GitHub with the app and band version filled in')} onPress={() => void Linking.openURL(issueUrl(data.band))} />
        <Item title={t('Support MOOP')} sub={t('Help it come to iPhone: a small gift on GitHub Sponsors')} onPress={() => void Linking.openURL(supportUrl())} />
      </View>
      {VERSION ? <Text style={[S.dim, { textAlign: 'center', marginTop: 12 }]}>{t('MOOP version {v}', { v: VERSION })}</Text> : null}
    </Screen>
  );
}
