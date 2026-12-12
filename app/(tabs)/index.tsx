// Today: the chosen day in cards (rings of recovery, sleep and activity; then activity, sleep, heart rate, HRV, SpO2, stress,
// body energy, skin temperature, workouts).
import { router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { connectAny, connectDemo, useApp } from '@/src/state/store';
import { dayKey } from '@/src/data/model';
import { halfHours, recoveryBand, recoveryOf, scoreOfDay, sleepOf, stageMinutes, stressLevel, summarize, tempDeviation } from '@/src/data/scores';
import { insights } from '@/src/data/trends';
import { Bars, Line, Rings, Shares } from '@/src/ui/charts';
import { LOCALE, t } from '@/src/ui/i18n';
import { ago, Btn, Card, clock, ConnectionPill, DayNav, hm, Kicker, km, num, Screen, signed, sport } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

const SCORE_LABEL = { excellent: 'excellent sleep', good: 'good sleep', medium: 'average sleep', poor: 'poor sleep' } as const;
const RECOVERY_TEXT = { good: 'ready for strain', middle: 'a usual day', low: 'take it easy' } as const;
// the text under the number has to stay inside the innermost ring
const RING_NOTE = { maxWidth: 118, textAlign: 'center', fontSize: 12 } as const;
/** One numbered step of the first-run guide. */
function Step({ n, title, text, children }: { n: number; title: string; text: string; children?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.pill, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.pillText, fontWeight: '700' }}>{n}</Text></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[S.text, { fontWeight: '600' }]}>{title}</Text>
        <Text style={S.dim}>{text}</Text>
        {children ? <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>{children}</View> : null}
      </View>
    </View>
  );
}

const STRESS_LABEL = { relaxed: 'relaxed', normal: 'normal', medium: 'raised', high: 'high' } as const;

type Tile = [kind: string, title: string, color: string, value: string, unit: string, sub: string, chart: ReactNode];

function Big({ value, unit }: { value: string | number; unit?: string }) {
  return <Text style={S.big}>{value}{unit ? <Text style={S.unit}> {unit}</Text> : null}</Text>;
}

