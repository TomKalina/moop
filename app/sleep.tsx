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
import { useTheme } from '@/src/ui/theme';

const SCORE_LABEL = { excellent: 'Excellent sleep', good: 'Good sleep', medium: 'Average sleep', poor: 'Poor sleep' } as const;

// three stats a row on every width, so the six make two full rows
const THIRD = { flexBasis: '30%', flexGrow: 1 } as const;

export default function Sleep() {
  const p = useLocalSearchParams<{ d?: string }>();
  const data = useData();
  const { C, S, design } = useTheme();
  const performance = design === 'performance';
  const wellness = design === 'wellness';
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 375 || fontScale > 1.15;
  const statSize = width >= 500 ? THIRD : { flexBasis: '46%' as const, flexGrow: 1 };
  const [day, setDay] = useState(p.d ?? dayKey(Date.now()));
  const { night, naps } = sleepOf(data, day);
  const score = scoreOfDay(data, day);
  const m = night ? stageMinutes(night) : null;
  const goal = sleepGoalHours(Number(day.slice(0, 4)) - data.profile.birthYear);
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((key) => {
    const n = sleepOf(data, key).night;
    const minutes = n ? stageMinutes(n).asleep : 0;
    return { key, minutes, value: Math.round(minutes / 6) / 10 };
  });
  const nights = week.filter((n) => n.minutes > 0);
  const average = nights.length ? hm(Math.round(nights.reduce((total, n) => total + n.minutes, 0) / nights.length)) : null;
  const weeklyChart = (
    <Card style={!wellness && { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 6 }}>
      <Text style={performance ? S.kicker : S.h2}>{t('Last 7 nights (hours)')}</Text>
      <View style={{ marginTop: 16 }}>
        <WeekBars highlightLast items={week} color={C.violet} unit="h" label={t('Last 7 nights (hours)')} />
      </View>
      {average && (!wellness || !night) ? (
        <View style={[S.between, { flexWrap: 'wrap', paddingTop: 12, borderTopColor: C.line, borderTopWidth: 1 }]}>
          <Text style={performance ? S.kicker : S.text}>{t('Average')}</Text>
          <Text style={[S.text, S.number, { fontSize: performance ? 28 : 18, color: performance ? C.violet : C.text }]}>{average}</Text>
        </View>
      ) : null}
    </Card>
  );
  const ch = data.band.chronotype;
  const val = (v: number | null) => (v === null ? '–' : String(v));
  return (
    <Screen title={t('Sleep')} back onSwipe={(to) => setDay((d) => stepDay(d, to))}>
      <DayNav night day={day} onChange={setDay} />
      {night && m ? (
        <>
          <View style={wellness ? [S.card, { backgroundColor: C.sleepBg }] : { paddingVertical: 18, paddingHorizontal: 6 }}>
            {performance ? <Text style={S.kicker}>{clock(night.start)} – {clock(night.end)}</Text> : null}
            <View style={[S.between, { gap: 12, flexWrap: 'wrap' }]}>
              <View style={{ flexGrow: 1, flexBasis: compact ? 142 : 178 }}>
                <Text style={[S.big, wellness && S.display, { fontSize: compact ? 32 : performance ? 58 : 42 }, performance && { textTransform: 'uppercase' }]} adjustsFontSizeToFit numberOfLines={1}>
                  {hm(m.asleep)}
                </Text>
                {performance || wellness ? null : <Text style={[S.dim, { marginTop: 4 }]}>{clock(night.start)} – {clock(night.end)}</Text>}
              </View>
              <Rings size={compact ? 78 : wellness ? 106 : 92} items={[{ value: score ? score.score / 100 : null, color: C.violet, label: t('Sleep score') }]}>
                <Text style={[S.big, { fontSize: compact ? 24 : performance ? 36 : 28 }]}>{score?.score ?? '–'}</Text>
              </Rings>
            </View>
            <View style={{ gap: 5, marginTop: 12 }}>
              <Text style={performance ? S.kicker : S.text}>
                {m.asleep < goal * 60 ? t('{n} min short of your {goal} h goal', { n: goal * 60 - m.asleep, goal }) : t('Goal for your age {t}', { t: `${goal} h` })}
              </Text>
              {wellness && average ? <Text style={S.text}>{t('Nightly average over 7 days: {t}', { t: average })}</Text> : null}
              {score ? <Text style={S.dim}>{t(SCORE_LABEL[score.label])} · {t('efficiency')} {score.efficiency} %</Text> : null}
            </View>
          </View>
          <Card style={design === 'minimal' && { backgroundColor: 'transparent', paddingHorizontal: 6, borderWidth: 0, borderRadius: 0, borderTopWidth: 1, borderBottomWidth: 1 }}>
            <Text style={performance ? S.kicker : S.h2}>{t('Sleep stages during the night')}</Text>
            <View style={{ marginTop: 14 }}><Hypnogram start={night.start} stages={night.stages} label={t('Sleep stages during the night')} /></View>
            <Shares parts={[
              { label: t('Awake'), value: m.awake, color: C.awake, text: hm(m.awake) }, { label: t('Light'), value: m.light, color: C.light, text: hm(m.light) },
              { label: t('Deep'), value: m.deep, color: C.deep, text: hm(m.deep) }, { label: 'REM', value: m.rem, color: C.rem, text: hm(m.rem) },
            ]} />
          </Card>
          {weeklyChart}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 7 }}>
            <Stat style={statSize} label={t('Heart rate in sleep')} value={val(duringSleep(data, night, 'hr'))} />
            <Stat style={statSize} label={t('HRV in sleep')} value={val(duringSleep(data, night, 'hrv'))} />
            <Stat style={statSize} label={t('Blood oxygen in sleep')} value={val(duringSleep(data, night, 'spo2'))} />
            {data.days[day]?.breaths ? <Stat style={statSize} label={t('Breathing at rest')} value={`${data.days[day]?.breaths}/min`} /> : null}
            <Stat style={statSize} label={t('Fell asleep in')} value={`${score?.latency ?? 0} min`} />
            <Stat style={statSize} label={t('Woke up')} value={`${score?.wakes ?? 0}×`} />
            <Stat style={statSize} label={t('Band\'s own score')} value={val(night.bandScore ?? null)} />
          </View>
          <Text style={[S.dim, { marginTop: 6 }]}>{t('The ring shows the MOOP sleep score out of 100.')}</Text>
        </>
      ) : <Card><Text style={S.dim}>{t('The band has no sleep for this night')}</Text></Card>}
      {naps.length ? (
        <Card>
          <Text style={S.h2}>{t('Naps')}</Text>
          {naps.map((n) => (
            <View key={n.start}>
              <View style={S.between}><Text style={S.text}>{clock(n.start)} – {clock(n.end)}</Text><Text style={[S.text, { fontWeight: '700' }]}>{hm(stageMinutes(n).asleep)}</Text></View>
              <ConfirmDelete label={t('It was not sleep: delete')} note={t('The nap is deleted in MOOP and the band will not bring it back. A copy already sent to Health Connect stays there; delete it in Health Connect if you want.')} onDelete={() => deleteEntry('sleep', n.start)} />
            </View>
          ))}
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
