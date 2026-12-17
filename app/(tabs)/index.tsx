// Today: the chosen day in cards: the rings of recovery, sleep and activity, then the cards the owner keeps, in their order
// (data/today.ts, set up in app/today-edit.tsx).
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Fragment, type ReactNode, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { connectAny, connectDemo, refreshBand, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { addDays, dayKey } from '@/src/data/model';
import { type TodayCard, visibleCards } from '@/src/data/today';
import { halfHours, recoveryBand, recoveryMissing, recoveryOf, scoreOfDay, sleepOf, stageMinutes, stressLevel, summarize, tempDeviation } from '@/src/data/scores';
import { insights } from '@/src/data/trends';
import { centreFor, dayAdvice, recoveryTone, strainTarget } from '@/src/data/day';
import { sleepNeed, strainOf } from '@/src/data/strain';
import { Bars, Line, Rings, Shares } from '@/src/ui/charts';
import { LOCALE, t } from '@/src/ui/i18n';
import { AiCard, BatteryCard, EffortCard, QuestionCard, FirmwareCard, JournalCard, RelaxCard, StrainCard, SupportCard, WeekStrip } from '@/src/ui/dayCards';
import { ShareDay } from '@/src/ui/shareDay';
import { ago, Btn, Card, clock, ConnectionPill, CountUp, hm, Kicker, km, num, Screen, signed, sport, Step, stepDay, TextLink } from '@/src/ui/kit';
import { useClock, useToday } from '@/src/ui/clock';
import { C, S } from '@/src/ui/theme';

const RECOVERY_MISSING = {
  hrv: 'No recovery for this day: the band has no HRV reading for it yet. It measures HRV at the interval set under Band → Band settings.',
  resting: 'No recovery for this day: there is no resting heart rate for it yet (it comes from the night\'s readings).',
  history: 'Recovery shows once HRV and resting heart rate exist for at least 3 earlier days.',
} as const;
const SCORE_LABEL = { excellent: 'excellent sleep', good: 'good sleep', medium: 'average sleep', poor: 'poor sleep' } as const;
const RECOVERY_TEXT = { good: 'ready for strain', middle: 'a usual day', low: 'take it easy' } as const;
const RECOVERY_CHIP = { good: 'Good recovery', middle: 'Medium recovery', low: 'Low recovery' } as const;
const STRAIN_TEXT = { light: 'Light strain', moderate: 'Moderate strain', high: 'High strain', veryHigh: 'Very high strain' } as const;
// the text under the number has to stay inside the innermost ring
const RING_NOTE = { maxWidth: 118, textAlign: 'center', fontSize: 12 } as const;
const STRESS_LABEL = { relaxed: 'relaxed', normal: 'normal', medium: 'raised', high: 'high' } as const;

type Tile = [kind: string, title: string, color: string, value: string, unit: string, sub: string, chart: ReactNode];

/** Back to today from a day in the past: in the header where the read button is on today. */
function TodayPill({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={({ pressed }) => ({ minHeight: 38, borderRadius: 19, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: C.pill, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: C.pillText, fontSize: 13, fontWeight: '700' }}>{t('Today')} ›</Text>
    </Pressable>
  );
}

function Big({ value, unit }: { value: ReactNode; unit?: string }) {
  return <Text style={S.big}>{value}{unit ? <Text style={S.unit}> {unit}</Text> : null}</Text>;
}

const TIP_KEY = 'moop-tip-gestures';
/** Shown once, until closed: the gestures are not visible on their own. */
function GestureTip() {
  const [show, setShow] = useState(false);
  useEffect(() => { void AsyncStorage.getItem(TIP_KEY).then((v) => setShow(!v)).catch(() => {}); }, []);
  if (!show) return null;
  const close = () => { setShow(false); void AsyncStorage.setItem(TIP_KEY, '1').catch(() => {}); };
  return (
    <View style={[S.banner, S.row, { borderColor: C.violet, backgroundColor: C.card }]}>
      <Text style={[S.dim, { flex: 1 }]}>{t('Tip: swipe sideways to change the day, pull down to read the band, hold a finger on a chart to see its values.')}</Text>
      <Btn small label={t('Got it')} onPress={close} />
    </View>
  );
}

export default function Today() {
  // new data from the band redraws this screen at low priority: a tap on the menu goes first
  const data = useDeferredValue(useData());
  const conn = useApp((s) => s.conn);
  const demo = useApp((s) => s.demo);
  const today = useToday();
  const minuteNow = useClock('minute');
  const [day, setDay] = useState(today);
  // past midnight the page that showed today moves on to the new today
  const [shownToday, setShownToday] = useState(today);
  if (shownToday !== today) { setShownToday(today); if (day === shownToday) setDay(today); }
  const d = data.days[day];
  const s = summarize(data, d, today);
  const { night, naps } = sleepOf(data, day);
  const score = scoreOfDay(data, day);
  const rec = recoveryOf(data, day);
  const { width, fontScale } = useWindowDimensions();
  const sideBySide = !!rec && width >= 374 && fontScale <= 1.1;
  const temp = tempDeviation(data, day);
  const workouts = data.workouts.filter((w) => dayKey(w.start) === day);
  const stressSpots = data.spots.filter((x) => x.kind === 'stress' && dayKey(x.at) === day);
  const hasBand = !!data.band.id;
  const m = night ? stageMinutes(night) : null;
  const go = (path: string) => () => router.push({ pathname: path as never, params: { d: day } });
  const napMin = naps.reduce((n, x) => n + stageMinutes(x).asleep, 0);
  // remarks look at four weeks of data: computed once per change, not on every redraw
  const notes = useMemo(() => insights(data, day), [data, day]);
  // the rings: recovery (coloured by its band), sleep, and the day's strain against what the recovery allows
  const isToday = day === today;
  const strain = useMemo(() => strainOf(data, day), [data, day]);
  const need = useMemo(() => (isToday ? sleepNeed(data, day) : null), [data, day, isToday]);
  const target = strainTarget(rec?.score ?? null);
  // the ring keeps the series colour; the band (low, medium, good) is the chip by the advice, so yellow never means two things
  const recColor = C.teal;
  const tone = rec ? recoveryTone(rec.score) : null;
  const centre = centreFor(new Date(minuteNow).getHours(), isToday, { recovery: !!rec, strain: !!strain && strain.score > 0 });
  // marked as feeling ill (the question of the day or the journal): rest beats the strain target
  const ill = !!data.tags[day]?.tags.includes('sick');
  const advice = ill && isToday ? 'You marked feeling ill: rest today and leave training for later.' : dayAdvice(rec?.score ?? null, strain?.score ?? null, target, isToday);
  // the title: Today, Yesterday, or the weekday; the date goes in the line under it
  const dayDate = new Date(`${day}T12:00:00`);
  const weekday = dayDate.toLocaleDateString(LOCALE, { weekday: 'long' });
  const title = isToday ? t('Today') : day === addDays(today, -1) ? t('Yesterday') : weekday.charAt(0).toLocaleUpperCase(LOCALE) + weekday.slice(1);
  const layout = useApp((s) => s.data.todayLayout);
  const order = visibleCards(layout);
  const hiddenTiles = layout?.hiddenTiles ?? [];
  const cards: Record<TodayCard, ReactNode> = {
    question: <QuestionCard data={data} day={day} today={today} />,
    effort: <EffortCard data={data} day={day} today={today} />,
    strain: <StrainCard data={data} day={day} today={today} />,
    activity: (
      <Card onPress={go('/activity')} label={t('Activity')}>
        <Kicker chevron>{t('Activity')}</Kicker>
        <Big value={<CountUp value={s.steps} />} unit={t('steps of {goal}', { goal: num(data.goals.steps) })} />
        <View style={{ height: 8, borderRadius: 4, backgroundColor: C.track, marginVertical: 10, overflow: 'hidden' }}>
          <View style={{ height: 8, backgroundColor: C.steps, borderRadius: 4, width: `${Math.min(100, 100 * s.steps / Math.max(1, data.goals.steps))}%` }} />
        </View>
        <Text style={S.dim}>{num(s.kcal)} kcal · {km(s.distanceM)}{s.activeMin ? ` · ${num(s.activeMin)} ${t('min of movement')}` : ''}</Text>
        {d?.steps.some(Boolean) ? <Bars values={d.steps} color={C.steps} height={70} unit={t('steps')} label={t('Steps per half-hour')} /> : null}
      </Card>
    ),
    sleep: (
      <Card onPress={go('/sleep')} label={t('Sleep')}>
        <Kicker chevron>{t('Sleep')}</Kicker>
        {night && m ? (
          <>
            <View style={[S.between, { flexWrap: 'wrap' }]}><Big value={hm(m.asleep)} />{score ? <View style={{ alignItems: 'flex-end' }}><Big value={score.score} /><Text style={S.dim}>{t(SCORE_LABEL[score.label])}</Text></View> : null}</View>
            <Text style={S.dim}>{clock(night.start)} – {clock(night.end)}{napMin ? ` · ${t('naps')} ${hm(napMin)}` : ''}</Text>
            <Shares parts={[
              { label: t('Deep'), value: m.deep, color: C.deep, text: hm(m.deep) }, { label: t('Light'), value: m.light, color: C.light, text: hm(m.light) },
              { label: 'REM', value: m.rem, color: C.rem, text: hm(m.rem) }, { label: t('Awake'), value: m.awake, color: C.awake, text: hm(m.awake) },
            ]} />
          </>
        ) : <Text style={S.dim}>{napMin ? `${t('Only naps')}: ${hm(napMin)}` : day < today ? t('The band has no sleep for this night') : t('Sleep shows after you wake up and the band is read')}</Text>}
      </Card>
    ),
    values: (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {(([
          s.hr ? ['hr', t('Heart rate'), C.hr, String(s.hr.last), 'bpm', `${s.hr.min}–${s.hr.max}${s.restingHr ? ` · ${t('resting')} ${s.restingHr}` : ''}`, <Line key="c" values={d!.hr} color={C.hr} height={64} axis={false} unit="bpm" label={t('Heart rate during the day')} />] : null,
          s.hrv ? ['hrv', 'HRV', C.hrv, String(s.hrv.avg), 'ms', `${t('day average')} · ${s.hrv.min}–${s.hrv.max}`, <Line key="c" values={d!.hrv} color={C.hrv} height={64} axis={false} unit="ms" label="HRV" />] : null,
          s.spo2 ? ['spo2', t('Blood oxygen'), C.spo2, String(s.spo2.avg), '%', `${t('lowest')} ${s.spo2.min} %`, <Line key="c" values={d!.spo2} color={C.spo2} height={64} min={88} max={100} axis={false} unit="%" label={t('Blood oxygen')} />] : null,
          s.stress ? ['stress', t('Stress'), C.stress, String(s.stress.avg), '', `${t(STRESS_LABEL[stressLevel(s.stress.avg)])} · ${t('highest')} ${s.stress.max}`, <Bars key="c" values={halfHours(d!.stress)} color={C.stress} height={64} max={100} axis={false} label={t('Stress')} />]
            : stressSpots.length ? ['stress', t('Stress'), C.stress, String(stressSpots[stressSpots.length - 1].value), '', `${t(STRESS_LABEL[stressLevel(stressSpots[stressSpots.length - 1].value)])} · ${t('measured')} ${clock(stressSpots[stressSpots.length - 1].at)}`, null] : null,
          s.strength ? ['strength', t('Body energy'), C.strength, String(Math.round(s.strength.last)), '%', `${t('highest')} ${Math.round(s.strength.max)} %`, <Line key="c" values={d!.strength} color={C.strength} height={64} min={0} max={100} axis={false} unit="%" label={t('Body energy')} />] : null,
          s.temp ? ['temp', t('Skin temperature'), C.temp, s.temp.avg.toLocaleString(LOCALE), '°C', temp ? `${signed(temp.deviation)} °C ${t('against usual')}` : t('at night'), <Line key="c" values={d!.temp} color={C.temp} height={64} axis={false} decimals={1} unit="°C" label={t('Skin temperature')} />] : null,
        ] as (Tile | null)[]).filter((x): x is Tile => x !== null && !hiddenTiles.includes(x[0]))).map(([kind, title, color, value, unit, sub, chart]) => (
          <Card key={kind} style={{ flexGrow: 1, flexBasis: '40%', marginVertical: 0 }} label={title} onPress={() => router.push({ pathname: '/metric/[kind]', params: { kind, d: day } })}>
            <Kicker chevron>{title}</Kicker>
            <Big value={value} unit={unit} />
            <Text style={S.dim}>{sub}</Text>
            {chart}
          </Card>
        ))}
      </View>
    ),
    trends: (
      <Card onPress={() => router.push('/trends')} label={t('Trends')}>
        <Kicker chevron>{t('Trends')}</Kicker>
        {notes.length ? notes.map((n) => (
          <View key={n.id} style={[S.row, { alignItems: 'flex-start', marginTop: 8 }]}>
            <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: n.tone === 'warn' ? C.warn : n.tone === 'good' ? C.ok : C.faint }} />
            <Text style={[S.text, { flex: 1 }]}>{t(n.text, n.vars)}</Text>
          </View>
        )) : <Text style={[S.dim, { marginTop: 6 }]}>{t('Sleep, resting heart rate, HRV, steps and temperature over 7, 30 and 90 days.')}</Text>}
      </Card>
    ),
    ai: <AiCard />,
    relax: <RelaxCard />,
    workouts: (
      <Card onPress={() => router.push('/workouts')} label={t('Workouts')}>
        <Kicker chevron>{t('Workouts')}</Kicker>
        {workouts.length ? workouts.map((w) => (
          <View key={w.start} style={[S.between, { marginTop: 6 }]}><Text style={S.text}>{sport(w.type)}</Text><Text style={S.dim}>{clock(w.start)} · {Math.round(w.seconds / 60)} min · {num(w.kcal)} kcal</Text></View>
        )) : <Text style={S.dim}>{t('No workout this day')}</Text>}
      </Card>
    ),
    journal: <JournalCard data={data} day={day} />,
  };

  return (
    <Screen tabs title="MOOP" head={<Text style={[S.h1, { flexShrink: 1 }]} numberOfLines={1} accessibilityRole="header">{title}</Text>}
      right={isToday ? <ConnectionPill /> : <TodayPill onPress={() => setDay(today)} />} onRefresh={refreshBand} onSwipe={(to) => setDay((d) => stepDay(d, to))}>
      <Text style={[S.dim, { marginTop: -4, marginBottom: 10 }]} numberOfLines={2}>{isToday ? [
        new Date(`${today}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }),
        hasBand ? `${conn === 'on' ? '' : `${t('Band not connected')} · `}${t('read')} ${ago(data.band.lastSync, minuteNow)}` : null,
        hasBand && data.band.battery !== undefined ? `${t('battery')} ${Math.min(100, data.band.battery)} %` : null,
      ].filter(Boolean).join(' · ') : dayDate.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })}</Text>
      <WeekStrip data={data} day={day} onChange={setDay} />
      {!hasBand && Object.keys(data.days).length === 0 ? (
        <Card>
          <Text style={S.h2}>{t('Getting started')}</Text>
          <Step n={1} title={t('Stop the vendor\'s app')} text={t('The band\'s own app (Da Halo for the WOWME Vital, or the app of your band\'s brand) holds the band, and then nothing else can reach it. On Android: Settings → Apps → that app → Force stop. That only closes it; nothing is deleted.')} />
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
      {hasBand || Object.keys(data.days).length ? <GestureTip /> : null}
      <BatteryCard data={data} demo={demo} />
      <FirmwareCard data={data} />
      <Card onPress={() => router.push({ pathname: '/day', params: { d: day } })} label={t('The day in detail')}>
        <View style={sideBySide ? [S.row, { gap: 20 }] : undefined}>
          <Rings size={sideBySide ? 176 : 220} items={[
            { value: rec ? rec.score / 100 : null, color: recColor, label: t('Recovery') },
            { value: score ? score.score / 100 : null, color: C.violet, label: t('Sleep') },
            { value: strain ? strain.score / (target ?? 100) : null, color: C.coral, label: t('Strain') },
          ]}>
            {rec && sideBySide ? (
              <>
                <CountUp style={[S.big, { fontSize: 40, fontWeight: '700' }]} value={rec.score} />
                <Text style={[S.dim, { maxWidth: 88 }]} numberOfLines={1} adjustsFontSizeToFit>{t('Recovery')}</Text>
              </>
            ) : rec ? <><Text style={S.kicker}>{t('Recovery')}</Text><CountUp style={[S.big, { fontSize: 44, fontWeight: '600' }]} value={rec.score} /><Text style={[S.dim, RING_NOTE]}>{
                !isToday || target === null ? t(RECOVERY_TEXT[recoveryBand(rec.score)])
                  : centre === 'sleep' && need ? t('{t} of sleep tonight', { t: hm(need.minutes) })
                    : centre === 'strain' && strain ? t('strain {s} of {n}', { s: strain.score, n: target })
                      : t('strain up to {n} today', { n: target })}</Text></>
              : centre === 'strain' && strain ? <><Text style={S.kicker}>{t('Strain')}</Text><CountUp style={[S.big, { fontSize: 44, fontWeight: '500' }]} value={strain.score} /><Text style={[S.dim, RING_NOTE]}>{target !== null ? t('of {n} for your recovery', { n: target }) : t(STRAIN_TEXT[strain.level])}</Text></>
              : centre === 'sleep' && need ? <><Text style={S.kicker}>{t('Tonight')}</Text><Text style={[S.big, { fontSize: 32, fontWeight: '500' }]}>{hm(need.minutes)}</Text><Text style={[S.dim, RING_NOTE]}>{t('of sleep you need')}</Text></>
              : score ? <><Text style={S.kicker}>{t('Sleep')}</Text><CountUp style={[S.big, { fontSize: 44, fontWeight: '500' }]} value={score.score} /><Text style={[S.dim, RING_NOTE]}>{t(SCORE_LABEL[score.label])}</Text></>
              : <><Text style={S.kicker}>{t('Steps')}</Text><CountUp style={[S.big, { fontSize: 34, fontWeight: '500' }]} value={s.steps} /></>}
          </Rings>
          <Shares legendOnly vertical={sideBySide} parts={[
            { label: t('Recovery'), value: 1, color: recColor, text: rec ? `${rec.score} %` : '–' },
            { label: t('Sleep'), value: 1, color: C.violet, text: score ? `${score.score} / 100` : '–' },
            { label: t('Strain'), value: 1, color: C.coral, text: strain ? (target !== null ? `${strain.score} / ${target}` : String(strain.score)) : '–' },
          ]} />
        </View>
        {rec && tone ? (
          <View style={{ alignItems: 'flex-start', gap: 6, marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.line }}>
            <View style={{ borderLeftWidth: 3, paddingLeft: 8, borderLeftColor: C[tone] }}>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{t(RECOVERY_CHIP[recoveryBand(rec.score)])}</Text>
            </View>
            <Text style={[S.dim, { fontSize: 14, lineHeight: 20 }]}>{advice ? t(advice) : t(RECOVERY_TEXT[recoveryBand(rec.score)])}</Text>
          </View>
        ) : null}
        {!rec ? <Text style={[S.dim, { marginTop: 8 }]}>{t(RECOVERY_MISSING[recoveryMissing(data, day) ?? 'history'])}</Text> : null}
        <View style={[S.between, { marginTop: 10 }]}>
          <Text style={[S.dim, { flex: 1 }]} numberOfLines={2}>{need ? t('Tonight you need about {t} of sleep.', { t: hm(need.minutes) }) : ''}</Text>
          <Text style={[S.dim, { color: C.pillText, fontWeight: '600' }]}>{t('Day in detail')} ›</Text>
        </View>
        {rec || score || s.steps ? <ShareDay day={day} recovery={rec?.score ?? null} sleepMin={m?.asleep ?? null} sleepScore={score?.score ?? null} steps={s.steps} stepsGoal={data.goals.steps} strain={strain?.score ?? null} target={target} /> : null}
      </Card>

      {order.map((id) => <Fragment key={id}>{cards[id]}</Fragment>)}
      <TextLink style={{ alignSelf: 'center', marginTop: 4 }} label={t('Edit Today')} onPress={() => router.push('/today-edit')} />

      <SupportCard data={data} demo={demo} />
    </Screen>
  );
}
