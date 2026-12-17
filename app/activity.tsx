import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useData } from '@/src/state/useData';
import { addDays } from '@/src/data/model';
import { summarize } from '@/src/data/scores';
import { Bars, Rings, WeekBars } from '@/src/ui/charts';
import { t } from '@/src/ui/i18n';
import { Card, DayNav, km, num, Screen, stepDay } from '@/src/ui/kit';
import { useToday } from '@/src/ui/clock';
import { useTheme } from '@/src/ui/theme';

export default function Activity() {
  const { C, S } = useTheme();
  const p = useLocalSearchParams<{ d?: string }>();
  const data = useData();
  const today = useToday();
  const [day, setDay] = useState(p.d ?? today);
  const d = data.days[day];
  const s = summarize(data, d, today);
  const g = data.goals;
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((key) => ({ key, value: summarize(data, data.days[key], today).steps }));
  const ring = (value: number, goal: number, color: string, text: string, unit: string) => (
    <Rings size={104} items={[{ value: value / Math.max(1, goal), color, label: unit }]}><Text style={[S.text, { fontWeight: '700' }]}>{text}</Text><Text style={[S.dim, { fontSize: 11 }]}>{unit}</Text></Rings>
  );
  return (
    <Screen title={t('Activity')} back onSwipe={(to) => setDay((d) => stepDay(d, to))}>
      <DayNav day={day} onChange={setDay} />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap' }}>
          {ring(s.steps, g.steps, C.steps, num(s.steps), t('steps'))}
          {ring(s.kcal, g.kcal, C.kcal, num(s.kcal), 'kcal')}
          {ring(s.activeMin, g.minutes, C.teal, num(s.activeMin), 'min')}
        </View>
        <Text style={[S.dim, { textAlign: 'center', marginTop: 6 }]}>{t('Distance')} {km(s.distanceM)} · {t('goals')} {num(g.steps)} {t('steps')}, {num(g.kcal)} kcal, {g.minutes} min</Text>
      </Card>
      {d ? (
        <>
          <Card><Text style={S.h2}>{t('Steps per half-hour')}</Text><Bars values={d.steps} color={C.steps} unit={t('steps')} label={t('Steps per half-hour')} /></Card>
          {d.kcal.some(Boolean) ? <Card><Text style={S.h2}>{t('Energy per half-hour (kcal)')}</Text><Bars values={d.kcal} color={C.kcal} unit="kcal" label={t('Energy per half-hour (kcal)')} /></Card> : null}
        </>
      ) : <Card><Text style={S.dim}>{t('No data for this day.')}</Text></Card>}
      <Card><Text style={S.h2}>{t('Last 7 days')}</Text><WeekBars items={week} color={C.steps} unit={t('steps')} label={t('Last 7 days')} /></Card>
      <Text style={S.dim}>{t('Steps, energy and distance are counted by the band. Goals are set under Me.')}</Text>
    </Screen>
  );
}
