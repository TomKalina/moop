import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { deleteAlarm, saveAlarm, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Screen, Seg } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';
import { DAY_ORDER, dayName, pad } from '../alarms';

export default function AlarmEdit() {
  const { S } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const alarms = useApp((s) => s.data.band.alarms) ?? [];
  const old = alarms.find((a) => String(a.id) === id);
  const free = Array.from({ length: 8 }, (_, i) => i).find((i) => !alarms.some((a) => a.id === i)) ?? 0;
  const [hour, setHour] = useState(old ? pad(old.hour) : '07');
  const [minute, setMinute] = useState(old ? pad(old.minute) : '00');
  const [mode, setMode] = useState<0 | 1 | 2>(old?.mode ?? 1);
  const [days, setDays] = useState(old && old.mode === 2 ? old.days : 0b0111110);
  const h = Number(hour);
  const m = Number(minute);
  const valid = /^\d{1,2}$/.test(hour) && /^\d{1,2}$/.test(minute) && h < 24 && m < 60 && (mode !== 2 || days !== 0);
  const save = async () => {
    const now = new Date();
    // an alarm for once: today, or tomorrow when the time has passed
    const once = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
    if (once.getTime() <= now.getTime()) once.setDate(once.getDate() + 1);
    await saveAlarm({ id: old?.id ?? free, on: true, hour: h, minute: m, mode, days: mode === 2 ? days : 0, ...(mode === 0 ? { date: { year: once.getFullYear(), month: once.getMonth() + 1, day: once.getDate() } } : {}) });
    router.back();
  };
  return (
    <Screen title={old ? t('Edit the alarm') : t('New alarm')} back>
      <Card>
        <Text style={S.dim}>{t('Time')}</Text>
        <View style={[S.row, { marginVertical: 8 }]}>
          <TextInput accessibilityLabel={t('Hour')} style={[S.input, { width: 70, textAlign: 'center' }]} keyboardType="number-pad" maxLength={2} value={hour} onChangeText={setHour} />
          <Text style={S.big}>:</Text>
          <TextInput accessibilityLabel={t('Minute')} style={[S.input, { width: 70, textAlign: 'center' }]} keyboardType="number-pad" maxLength={2} value={minute} onChangeText={setMinute} />
        </View>
        <Text style={[S.dim, { marginBottom: 6 }]}>{t('Repeat')}</Text>
        <Seg label={t('Repeat')} value={mode} options={[{ value: 1, label: t('Every day') }, { value: 2, label: t('Chosen days') }, { value: 0, label: t('Once') }]} onChange={setMode} />
        {mode === 2 ? <View style={{ marginTop: 8 }}><Seg label={t('Days')} value={undefined} options={DAY_ORDER.map((d) => ({ value: d, label: `${days & (1 << d) ? '● ' : ''}${dayName(d)}` }))} onChange={(d) => setDays(days ^ (1 << d))} /></View> : null}
      </Card>
      <Btn primary label={t('Save to the band')} disabled={!valid} onPress={() => void save()} />
      {old ? <Btn danger style={{ marginTop: 10 }} label={t('Delete the alarm')} onPress={() => void deleteAlarm(old.id).then(() => router.back())} /> : null}
    </Screen>
  );
}
