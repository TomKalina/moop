// The day in detail, opened from the rings on Today: what moved the recovery, the strain against what the recovery allows,
// tonight's sleep need, and the last seven days of recovery and strain.
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { recoveryTone, strainTarget } from '@/src/data/day';
import { addDays, dayKey } from '@/src/data/model';
import { recoveryMissing, recoveryOf, scoreOfDay } from '@/src/data/scores';
import { sleepNeed, strainOf } from '@/src/data/strain';
import { useData } from '@/src/state/useData';
import { Bars, Shares } from '@/src/ui/charts';
import { t } from '@/src/ui/i18n';
import { Card, DayNav, hm, Kicker, Screen, signed, stepDay } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

/** One input of a score: what it was, against what, and how many points it gave. */
function Part({ label, value, usual, points }: { label: string; value: string; usual: string; points: number }) {
  return (
    <View style={[S.between, { paddingVertical: 6 }]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={S.text}>{label}</Text>
        <Text style={S.dim}>{value} · {usual}</Text>
      </View>
      <Text style={[S.text, { fontWeight: '700', color: points > 0 ? C.ok : points < 0 ? C.danger : C.dim }]}>{signed(points)}</Text>
    </View>
  );
}

export default function Day() {
  const p = useLocalSearchParams<{ d?: string }>();
  const data = useData();
  const today = dayKey(Date.now());
  const [day, setDay] = useState(p.d ?? today);
  const rec = useMemo(() => recoveryOf(data, day), [data, day]);
  const strain = useMemo(() => strainOf(data, day), [data, day]);
  const score = useMemo(() => scoreOfDay(data, day), [data, day]);
  const need = useMemo(() => (day === today ? sleepNeed(data, day) : null), [data, day, today]);
  const target = strainTarget(rec?.score ?? null);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)), [day]);
  const weekRec = useMemo(() => week.map((k) => recoveryOf(data, k)?.score ?? 0), [data, week]);
  const weekStrain = useMemo(() => week.map((k) => strainOf(data, k)?.score ?? 0), [data, week]);
  const missing = rec ? null : recoveryMissing(data, day);
  return (
    <Screen title={t('The day in detail')} back onSwipe={(to) => setDay((d) => stepDay(d, to))}>
      <DayNav day={day} onChange={setDay} />

      <Card>
        <Kicker color={rec ? C[recoveryTone(rec.score)] : C.teal}>{t('Recovery')}</Kicker>
        {rec ? (
          <>
            <Text style={[S.big, { color: C[recoveryTone(rec.score)] }]}>{rec.score} %</Text>
            <Text style={[S.dim, { marginBottom: 6 }]}>{t('A usual day is 66 %. What moved it, against your last {n} days:', { n: rec.baseDays })}</Text>
            <Part label="HRV" value={`${rec.hrv} ms`} usual={t('usual {v}', { v: `${rec.baseHrv} ms` })} points={rec.parts.hrv} />
            <Part label={t('Resting heart rate')} value={`${rec.restingHr} bpm`} usual={t('usual {v}', { v: `${rec.baseResting} bpm` })} points={rec.parts.resting} />
            <Part label={t('Sleep')} value={t('{p} % of 8 hours', { p: rec.sleepPct })} usual={t('usual 85 %')} points={rec.parts.sleep} />
            <Text style={[S.dim, { marginTop: 6, fontSize: 11 }]}>{t('Higher HRV and a lower resting heart rate than usual mean the body has recovered. HRV is the night\'s.')}</Text>
          </>
        ) : <Text style={S.dim}>{t(missing === 'hrv' ? 'No recovery for this day: the band has no HRV reading for it yet. It measures HRV at the interval set under Band → Band settings.' : missing === 'resting' ? 'No recovery for this day: there is no resting heart rate for it yet (it comes from the night\'s readings).' : 'Recovery shows once HRV and resting heart rate exist for at least 3 earlier days.')}</Text>}
      </Card>

      <Card>
        <Kicker color={C.coral}>{t('Strain')}</Kicker>
        {strain ? (
          <>
            <Text style={S.big}>{strain.score}{target !== null ? <Text style={S.unit}> / {target}</Text> : null}</Text>
            <Text style={[S.dim, { marginBottom: 8 }]}>{target !== null ? t('Your recovery allows a strain of about {n} today: 30 + 0.55 × recovery.', { n: target }) : t('Without a recovery there is no recommended strain.')}</Text>
            <Shares parts={strain.zoneMinutes.map((v, i) => ({ label: t(['Light', 'Fat burn', 'Aerobic', 'Anaerobic', 'Maximum'][i]), value: v, color: C.zones[i], text: `${v} min` }))} />
            <Text style={[S.dim, { marginTop: 6 }]}>{t('Minutes in the heart rate zones, workouts and steps; {n} workouts.', { n: strain.workouts })}</Text>
          </>
        ) : <Text style={S.dim}>{t('No heart rate or steps for this day.')}</Text>}
      </Card>

      <Card>
        <Kicker color={C.violet}>{t('Sleep')}</Kicker>
        {score ? <Text style={S.text}>{t('Last night\'s score: {n}', { n: score.score })}</Text> : <Text style={S.dim}>{t('No night for this day.')}</Text>}
        {need ? (
          <>
            <Text style={[S.text, { marginTop: 6 }]}>{t('Tonight you need about {t} of sleep.', { t: hm(need.minutes) })}</Text>
            <Text style={S.dim}>{[t('Goal for your age {t}', { t: hm(need.base) }),
              need.strain ? t('+{n} min for the strain', { n: need.strain }) : null,
              need.debt ? t('+{n} min for shorter nights', { n: need.debt }) : null,
              need.recovery ? t('+{n} min for low recovery', { n: need.recovery }) : null].filter(Boolean).join(' · ')}</Text>
          </>
        ) : null}
      </Card>

      <Card>
        <Kicker>{t('Last 7 days')}</Kicker>
        <Text style={[S.dim, { marginTop: 4 }]}>{t('Recovery')}</Text>
        <Bars values={weekRec} max={100} color={C.teal} height={70} axis={false} unit="%" label={t('Recovery')} />
        <Text style={[S.dim, { marginTop: 8 }]}>{t('Strain')}</Text>
        <Bars values={weekStrain} max={100} color={C.coral} height={70} axis={false} label={t('Strain')} />
      </Card>
    </Screen>
  );
}
