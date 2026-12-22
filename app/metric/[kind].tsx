// One value in detail: the day's chart and numbers, a week, a measurement now, the single measurements, the all-day setting.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { measure, stopMeasure, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import type { SpotKind, TimingKind } from '@/src/crp/extra';
import { isMoopFirmware } from '@/src/data/firmware';
import { addDays, type Day } from '@/src/data/model';
import { series } from '@/src/data/trends';
import { Icon } from '@/src/ui/icons';
import { TimingBox } from '@/src/ui/measuring';
import { halfHours, hrMax, hrvSlots, hrZones, stats, stressShares, summarize } from '@/src/data/scores';
import { Bars, Line, Shares, slotTime, WeekBars } from '@/src/ui/charts';
import { LOCALE, t } from '@/src/ui/i18n';
import { Btn, Card, dateTime, DayNav, Item, Screen, Seg, signed, Stat, useNow, stepDay } from '@/src/ui/kit';
import { useToday } from '@/src/ui/clock';
import { useTheme } from '@/src/ui/theme';

type Kind = 'hr' | 'hrv' | 'spo2' | 'stress' | 'strength' | 'temp';
const META: Record<Kind, { title: string; unit: string; spot?: SpotKind; timing?: TimingKind; min?: number; max?: number; about: string }> = {
  hr: { title: 'Heart rate', unit: 'bpm', spot: 'hr', timing: 'hr', about: 'The band measures heart rate by itself while you wear it.' },
  hrv: { title: 'HRV', unit: 'ms', spot: 'hrv', timing: 'hrv', about: 'Heart rate variability is how much the time between heartbeats varies. Compare the band\'s value only roughly with your own earlier values.' },
  spo2: { title: 'Blood oxygen', unit: '%', spot: 'spo2', timing: 'spo2', min: 88, max: 100, about: 'Blood oxygen saturation (SpO2). The band is not a medical device; the values are approximate.' },
  stress: { title: 'Stress', unit: '', spot: 'stress', timing: 'stress', min: 0, max: 100, about: 'The band estimates stress mostly from heart rate, so any exertion raises it too. Its values stay between about 20 and 70: up to 30 relaxed, up to 60 normal, above that raised.' },
  strength: { title: 'Body energy', unit: '%', min: 0, max: 100, about: 'An estimate of your energy reserve computed by the band: sleep refills it, strain and stress drain it.' },
  temp: { title: 'Band temperature', unit: '°C', about: 'The temperature the band reports about itself.' },
};

/** About how long the band takes, for the progress bar; it ends by itself when the result comes. */
const TAKES: Record<SpotKind, number> = { hr: 30, hrv: 60, spo2: 45, stress: 60, temp: 60, bp: 60 };

