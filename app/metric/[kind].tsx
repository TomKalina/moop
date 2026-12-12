// One value in detail: the day's chart and numbers, a week, a measurement now, the single measurements, the all-day setting.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { measure, setTiming, stopMeasure, useApp } from '@/src/state/store';
import type { SpotKind, TimingKind } from '@/src/crp/extra';
import { addDays, dayKey } from '@/src/data/model';
import { halfHours, hrZones, stats, stressShares, summarize, tempDeviation } from '@/src/data/scores';
import { Bars, Line, Shares, WeekBars } from '@/src/ui/charts';
import { LOCALE, t } from '@/src/ui/i18n';
import { Btn, Card, dateTime, DayNav, Screen, Seg, signed, Stat, useTick, stepDay } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

type Kind = 'hr' | 'hrv' | 'spo2' | 'stress' | 'strength' | 'temp';
const META: Record<Kind, { title: string; unit: string; spot?: SpotKind; timing?: TimingKind; min?: number; max?: number; about: string }> = {
  hr: { title: 'Heart rate', unit: 'bpm', spot: 'hr', timing: 'hr', about: 'The band measures heart rate by itself at the set interval.' },
  hrv: { title: 'HRV', unit: 'ms', spot: 'hrv', timing: 'hrv', about: 'Heart rate variability is how much the time between heartbeats varies. A higher value usually means better recovery. Compare it only with your own earlier values.' },
  spo2: { title: 'Blood oxygen', unit: '%', spot: 'spo2', timing: 'spo2', min: 88, max: 100, about: 'Blood oxygen saturation (SpO2). The band is not a medical device; the values are approximate.' },
  stress: { title: 'Stress', unit: '', spot: 'stress', timing: 'stress', min: 0, max: 100, about: 'The band estimates stress from heart rate and HRV on a scale of 1–99: up to 30 relaxed, up to 60 normal, up to 80 raised, above 80 high.' },
  strength: { title: 'Body energy', unit: '%', min: 0, max: 100, about: 'An estimate of your energy reserve computed by the band: sleep refills it, strain and stress drain it.' },
  temp: { title: 'Skin temperature', unit: '°C', spot: 'temp', about: 'Skin temperature at the wrist, measured at night. It is lower than body temperature and changes with the surroundings, so the difference from your usual value says more than the number itself.' },
};
const INTERVALS = [5, 10, 15, 20, 25, 30, 60];

function MeasureBox({ kind, unit }: { kind: SpotKind; unit: string }) {
  const m = useApp((s) => s.measure);
  const conn = useApp((s) => s.conn);
  const mine = m?.kind === kind ? m : null;
  useTick(1000, !!mine && !mine.value && !mine.failed);
  const seconds = mine ? Math.round((Date.now() - mine.startedAt) / 1000) : 0;
  const timedOut = !!mine && !mine.value && seconds > 90;
  if (!mine) return <Btn primary label={t('Measure now')} disabled={conn !== 'on' || !!m} onPress={() => void measure(kind)} />;
  return (
    <View style={{ alignItems: 'center', paddingVertical: 12, gap: 8 }} accessibilityLiveRegion="polite">
      {mine.value ? <Text style={[S.big, { fontSize: 44 }]}>{mine.value}{mine.value2 ? `/${mine.value2}` : ''} <Text style={S.unit}>{unit}</Text></Text>
        : mine.failed || timedOut ? <Text style={S.text}>{t('The measurement failed. Keep the band on your wrist and your hand still.')}</Text>
        : <><Text style={[S.big, { fontSize: 44 }]}>{seconds} s</Text><Text style={S.dim}>{t('Measuring. Keep your hand still.')}</Text></>}
      <Btn label={mine.value || mine.failed || timedOut ? t('Done') : t('Cancel')} onPress={() => void stopMeasure()} />
    </View>
  );
}

function TimingBox({ kind }: { kind: TimingKind }) {
  const n = useApp((s) => s.data.band.timing[kind]);
  const spo2Mode = useApp((s) => s.data.band.spo2Mode);
  const off = useApp((s) => s.conn) !== 'on';
  if (n === undefined) return <Text style={S.dim}>{kind === 'stress' ? t('This band measures stress only on request.') : t('The all-day setting shows after the band is read.')}</Text>;
  if (kind === 'hr' && n === 255) return <Text style={S.dim}>{t('This band measures heart rate continuously; there is no interval to set.')}</Text>;
  if (kind === 'spo2' || kind === 'stress') {
    return (
      <>
        <Seg label={t('All-day measuring')} value={n > 0 ? 1 : 0} options={[{ value: 1, label: t('On') }, { value: 0, label: t('Off') }]} onChange={(v) => { if (!off) void setTiming(kind, v ? 12 : 0); }} />
        <Text style={[S.dim, { marginTop: 6 }]}>{off ? `${t('Can be changed only with the band connected.')} ` : ''}{n > 0 && n < 255 ? `${t('The band measures every {n} min', { n: n * 5 })}${kind === 'spo2' && spo2Mode === 1 ? `, ${t('only in sleep')}` : ''}.` : ''}</Text>
      </>
    );
  }
  return (
    <>
      <Seg label={t('All-day measuring')} value={n * 5} options={[...INTERVALS.map((v) => ({ value: v, label: `${v} min` })), { value: 0, label: t('Off') }]} onChange={(v) => { if (!off) void setTiming(kind, v / 5); }} />
      <Text style={[S.dim, { marginTop: 6 }]}>{off ? `${t('Can be changed only with the band connected.')} ` : ''}{t('A shorter interval drains the battery faster.')}</Text>
    </>
  );
}

