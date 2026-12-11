import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { setTheme, useThemeChoice } from '@/src/state/appearance';
import { deleteAllData, exportData, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Item, num, Screen } from '@/src/ui/kit';
import { C, S, THEME_CHOICES, type ThemeChoice } from '@/src/ui/theme';
import { shareText } from '../probe';

// the version this build was made with (app.json), the same on the phone and on the web
const VERSION = Constants.expoConfig?.version ?? '';

const THEMES: Record<ThemeChoice, [string, string]> = {
  system: ['System', 'Light or dark, as the phone is set'],
  light: ['Light mode', 'White cards on a cool grey'],
  dark: ['Dark mode', 'Aurora: deep dark with glass cards'],
  neon: ['Neon', 'Pure black for OLED screens, vivid colours'],
};

export default function Me() {
  const data = useApp((s) => s.data);
  const [sure, setSure] = useState(false);
  const theme = useThemeChoice();
  const p = data.profile;
  return (
    <Screen title={t('Me')}>
      <View style={S.list}>
        <Item first title={t('Profile')} sub={`${p.male ? t('Man') : t('Woman')}, ${new Date().getFullYear() - p.birthYear} ${t('years')}, ${p.heightCm} cm, ${p.weightKg} kg${data.managed ? '' : ` · ${t('default values so far')}`}`} onPress={() => router.push('/profile')} />
        <Item title={t('Daily goals')} sub={`${num(data.goals.steps)} ${t('steps')}, ${data.goals.kcal} kcal, ${data.goals.minutes} min`} onPress={() => router.push('/goals')} />
        <Item title={t('About MOOP')} sub={t('What it does, privacy, supported bands')} onPress={() => router.push('/about')} />
      </View>
      <Text style={[S.kicker, { marginTop: 12, marginLeft: 4 }]}>{t('Appearance')}</Text>
      <View style={S.list} accessibilityRole="radiogroup">
        {THEME_CHOICES.map((c, i) => (
          <Item key={c} first={i === 0} title={t(THEMES[c][0])} sub={t(THEMES[c][1])} onPress={() => setTheme(c, '/me')}
            right={<Text style={{ color: C.text, fontSize: 18, minWidth: 18 }} accessibilityLabel={theme === c ? t('Selected') : undefined}>{theme === c ? '✓' : ''}</Text>} />
        ))}
      </View>
      <Card>
        <Text style={S.h2}>{t('My data')}</Text>
        <Text style={[S.dim, { marginBottom: 10 }]}>{t('On this device: {d} days, {s} sleep records and {w} workouts. Nothing is sent to any server.', { d: Object.keys(data.days).length, s: data.sleep.length, w: data.workouts.length })}</Text>
        <Btn label={t('Export all data (JSON)')} onPress={() => void shareText(exportData())} />
        {sure ? <View style={[S.row, { marginTop: 10 }]}><Btn danger style={{ flex: 1 }} label={t('Yes, delete everything')} onPress={() => { void deleteAllData(); setSure(false); }} /><Btn style={{ flex: 1 }} label={t('No')} onPress={() => setSure(false)} /></View>
          : <Btn danger style={{ marginTop: 10 }} label={t('Delete the data on this device')} onPress={() => setSure(true)} />}
      </Card>
      {VERSION ? <Text style={[S.dim, { textAlign: 'center', marginTop: 12 }]}>{t('MOOP version {v}', { v: VERSION })}</Text> : null}
    </Screen>
  );
}
