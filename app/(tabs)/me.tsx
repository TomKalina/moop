import { getStringAsync } from 'expo-clipboard';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { healthAvailable, healthName, openHealthSettings } from '@/src/health/connect';
import { setAppearance, useAppearance } from '@/src/state/appearance';
import { disableHealth, enableHealth, sendToHealth, useHealth } from '@/src/state/health';
import { connectIntervals, disconnectIntervals, intervalsOn, sendToIntervals, useIntervals } from '@/src/state/intervals';
import { reminderTime } from '@/src/data/digest';
import { notifyAvailable, setBedtime, setMorning, setStressReminder, setWeekly, useNotify } from '@/src/state/notify';
import { widgetAvailable } from '@/src/widget';
import { useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { supportUrl } from '@/src/ui/dayCards';
import { DESIGNS, MODES, type ColorMode, type DesignStyle } from '@/src/ui/design';
import { tick } from '@/src/ui/haptics';
import { t } from '@/src/ui/i18n';
import { ago, Btn, Card, Item, num, Screen, Section, Seg, sport, Toggle } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';
import { ThemePreview } from '@/src/ui/ThemePreview';

// the version this build was made with (app.json), the same on the phone and on the web
const VERSION = Constants.expoConfig?.version ?? '';

// a short name under each picture, the longer description read out
const THEMES: Record<DesignStyle, [string, string]> = {
  minimal: ['Minimal', 'Three rings and a simple list'],
  performance: ['Performance', 'Large numbers and a training gauge'],
  wellness: ['Wellness', 'Soft colours and rounded cards'],
};
const MODE_LABELS: Record<ColorMode, string> = { system: 'System', light: 'Light look', dark: 'Dark look' };

/** Android only: sending the band's data on to Health Connect, from where the owner shares it with other apps. */
function HealthCard() {
  const { C, S } = useTheme();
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
        : t('Writes steps, heart rate, blood oxygen, skin temperature, sleep and workouts to Health Connect on this phone after each read of the band. From there you choose which apps may read them. Nothing goes to the internet.')}</Text>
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

/** The owner's own Intervals.icu account: their key, a test when it is entered, and the days sent after each read of the band. */
function IntervalsCard() {
  const { C, S } = useTheme();
  const data = useData();
  const demo = useApp((s) => s.demo);
  const s = useIntervals();
  const [key, setKey] = useState('');
  const connect = () => void connectIntervals(key, data).then(() => { if (intervalsOn()) setKey(''); });
  return (
    <Card>
      <Text style={S.h2}>Intervals.icu</Text>
      <Text style={S.dim}>{t('Sends sleep, sleep score, resting heart rate, heart rate and blood oxygen in sleep and steps of the last 7 days to your own Intervals.icu account over the internet, after each read of the band. Values you entered there yourself stay.')}</Text>
      {s.on && s.lastAt ? <Text style={[S.dim, { marginTop: 8 }]}>{t('Last sent {when}: {n} days changed', { when: ago(s.lastAt), n: s.lastDays ?? 0 })}</Text> : null}
      {s.error ? <Text style={[S.dim, { marginTop: 8, color: C.danger }]}>{t(s.error)}</Text> : null}
      {s.on ? (
        <View style={[S.row, { marginTop: 10 }]}>
          <Btn small style={{ flex: 1 }} label={s.busy ? t('Sending…') : t('Send now')} disabled={s.busy || demo} onPress={() => void sendToIntervals(data)} />
          <Btn small style={{ flex: 1 }} label={t('Disconnect and forget the key')} disabled={s.busy} onPress={() => void disconnectIntervals()} />
        </View>
      ) : (
        <>
          <Text style={[S.dim, { marginTop: 8 }]}>{t('Your API key is in Intervals.icu under Settings → Developer Settings. It stays in this device\'s keystore.')}</Text>
          <TextInput accessibilityLabel={t('API key')} style={[S.input, { marginTop: 8 }]} value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder={t('API key')} placeholderTextColor={C.faint} />
          <View style={[S.row, { marginTop: 8 }]}>
            <Btn small style={{ flex: 1 }} label={t('Paste from clipboard')} onPress={() => void getStringAsync().then((v) => setKey(v.trim())).catch(() => {})} />
            <Btn small primary style={{ flex: 1 }} label={s.busy ? t('Sending…') : t('Connect and send')} disabled={!key.trim() || s.busy || demo} onPress={connect} />
          </View>
        </>
      )}
    </Card>
  );
}

/** The morning and weekly summaries, the bedtime reminder and the home screen widget (phone only). */
function NotifyCard() {
  const { C, S } = useTheme();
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
  const { C, S } = useTheme();
  const { design, mode } = useAppearance();
  return (
    <View style={[S.card, { gap: 10, paddingHorizontal: 12 }]}>
      <Text style={S.title}>{t('App style')}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={t('App style')}>
        {DESIGNS.map((style) => {
          const selected = design === style;
          const [name, description] = THEMES[style];
          return (
            <Pressable key={style} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`${name}, ${t(description)}`}
              onPress={() => { tick(); setAppearance({ design: style, mode }); }}
              style={({ pressed }) => ({ flex: 1, gap: 6, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: selected ? C.primary : C.line }}>
                <ThemePreview design={style} dark={C.dark} />
                {selected ? (
                  <View style={{ position: 'absolute', top: 4, right: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
                    <Text allowFontScaling={false} style={{ color: C.onPrimary, fontSize: 12, fontWeight: '700' }}>✓</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[S.dim, { fontSize: 12, textAlign: 'center' }, selected && { color: C.pillText, fontWeight: '700' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[S.title, { marginTop: 6 }]}>{t('Colour mode')}</Text>
      <Seg label={t('Colour mode')} value={mode} options={MODES.map((value) => ({ value, label: t(MODE_LABELS[value]) }))} onChange={(next) => setAppearance({ design, mode: next })} />
    </View>
  );
}

export default function Me() {
  const { S } = useTheme();
  const data = useData();
  const p = data.profile;
  const goals: [string, string][] = [[num(data.goals.steps), t('steps')], [String(data.goals.kcal), 'kcal'], [`${data.goals.minutes} min`, t('of movement')]];
  return (
    <Screen tabs title={t('Me')}>
      <View style={S.list}>
        <Item first icon="me" title={t('Profile')} sub={`${p.male ? t('Man') : t('Woman')}, ${new Date().getFullYear() - p.birthYear} ${t('years')}, ${p.heightCm} cm, ${p.weightKg} kg${data.managed ? '' : ` · ${t('default values so far')}`}`} onPress={() => router.push('/profile')} />
        <Item icon="sport_target" title={t('Daily goals')} sub={goals.map(([v, unit]) => `${v} ${unit}`).join(' · ')} onPress={() => router.push('/goals')} />
      </View>

      <Section>{t('Body and training')}</Section>
      <View style={S.list}>
        <Item first icon="workouts" title={t('Sports')} sub={data.sports?.length ? data.sports.map(sport).join(', ') : t('Favourites, your own sports, "Was it a workout?"')} onPress={() => router.push('/sports')} />
        <Item icon="sport_yoga" title={t('Calm down')} sub={t('Guided breathing with the band')} onPress={() => router.push('/relax')} />
      </View>

      <Section>{t('Appearance')}</Section>
      <ThemePicker />

      <Section>{t('My data')}</Section>
      <View style={S.list}>
        <Item first icon="lock" title={t('Backup, export and copying')} sub={t('{d} days · {s} nights · {w} workouts · only on this device', { d: Object.keys(data.days).length, s: data.sleep.length, w: data.workouts.length })} onPress={() => router.push('/data')} />
      </View>
      {healthAvailable ? <HealthCard /> : null}
      {Platform.OS !== 'web' ? <IntervalsCard /> : null}
      {notifyAvailable ? <NotifyCard /> : null}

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
