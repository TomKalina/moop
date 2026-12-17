import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { deleteEntry } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { addDays, dayKey } from '@/src/data/model';
import { CHRONOTYPE, duringSleep, scoreOfDay, sleepGoalHours, sleepOf, stageMinutes } from '@/src/data/scores';
import { Hypnogram, Rings, Shares, WeekBars } from '@/src/ui/charts';
import { LOCALE, t } from '@/src/ui/i18n';
import { Btn, Card, clock, ConfirmDelete, DayNav, hm, Screen, Stat, stepDay } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

const SCORE_LABEL = { excellent: 'Excellent sleep', good: 'Good sleep', medium: 'Average sleep', poor: 'Poor sleep' } as const;

// three stats a row on every width, so the six make two full rows
const THIRD = { flexBasis: '30%', flexGrow: 1 } as const;

export default function Sleep() {
  const p = useLocalSearchParams<{ d?: string }>();
  const data = useData();
  const { width } = useWindowDimensions();
  const statSize = width >= 500 ? THIRD : { flexBasis: '46%' as const, flexGrow: 1 };
  const [day, setDay] = useState(p.d ?? dayKey(Date.now()));
  const { night, naps } = sleepOf(data, day);
  const score = scoreOfDay(data, day);
  const m = night ? stageMinutes(night) : null;
  const age = new Date().getFullYear() - data.profile.birthYear;
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((key) => { const n = sleepOf(data, key).night; return { key, value: n ? Math.round(stageMinutes(n).asleep / 6) / 10 : 0 }; });
  const weeklyChart = <Card><Text style={S.h2}>{t('Last 7 nights (hours)')}</Text><WeekBars highlightLast items={week} color={C.violet} unit="h" label={t('Last 7 nights (hours)')} /></Card>;
  const ch = data.band.chronotype;
  const val = (v: number | null) => (v === null ? '–' : String(v));
  return (
    <Screen title={t('Sleep')} back onSwipe={(to) => setDay((d) => stepDay(d, to))}>
      <DayNav night day={day} onChange={setDay} />
      {night && m ? (
        <>
          <Card>
            <View style={[S.row, { gap: 16 }]}>
              <Rings size={110} items={[{ value: score ? score.score / 100 : null, color: C.violet, label: t('Sleep') }]}>
                <Text style={[S.big, { fontSize: 32 }]}>{score?.score ?? '–'}</Text>
                <Text style={S.dim}>/ 100</Text>
              </Rings>
              <View style={{ flex: 1 }}>
                <Text style={S.big} numberOfLines={1} adjustsFontSizeToFit>{hm(m.asleep)}</Text>
                <Text style={S.dim}>{clock(night.start)} – {clock(night.end)} · {t('goal')} {sleepGoalHours(age)} h</Text>
                {score ? <Text style={S.text}>{t(SCORE_LABEL[score.label])} · {t('efficiency')} {score.efficiency} %</Text> : null}
              </View>
            </View>
            <View style={{ marginTop: 12 }}><Hypnogram start={night.start} stages={night.stages} label={t('Sleep stages during the night')} /></View>
            <Shares parts={[
              { label: t('Deep'), value: m.deep, color: C.deep, text: hm(m.deep) }, { label: t('Light'), value: m.light, color: C.light, text: hm(m.light) },
              { label: 'REM', value: m.rem, color: C.rem, text: hm(m.rem) }, { label: t('Awake'), value: m.awake, color: C.awake, text: hm(m.awake) },
            ]} />
          </Card>
          {weeklyChart}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 7 }}>
            <Stat style={statSize} label={t('Heart rate in sleep')} value={val(duringSleep(data, night, 'hr'))} />
            <Stat style={statSize} label={t('HRV in sleep')} value={val(duringSleep(data, night, 'hrv'))} />
            <Stat style={statSize} label={t('Blood oxygen in sleep')} value={val(duringSleep(data, night, 'spo2'))} />
            <Stat style={statSize} label={t('Fell asleep in')} value={`${score?.latency ?? 0} min`} />
            <Stat style={statSize} label={t('Woke up')} value={`${score?.wakes ?? 0}×`} />
            <Stat style={statSize} label={t('Band\'s own score')} value={val(night.bandScore ?? null)} />
          </View>
          <Text style={[S.dim, { marginTop: 6 }]}>{t('The big number is MOOP\'s own score; the band also gives its own.')}</Text>
        </>
      ) : <Card><Text style={S.dim}>{t('The band has no sleep for this night')}</Text></Card>}
      {naps.length ? (
        <Card>
          <Text style={S.h2}>{t('Naps')}</Text>
          {naps.map((n) => <View key={n.start} style={S.between}><Text style={S.text}>{clock(n.start)} – {clock(n.end)}</Text><Text style={[S.text, { fontWeight: '700' }]}>{hm(stageMinutes(n).asleep)}</Text></View>)}
        </Card>
      ) : null}
      {night ? <Btn label={t('Ask the AI about this night')} style={{ marginVertical: 6 }} onPress={() => router.push({ pathname: '/ai', params: { q: t('How did I sleep the night to {d} and what could make it better?', { d: new Date(`${day}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'numeric' }) }) } })} /> : null}
      {!night ? weeklyChart : null}
      {ch && ch.chronotype > 0 ? <Card><Text style={S.h2}>{t('Chronotype')}</Text><Text style={S.text}>{t(CHRONOTYPE[ch.chronotype] ?? 'Unknown')} ({t(['', 'goes to bed late and wakes late', 'in between', 'goes to bed early and wakes early'][ch.chronotype] ?? '')}){ch.bedtime ? ` · ${t('usual bedtime around')} ${ch.bedtime}:00` : ''}{ch.confident ? '' : ` · ${t('the band is not sure yet')}`}</Text></Card> : null}
      <Text style={S.dim}>{t('MOOP\'s own score: sleep length against your goal, the share of the time you slept, the share of deep and REM sleep, and the time awake during the night. The band\'s own score is shown separately.')}</Text>
      {night ? <ConfirmDelete label={t('Delete this night')} note={t('The night is deleted in MOOP and the band will not bring it back. A copy already sent to Health Connect stays there; delete it in Health Connect if you want.')} onDelete={() => deleteEntry('sleep', night.start)} /> : null}
    </Screen>
  );
}
