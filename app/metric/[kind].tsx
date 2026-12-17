// One value in detail: the day's chart and numbers, a week, a measurement now, the single measurements, the all-day setting.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { measure, stopMeasure, useApp } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import type { SpotKind, TimingKind } from '@/src/crp/extra';
import { addDays } from '@/src/data/model';
import { TimingBox } from '@/src/ui/measuring';
import { halfHours, hrZones, stats, stressShares, summarize, tempDeviation } from '@/src/data/scores';
import { Bars, Line, Shares, WeekBars } from '@/src/ui/charts';
import { LOCALE, t } from '@/src/ui/i18n';
import { Btn, Card, dateTime, DayNav, Item, Screen, Seg, signed, Stat, useNow, stepDay } from '@/src/ui/kit';
import { useToday } from '@/src/ui/clock';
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

/** About how long the band takes, for the progress bar; it ends by itself when the result comes. */
const TAKES: Record<SpotKind, number> = { hr: 30, hrv: 60, spo2: 45, stress: 60, temp: 60, bp: 60 };

function MeasureBox({ kind, unit, resting }: { kind: SpotKind; unit: string; resting?: number | null }) {
  const m = useApp((s) => s.measure);
  const conn = useApp((s) => s.conn);
  const mine = m?.kind === kind ? m : null;
  const running = !!mine && !mine.value && !mine.failed;
  const now = useNow(250, running);
  const seconds = mine ? Math.max(0, Math.floor((now - mine.startedAt) / 1000)) : 0;
  const timedOut = running && seconds > 90;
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
const TREND_OF: Partial<Record<Kind, string>> = { hr: 'Resting heart rate trend', hrv: 'HRV trend', temp: 'Skin temperature trend' };

export default function Metric() {
  const p = useLocalSearchParams<{ kind?: string; d?: string }>();
  const kind = (p.kind && p.kind in META ? p.kind : 'hr') as Kind;
  // whole numbers everywhere; skin temperature keeps one decimal, where a tenth of a degree matters
  const decimals = kind === 'temp' ? 1 : 0;
  const round = (v: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: decimals });
  const meta = META[kind];
  const data = useData();
  const demo = useApp((s) => s.demo);
  const today = useToday();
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
              {kind === 'stress' ? <Bars values={halfHours(values)} color={C[kind]} max={100} label={t(meta.title)} /> : <Line values={values} color={C[kind]} min={meta.min} max={meta.max} decimals={decimals} unit={meta.unit} label={t(meta.title)} />}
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
      {TREND_OF[kind] ? <View style={S.list}><Item title={t(TREND_OF[kind]!)} sub={t('Over 7, 30 and 90 days, against your average')} first onPress={() => router.push('/trends')} /></View> : null}
      {meta.spot ? (
        <Card>
          <Text style={S.h2}>{t('Single measurement')}</Text>
          <MeasureBox kind={meta.spot} unit={meta.unit} resting={sum.restingHr} />
          {spots.map((s) => <View key={s.at} style={[S.between, { paddingVertical: 4 }]}><Text style={S.dim}>{dateTime(s.at)}</Text><Text style={[S.text, { fontWeight: '700' }]}>{s.value} {meta.unit}</Text></View>)}
        </Card>
      ) : null}
      {meta.timing ? <Card><Text style={S.h2}>{t('All-day measuring')}</Text><TimingBox kind={meta.timing} /></Card> : null}
      <Text style={S.dim}>{t(meta.about)}</Text>
    </Screen>
  );
}