export default function Today() {
  const data = useApp((s) => s.data);
  const conn = useApp((s) => s.conn);
  const today = dayKey(Date.now());
  const [day, setDay] = useState(today);
  const d = data.days[day];
  const s = summarize(data, d, today);
  const { night, naps } = sleepOf(data, day);
  const score = scoreOfDay(data, day);
  const rec = recoveryOf(data, day);
  const temp = tempDeviation(data, day);
  const workouts = data.workouts.filter((w) => dayKey(w.start) === day);
  const stressSpots = data.spots.filter((x) => x.kind === 'stress' && dayKey(x.at) === day);
  const hasBand = !!data.band.id;
  const m = night ? stageMinutes(night) : null;
  const go = (path: string) => () => router.push({ pathname: path as never, params: { d: day } });
  const napMin = naps.reduce((n, x) => n + stageMinutes(x).asleep, 0);
  // remarks look at four weeks of data: computed once per change, not on every redraw
  const notes = useMemo(() => insights(data, day), [data, day]);

  return (
    <Screen title="MOOP" right={<ConnectionPill />}>
      {!hasBand && Object.keys(data.days).length === 0 ? (
        <Card>
          <Text style={S.h2}>{t('Getting started')}</Text>
          <Step n={1} title={t('Stop the vendor\'s app')} text={t('Da Halo holds the band, and then nothing else can reach it. On Android: Settings → Apps → Da Halo → Force stop. Uninstalling it is even better.')} />
          <Step n={2} title={t('Connect the band')} text={t('Keep the band close to the phone. The first reading takes about a minute.')}>
            <Btn primary small label={t('Connect the band')} onPress={() => void connectAny().then((r) => { if (r === 'scan') router.push('/scan'); })} />
          </Step>
          <Step n={3} title={t('Fill in your profile')} text={t('Height, weight and year of birth: the band counts distance and energy from them.')}>
            <Btn small label={t('Profile')} onPress={() => router.push('/profile')} />
          </Step>
          <Text style={[S.dim, { marginVertical: 8 }]}>{t('Your data stays on this device only.')}</Text>
          <Btn label={t('Try the demo without a band')} onPress={() => void connectDemo()} />
        </Card>
      ) : null}
      <DayNav day={day} onChange={setDay} />
      {hasBand ? <Text style={[S.dim, { textAlign: 'center', marginBottom: 4 }]}>{conn === 'on' ? t('Band connected') : t('Band not connected')} · {t('read')} {ago(data.band.lastSync)}{data.band.battery !== undefined ? ` · ${t('battery')} ${Math.min(100, data.band.battery)} %` : ''}</Text> : null}

      <Card>
        <Rings items={[
          { value: rec ? rec.score / 100 : null, color: C.teal, label: t('Recovery') },
          { value: score ? score.score / 100 : null, color: C.violet, label: t('Sleep') },
          { value: s.steps / Math.max(1, data.goals.steps), color: C.coral, label: t('Activity') },
        ]}>
          {rec ? <><Text style={S.kicker}>{t('Recovery')}</Text><Text style={[S.big, { fontSize: 44, fontWeight: '200' }]}>{rec.score}</Text><Text style={[S.dim, RING_NOTE]}>{t(RECOVERY_TEXT[recoveryBand(rec.score)])}</Text></>
            : score ? <><Text style={S.kicker}>{t('Sleep')}</Text><Text style={[S.big, { fontSize: 44, fontWeight: '200' }]}>{score.score}</Text><Text style={[S.dim, RING_NOTE]}>{t(SCORE_LABEL[score.label])}</Text></>
            : <><Text style={S.kicker}>{t('Steps')}</Text><Text style={[S.big, { fontSize: 34, fontWeight: '200' }]}>{num(s.steps)}</Text></>}
        </Rings>
        <Shares legendOnly parts={[
          { label: t('Recovery'), value: 1, color: C.teal, text: rec ? `${rec.score} %` : '–' },
          { label: t('Sleep'), value: 1, color: C.violet, text: score ? String(score.score) : '–' },
          { label: t('Activity'), value: 1, color: C.coral, text: `${Math.round((s.steps / Math.max(1, data.goals.steps)) * 100)} %` },
        ]} />
        {!rec ? <Text style={[S.dim, { marginTop: 8 }]}>{t('Recovery shows once HRV and resting heart rate exist for at least 3 earlier days.')}</Text> : null}
      </Card>

      <Card onPress={go('/activity')} label={t('Activity')}>
        <Kicker color={C.steps} chevron>{t('Activity')}</Kicker>
        <Big value={num(s.steps)} unit={t('steps of {goal}', { goal: num(data.goals.steps) })} />
        <Text style={S.dim}>{num(s.kcal)} kcal · {km(s.distanceM)}{s.activeMin ? ` · ${num(s.activeMin)} ${t('min of movement')}` : ''}</Text>
        {d?.steps.some(Boolean) ? <Bars values={d.steps} color={C.steps} height={70} label={t('Steps per half-hour')} /> : null}
      </Card>

      <Card onPress={go('/sleep')} label={t('Sleep')}>
        <Kicker color={C.violet} chevron>{t('Sleep')}</Kicker>
        {night && m ? (
          <>
            <View style={S.between}><Big value={hm(m.asleep)} />{score ? <View style={{ alignItems: 'flex-end' }}><Big value={score.score} /><Text style={S.dim}>{t(SCORE_LABEL[score.label])}</Text></View> : null}</View>
            <Text style={S.dim}>{clock(night.start)} – {clock(night.end)}{napMin ? ` · ${t('naps')} ${hm(napMin)}` : ''}</Text>
            <Shares parts={[
              { label: t('Deep'), value: m.deep, color: C.deep }, { label: t('Light'), value: m.light, color: C.light },
              { label: 'REM', value: m.rem, color: C.rem }, { label: t('Awake'), value: m.awake, color: C.awake },
            ]} />
          </>
        ) : <Text style={S.dim}>{napMin ? `${t('Only naps')}: ${hm(napMin)}` : day < today ? t('The band has no sleep for this night') : t('Sleep shows after you wake up and the band is read')}</Text>}
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {(([
          s.hr ? ['hr', t('Heart rate'), C.hr, String(s.hr.last), 'bpm', `${s.hr.min}–${s.hr.max}${s.restingHr ? ` · ${t('resting')} ${s.restingHr}` : ''}`, <Line key="c" values={d!.hr} color={C.hr} height={64} axis={false} label={t('Heart rate during the day')} />] : null,
          s.hrv ? ['hrv', 'HRV', C.hrv, String(s.hrv.avg), 'ms', `${t('day average')} · ${s.hrv.min}–${s.hrv.max}`, <Line key="c" values={d!.hrv} color={C.hrv} height={64} axis={false} label="HRV" />] : null,
          s.spo2 ? ['spo2', t('Blood oxygen'), C.spo2, String(s.spo2.avg), '%', `${t('lowest')} ${s.spo2.min} %`, <Line key="c" values={d!.spo2} color={C.spo2} height={64} min={88} max={100} axis={false} label={t('Blood oxygen')} />] : null,
          s.stress ? ['stress', t('Stress'), C.stress, String(s.stress.avg), '', `${t(STRESS_LABEL[stressLevel(s.stress.avg)])} · ${t('highest')} ${s.stress.max}`, <Bars key="c" values={halfHours(d!.stress)} color={C.stress} height={64} max={100} axis={false} label={t('Stress')} />]
            : stressSpots.length ? ['stress', t('Stress'), C.stress, String(stressSpots[stressSpots.length - 1].value), '', `${t(STRESS_LABEL[stressLevel(stressSpots[stressSpots.length - 1].value)])} · ${t('measured')} ${clock(stressSpots[stressSpots.length - 1].at)}`, null] : null,
          s.strength ? ['strength', t('Body energy'), C.strength, String(Math.round(s.strength.last)), '%', `${t('highest')} ${Math.round(s.strength.max)} %`, <Line key="c" values={d!.strength} color={C.strength} height={64} min={0} max={100} axis={false} label={t('Body energy')} />] : null,
          s.temp ? ['temp', t('Skin temperature'), C.temp, s.temp.avg.toLocaleString(LOCALE), '°C', temp ? `${signed(temp.deviation)} °C ${t('against usual')}` : t('at night'), <Line key="c" values={d!.temp} color={C.temp} height={64} axis={false} label={t('Skin temperature')} />] : null,
        ] as (Tile | null)[]).filter((x): x is Tile => x !== null)).map(([kind, title, color, value, unit, sub, chart]) => (
          <Card key={kind} style={{ flexGrow: 1, flexBasis: 150, marginVertical: 0 }} label={title} onPress={() => router.push({ pathname: '/metric/[kind]', params: { kind, d: day } })}>
            <Kicker color={color} chevron>{title}</Kicker>
            <Big value={value} unit={unit} />
            <Text style={S.dim}>{sub}</Text>
            {chart}
          </Card>
        ))}
      </View>

      <Card onPress={() => router.push('/trends')} label={t('Trends')}>
        <Kicker chevron>{t('Trends')}</Kicker>
        {notes.length ? notes.map((n) => (
          <View key={n.id} style={[S.row, { alignItems: 'flex-start', marginTop: 8 }]}>
            <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: n.tone === 'warn' ? C.warn : n.tone === 'good' ? C.ok : C.faint }} />
            <Text style={[S.text, { flex: 1 }]}>{t(n.text, n.vars)}</Text>
          </View>
        )) : <Text style={[S.dim, { marginTop: 6 }]}>{t('Sleep, resting heart rate, HRV, steps and temperature over 7, 30 and 90 days.')}</Text>}
      </Card>

      <Card onPress={() => router.push('/workouts')} label={t('Workouts')}>
        <Kicker color={C.kcal} chevron>{t('Workouts')}</Kicker>
        {workouts.length ? workouts.map((w) => (
          <View key={w.start} style={[S.between, { marginTop: 6 }]}><Text style={S.text}>{sport(w.type)}</Text><Text style={S.dim}>{clock(w.start)} · {Math.round(w.seconds / 60)} min · {num(w.kcal)} kcal</Text></View>
        )) : <Text style={S.dim}>{t('No workout this day')}</Text>}
      </Card>
    </Screen>
  );
}