function MeasureBox({ kind, unit, resting }: { kind: SpotKind; unit: string; resting?: number | null }) {
  const { C, S } = useTheme();
  const m = useApp((s) => s.measure);
  const conn = useApp((s) => s.conn);
  const mine = m?.kind === kind ? m : null;
  const running = !!mine && !mine.value && !mine.failed;
  const now = useNow(250, running);
  const seconds = mine ? Math.max(0, Math.floor((now - mine.startedAt) / 1000)) : 0;
  const timedOut = running && seconds > 110; // MOOP firmware measures the heart rate up to 80 s when the hand moves
  if (!mine) return <Btn primary label={t('Measure now')} disabled={conn !== 'on' || !!m} onPress={() => void measure(kind)} />;
  const again = () => void stopMeasure().then(() => measure(kind));
  if (mine.value) {
    const diff = kind === 'hr' && resting ? mine.value - resting : null;
    return (
      <View style={{ alignItems: 'center', paddingVertical: 8, gap: 6 }} accessibilityLiveRegion="polite">
        <Text style={S.dim}>{t('Measured')}</Text>
        <Text style={[S.big, { fontSize: 52, fontWeight: '500' }]}>{mine.value}{mine.value2 ? `/${mine.value2}` : ''} <Text style={S.unit}>{unit}</Text></Text>
        {diff !== null ? <Text style={S.dim}>{diff === 0 ? t('the same as your resting heart rate ({r})', { r: resting! }) : t(diff > 0 ? '{n} above your resting heart rate ({r})' : '{n} below your resting heart rate ({r})', { n: Math.abs(diff), r: resting! })}</Text> : null}
        <View style={[S.row, { marginTop: 8, alignSelf: 'stretch' }]}>
          <Btn style={{ flex: 1 }} label={t('Done')} onPress={() => void stopMeasure()} />
          <Btn primary style={{ flex: 1 }} label={t('Measure again')} disabled={conn !== 'on'} onPress={again} />
        </View>
      </View>
    );
  }
  if (mine.failed || timedOut) {
    return (
      <View style={{ alignItems: 'center', paddingVertical: 8, gap: 8 }} accessibilityLiveRegion="polite">
        <Text style={[S.text, { textAlign: 'center' }]}>{t('The measurement failed. Keep the band on your wrist and your hand still.')}</Text>
        <View style={[S.row, { alignSelf: 'stretch' }]}>
          <Btn style={{ flex: 1 }} label={t('Done')} onPress={() => void stopMeasure()} />
          <Btn primary style={{ flex: 1 }} label={t('Try again')} disabled={conn !== 'on'} onPress={again} />
        </View>
      </View>
    );
  }
  // while measuring: the live heart rate when the band streams it, else the seconds; a bar of the usual length under it
  const share = Math.min(1, seconds / TAKES[kind]);
  return (
    <View style={{ alignItems: 'center', paddingVertical: 8, gap: 6 }}>
      <Text style={S.dim}>{t('Measuring. Keep your hand still.')}</Text>
      {mine.live ? <Text style={[S.big, { fontSize: 52, fontWeight: '500', color: C.hr }]}>{mine.live} <Text style={S.unit}>bpm</Text></Text>
        : <Text style={[S.big, { fontSize: 52, fontWeight: '500' }]}>{seconds} <Text style={S.unit}>s</Text></Text>}
      <View style={{ alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: C.track, overflow: 'hidden', marginTop: 4 }}>
        <View style={{ height: 6, width: `${share * 100}%`, borderRadius: 3, backgroundColor: kind === 'hr' ? C.hr : C.teal }} />
      </View>
      <Text style={S.dim}>{mine.live ? `${seconds} s · ` : ''}{share < 1 ? t('usually about {n} s', { n: TAKES[kind] }) : t('almost there')}</Text>
      <Btn style={{ marginTop: 6, alignSelf: 'stretch' }} label={t('Cancel')} onPress={() => void stopMeasure()} />
    </View>
  );
}

/** The metrics that have a trend of their own, and its name. */
const TREND_OF: Partial<Record<Kind, string>> = { hr: 'Resting heart rate trend' };
/** Values the band reports that are not what their name promises: said above the numbers, not only in the small print. */
const WARNING: Partial<Record<Kind, string>> = {
  temp: 'This is not skin or body temperature and it cannot show a fever. The band reports only values between 35.6 and 38.8 °C, and they jump by several tenths of a degree from one reading to the next.',
  hrv: 'The band computes HRV from a short stretch of heartbeats on its own scale: it reports only 25–60 ms and fills gaps with values below 30, which MOOP leaves out. It is not comparable with other devices, so MOOP does not use it for recovery.',
};
/** On MOOP firmware the same names hold what it really measured: HRV is RMSSD, the temperature its chip's at the wrist. */
const WARNING_MOOP: Partial<Record<Kind, string>> = {
  temp: 'MOOP firmware reports the temperature of the band\'s chip at your wrist, every 5 minutes while you wear it. It is not skin or body temperature and cannot show a fever; what it can show is a change against your own usual value, mostly at night.',
};