export default function Metric() {
  const p = useLocalSearchParams<{ kind?: string; d?: string }>();
  const kind = (p.kind && p.kind in META ? p.kind : 'hr') as Kind;
  // whole numbers everywhere; skin temperature keeps one decimal, where a tenth of a degree matters
  const decimals = kind === 'temp' ? 1 : 0;
  const round = (v: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: decimals });
  const meta = META[kind];
  const data = useApp((s) => s.data);
  const today = dayKey(Date.now());
  const [day, setDay] = useState(p.d ?? today);
  const d = data.days[day];
  const values = d?.[kind] ?? [];
  const st = stats(values);
  const age = new Date().getFullYear() - data.profile.birthYear;
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((key) => ({ key, value: stats(data.days[key]?.[kind] ?? [])?.avg ?? 0 }));
  const spots = meta.spot ? data.spots.filter((s) => s.kind === meta.spot).slice(-30).reverse() : [];
  const sum = summarize(data, d, today);
  const dev = kind === 'temp' ? tempDeviation(data, day) : null;
  const sh = stressShares(values);

  return (
    <Screen title={t(meta.title)} back onSwipe={(to) => setDay((d) => stepDay(d, to))}>
      <DayNav day={day} onChange={setDay} />
      <Card>
        {st ? (
          <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Stat label={t('Average')} value={`${round(st.avg)} ${meta.unit}`} />
              <Stat label={t('Lowest')} value={`${round(st.min)} ${meta.unit}`} />
              <Stat label={t('Highest')} value={`${round(st.max)} ${meta.unit}`} />
            </View>
            <View style={{ marginTop: 12 }}>
              {kind === 'stress' ? <Bars values={halfHours(values)} color={C[kind]} max={100} label={t(meta.title)} /> : <Line values={values} color={C[kind]} min={meta.min} max={meta.max} decimals={decimals} label={t(meta.title)} />}
            </View>
            {kind === 'temp' ? <Text style={S.dim}>{dev ? `${t('Against your usual value')}: ${signed(dev.deviation)} °C (${t('average of {n} earlier days', { n: dev.baseDays })})` : t('The comparison with your usual value shows once there is data for at least 3 earlier days.')}</Text> : null}
            {kind === 'hr' && sum.restingHr ? <Text style={S.dim}>{t('Resting heart rate')}: {sum.restingHr} bpm{d?.restingHr ? '' : ` (${t('estimate from the night')})`}</Text> : null}
          </>
        ) : <Text style={S.dim}>{t('No data for this day.')}</Text>}
      </Card>
      {kind === 'hr' && st ? (
        <Card>
          <Text style={S.h2}>{t('Heart rate zones')}</Text>
          <Text style={S.dim}>{t('By the maximum heart rate 220 − age = {max}. One reading counts as 5 minutes.', { max: 220 - age })}</Text>
          {!data.managed ? <Text style={[S.dim, { color: C.warn }]}>{t('The zones use the default age {age} until you fill in your profile (Me → Profile).', { age })}</Text> : null}
          <Shares parts={hrZones(values, age).map((v, i) => ({ label: t(['Light', 'Fat burn', 'Aerobic', 'Anaerobic', 'Maximum'][i]), value: v, color: C.zones[i], text: `${v} min` }))} />
        </Card>
      ) : null}
      {kind === 'stress' && st ? (
        <Card>
          <Text style={S.h2}>{t('The day by level')}</Text>
          <Shares parts={[{ label: t('relaxed'), value: sh.relaxed, color: C.teal }, { label: t('normal'), value: sh.normal, color: C.light }, { label: t('raised'), value: sh.medium, color: C.gold }, { label: t('high'), value: sh.high, color: C.coral }]} />
        </Card>
      ) : null}
      <Card><Text style={S.h2}>{t('Last 7 days')}</Text><WeekBars items={week} color={C[kind]} label={t('Last 7 days')} /></Card>
      {meta.spot ? (
        <Card>
          <Text style={S.h2}>{t('Single measurement')}</Text>
          <MeasureBox kind={meta.spot} unit={meta.unit} />
          {spots.map((s) => <View key={s.at} style={[S.between, { paddingVertical: 4 }]}><Text style={S.dim}>{dateTime(s.at)}</Text><Text style={[S.text, { fontWeight: '700' }]}>{s.value} {meta.unit}</Text></View>)}
        </Card>
      ) : null}
      {meta.timing ? <Card><Text style={S.h2}>{t('All-day measuring')}</Text><TimingBox kind={meta.timing} /></Card> : null}
      <Text style={S.dim}>{t(meta.about)}</Text>
    </Screen>
  );
}
