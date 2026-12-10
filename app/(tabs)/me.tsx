import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { deleteAllData, exportData, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Item, num, Screen } from '@/src/ui/kit';
import { S } from '@/src/ui/theme';
import { shareText } from '../probe';

export default function Me() {
  const data = useApp((s) => s.data);
  const [sure, setSure] = useState(false);
  const p = data.profile;
  return (
    <Screen title={t('Me')}>
      <View style={S.list}>
        <Item first title={t('Profile')} sub={`${p.male ? t('Man') : t('Woman')}, ${new Date().getFullYear() - p.birthYear} ${t('years')}, ${p.heightCm} cm, ${p.weightKg} kg${data.managed ? '' : ` · ${t('default values so far')}`}`} onPress={() => router.push('/profile')} />
        <Item title={t('Daily goals')} sub={`${num(data.goals.steps)} ${t('steps')}, ${data.goals.kcal} kcal, ${data.goals.minutes} min`} onPress={() => router.push('/goals')} />
        <Item title={t('About MOOP')} sub={t('What it does, privacy, supported bands')} onPress={() => router.push('/about')} />
      </View>
      <Card>
        <Text style={S.h2}>{t('My data')}</Text>
        <Text style={[S.dim, { marginBottom: 10 }]}>{t('On this device: {d} days, {s} sleep records and {w} workouts. Nothing is sent to any server.', { d: Object.keys(data.days).length, s: data.sleep.length, w: data.workouts.length })}</Text>
        <Btn label={t('Export all data (JSON)')} onPress={() => void shareText(exportData())} />
        {sure ? <View style={[S.row, { marginTop: 10 }]}><Btn danger style={{ flex: 1 }} label={t('Yes, delete everything')} onPress={() => { void deleteAllData(); setSure(false); }} /><Btn style={{ flex: 1 }} label={t('No')} onPress={() => setSure(false)} /></View>
          : <Btn danger style={{ marginTop: 10 }} label={t('Delete the data on this device')} onPress={() => setSure(true)} />}
      </Card>
    </Screen>
  );
}