function HeartSummary({ values, readings, resting, baseline, estimated }: {
  values: number[];
  readings: NonNullable<ReturnType<typeof stats>>;
  resting: number | null;
  baseline: ReturnType<typeof stats>;
  estimated: boolean;
}) {
  const { C, S, design } = useTheme();
  const performance = design === 'performance';
  const wellness = design === 'wellness';
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 375 || fontScale > 1.15;
  const time = slotTime(values.lastIndexOf(readings.last), values.length);
  const latest = t('Latest {v}', { v: time });
  const diff = resting && baseline && baseline.count >= 3 ? resting - baseline.avg : null;
  const comparison = diff !== null && baseline ? (
    <View style={[S.between, { flexWrap: 'wrap' }]}>
      <View style={{ flexGrow: 1, flexBasis: 185, gap: 5 }}>
        <Text style={S.text}>{t('Resting heart rate')}</Text>
        <Text style={S.dim}>{t('average of {n} earlier days', { n: baseline.count })} · {baseline.avg} bpm</Text>
      </View>
      <Text style={[S.text, S.number, { fontSize: performance ? 26 : 20 }]}>{signed(diff)} bpm</Text>
    </View>
  ) : null;
  const metrics = [
    [t('Lowest'), readings.min],
    [t('Highest'), readings.max],
    [t('Resting heart rate'), resting ?? '–'],
  ] as const;
  return (
    <>
      <View style={wellness ? [S.card, { backgroundColor: C.heartBg, gap: 12 }] : { paddingHorizontal: 6, paddingVertical: 16 }}>
        {performance && time ? <Text style={S.kicker}>{latest}</Text> : null}
        <View style={S.between}>
          <View style={{ flex: 1 }}>
            <Text style={[S.big, wellness && S.display, { color: performance ? C.hr : C.text, fontSize: compact ? 44 : performance ? 88 : wellness ? 48 : 62 }]} adjustsFontSizeToFit numberOfLines={1}>
              {readings.last} <Text style={[S.unit, { fontSize: performance ? 24 : 19 }, performance && { color: C.hr, textTransform: 'uppercase' }]}>bpm</Text>
            </Text>
            {wellness && time ? <Text style={S.dim}>{latest}</Text> : null}
          </View>
          {design === 'minimal' ? (
            time ? <Text style={[S.dim, { flexShrink: 1 }]}>{latest}</Text> : null
          ) : <Icon name="sport_heart" color={C.hr} size={compact ? 38 : 54} />}
        </View>
        {wellness && diff !== null && baseline ? (
          <Text style={S.text}>
            {diff === 0 ? t('Your resting heart rate matches your average.') : t(diff > 0 ? 'Your resting heart rate is {n} bpm above your average.' : 'Your resting heart rate is {n} bpm below your average.', { n: Math.abs(diff) })}
            {' '}{t('Average')} {baseline.avg} bpm · {t('{n} days', { n: baseline.count })}
          </Text>
        ) : null}
      </View>
      <Card style={design === 'minimal' && { padding: 6, borderWidth: 0, backgroundColor: 'transparent' }}>
        <View style={[S.between, { flexWrap: 'wrap', marginBottom: 14 }]}>
          <Text style={performance ? S.kicker : S.h2}>{t('Heart rate during the day')}</Text>
          <Text style={S.dim}>{t('Average')} {readings.avg} bpm</Text>
        </View>
        <Line values={values} color={C.hr} height={180} unit="bpm" label={t('Heart rate')} />
      </Card>
      <View style={wellness ? S.card : { padding: 6, marginVertical: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
          {metrics.map(([label, value], i) => (
            <View key={label} style={{ flexGrow: 1, flexBasis: '30%', minWidth: 82, gap: 6, justifyContent: 'space-between', paddingHorizontal: 5, borderLeftColor: C.line, borderLeftWidth: i && design !== 'minimal' ? 1 : 0 }}>
              <Text style={[performance ? S.kicker : S.dim, wellness && { textAlign: 'center' }]}>{label}</Text>
              <Text style={[S.big, { fontSize: performance ? 40 : 30 }, wellness && { textAlign: 'center' }]}>{value}</Text>
            </View>
          ))}
        </View>
        {estimated ? <Text style={[S.dim, { marginTop: 10 }]}>{t('Resting heart rate')} · {t('estimate from the night')}</Text> : null}
      </View>
      {!wellness && comparison ? <View style={{ padding: 8, paddingTop: 18, borderTopColor: C.line, borderTopWidth: 1 }}>{comparison}</View> : null}
    </>
  );
}

export default function Metric() {
  const { C, S } = useTheme();
  const p = useLocalSearchParams<{ kind?: string; d?: string }>();
  const kind = (p.kind && p.kind in META ? p.kind : 'hr') as Kind;
  // whole numbers everywhere; temperature keeps one decimal
  const decimals = kind === 'temp' ? 1 : 0;
  const round = (v: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: decimals });
  const meta = META[kind];
  const data = useData();
  const warning = (isMoopFirmware(data.band.firmware) ? WARNING_MOOP : WARNING)[kind];
  const demo = useApp((s) => s.demo);
  const today = useToday();
  const [day, setDay] = useState(p.d ?? today);
  const d = data.days[day];
  const of = (day?: Day) => (kind === 'hrv' ? hrvSlots(day?.hrv ?? []) : day?.[kind] ?? []);
  const values = of(d);
  const st = stats(values);
  const age = new Date().getFullYear() - data.profile.birthYear;
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((key) => ({ key, value: stats(of(data.days[key]))?.avg ?? 0 }));
  const spots = meta.spot ? data.spots.filter((s) => s.kind === meta.spot).slice(-30).reverse() : [];
  const sum = summarize(data, d, today);
  const sh = stressShares(values);
  const trend = TREND_OF[kind];
  const trendLink = trend ? (
    <View style={S.list}><Item title={t(trend)} sub={t('Over 7, 30 and 90 days, against your average')} first onPress={() => router.push('/trends')} /></View>
  ) : null;

  return (
    <Screen title={t(meta.title)} back onSwipe={(to) => setDay((d) => stepDay(d, to))}>
      <DayNav day={day} onChange={setDay} />
      {warning ? <Card style={{ borderColor: C.warn }}><Text style={[S.text, { color: C.warn }]}>{t(warning)}</Text></Card> : null}
      {kind === 'hr' && st ? (
        <HeartSummary values={values} readings={st} resting={sum.restingHr} estimated={!!sum.restingHr && !d?.restingHr}
          baseline={stats(series(data, 'resting', addDays(day, -1), 30).map((sample) => sample.value ?? 0))} />
      ) : (
        <Card>
          {st ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Stat label={t('Average')} value={`${round(st.avg)} ${meta.unit}`} />
                <Stat label={t('Lowest')} value={`${round(st.min)} ${meta.unit}`} />
                <Stat label={t('Highest')} value={`${round(st.max)} ${meta.unit}`} />
              </View>
              <View style={{ marginTop: 12 }}>
                {kind === 'stress' ? <Bars values={halfHours(values)} color={C[kind]} max={100} label={t(meta.title)} /> : <Line values={values} color={C[kind]} min={meta.min} max={meta.max} decimals={decimals} unit={meta.unit} label={t(meta.title)} />}
              </View>
            </>
          ) : <Text style={S.dim}>{t('No data for this day.')}</Text>}
        </Card>
      )}
      {kind === 'hr' ? (
        <>
          <View style={{ marginVertical: 12 }}><MeasureBox kind="hr" unit={meta.unit} resting={sum.restingHr} /></View>
          {trendLink}
        </>
      ) : null}
      {kind === 'hr' && st ? (
        <Card>
          <Text style={S.h2}>{t('Heart rate zones')}</Text>
          <Text style={S.dim}>{t('By the maximum heart rate 208 − 0.7 × age = {max}. One reading counts as 5 minutes.', { max: hrMax(age) })}</Text>
          {!data.managed && !demo ? <Text style={[S.dim, { color: C.warn }]}>{t('The zones use the default age {age} until you fill in your profile (Me → Profile).', { age })}</Text> : null}
          <Shares parts={hrZones(values, age).map((v, i) => ({ label: t(['Light', 'Fat burn', 'Aerobic', 'Anaerobic', 'Maximum'][i]), value: v, color: C.zones[i], text: `${v} min` }))} />
        </Card>
      ) : null}
      {kind === 'stress' && st ? (
        <Card>
          <Text style={S.h2}>{t('The day by level')}</Text>
          <Shares parts={[{ label: t('relaxed'), value: sh.relaxed, color: C.teal }, { label: t('normal'), value: sh.normal, color: C.light }, { label: t('raised'), value: sh.medium, color: C.gold }, { label: t('high'), value: sh.high, color: C.coral }]} />
        </Card>
      ) : null}
      <Card><Text style={S.h2}>{t('Last 7 days')}</Text><WeekBars items={week} color={C[kind]} unit={meta.unit} decimals={decimals} label={t('Last 7 days')} /></Card>
      {kind !== 'hr' ? trendLink : null}
      {meta.spot && (kind !== 'hr' || spots.length > 0) ? (
        <Card>
          <Text style={S.h2}>{t('Single measurement')}</Text>
          {kind !== 'hr' ? <MeasureBox kind={meta.spot} unit={meta.unit} resting={sum.restingHr} /> : null}
          {spots.map((s) => <View key={s.at} style={[S.between, { paddingVertical: 4 }]}><Text style={S.dim}>{dateTime(s.at)}</Text><Text style={[S.text, { fontWeight: '700' }]}>{s.value} {meta.unit}</Text></View>)}
        </Card>
      ) : null}
      {meta.timing ? <Card><Text style={S.h2}>{t('All-day measuring')}</Text><TimingBox kind={meta.timing} /></Card> : null}
      <Text style={S.dim}>{t(meta.about)}</Text>
    </Screen>
  );
}
