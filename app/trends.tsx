import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { HABITS, habitEffects } from '@/src/data/habits';
import { migraineLinks } from '@/src/data/migraine';
import { compare, series, TREND_METRICS, type TrendMetric } from '@/src/data/trends';
import { useData } from '@/src/state/useData';
import { Bars, Line, WeekBars } from '@/src/ui/charts';
import { LOCALE, t } from '@/src/ui/i18n';
import { Btn, Card, Kicker, Screen, Seg } from '@/src/ui/kit';
import { useToday } from '@/src/ui/clock';
import { useTheme } from '@/src/ui/theme';

// amounts (sleep, steps) as bars from zero; levels that move in a narrow band (heart rate, HRV, temperature) as a line
// `better`: which way is good ('up', 'down'), or none where the direction says nothing by itself (skin temperature)
const META: Record<TrendMetric, { title: string; unit: string; color: 'deep' | 'violet' | 'hr' | 'hrv' | 'steps' | 'temp'; decimals: number; lowerIsBetter?: boolean; line?: boolean; better?: 'up' | 'down' }> = {
  sleep: { title: 'Sleep', unit: 'h', color: 'deep', decimals: 1, better: 'up' },
  sleepScore: { title: 'Sleep score', unit: '', color: 'violet', decimals: 0, better: 'up' },
  resting: { title: 'Resting heart rate', unit: 'bpm', color: 'hr', decimals: 0, lowerIsBetter: true, line: true, better: 'down' },
  hrv: { title: 'HRV', unit: 'ms', color: 'hrv', decimals: 0, line: true, better: 'up' },
  steps: { title: 'Steps', unit: '', color: 'steps', decimals: 0, better: 'up' },
  temp: { title: 'Skin temperature', unit: '°C', color: 'temp', decimals: 1, line: true },
};
const PERIODS = [7, 30, 90] as const;

/** The last value against the period's average in words: better, worse or about the same. */
function verdict(latest: number, avg: number, meta: { unit: string; decimals: number; better?: 'up' | 'down' }) {
  const v = `${latest.toLocaleString(LOCALE, { maximumFractionDigits: meta.decimals })}${meta.unit ? ` ${meta.unit}` : ''}`;
  if (!meta.better) return t('Latest {v}', { v });
  const d = latest - avg;
  if (Math.abs(d) <= Math.max(Math.abs(avg) * 0.03, 10 ** -meta.decimals)) return t('Latest {v}: about your average', { v });
  return (d < 0) === (meta.better === 'down') ? t('Latest {v}: better than your average', { v }) : t('Latest {v}: worse than your average', { v });
}

const shortDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'numeric' });

const HABIT_LABEL = Object.fromEntries(HABITS) as Record<string, string>;
const signedNum = (n: number) => (n > 0 ? `+${n}` : String(n));

/** How the journal's habits went with the next night's sleep score and the next morning's recovery. */
function Habits({ data, today }: { data: Parameters<typeof habitEffects>[0]; today: string }) {
  const { S } = useTheme();
  const effects = habitEffects(data, today);
  const logged = Object.keys(data.tags).length;
  return (
    <Card>
      <Kicker>{t('What goes with your sleep')}</Kicker>
      {effects.length ? effects.map((e) => (
        <View key={e.habit} style={[S.between, { marginTop: 8 }]}>
          <Text style={[S.text, { flex: 1 }]}>{t(HABIT_LABEL[e.habit])}</Text>
          <Text style={S.dim}>
            {e.sleep !== null ? `${t('sleep')} ${signedNum(e.sleep)}` : ''}{e.sleep !== null && e.recovery !== null ? ' · ' : ''}{e.recovery !== null ? `${t('recovery')} ${signedNum(e.recovery)}` : ''}
          </Text>
        </View>
      )) : <Text style={[S.dim, { marginTop: 6 }]}>{logged ? t('Not enough days yet: each habit needs at least 3 logged days with it and 3 without.') : t('Tick your habits in the Journal on Today. After a few weeks this shows how they go with your sleep and recovery.')}</Text>}
      {effects.length ? <Text style={[S.dim, { marginTop: 8, fontSize: 11 }]}>{t('The night after days with the habit against logged days without it. A pattern, not proof of a cause.')}</Text> : null}
    </Card>
  );
}

/** Migraines of the last 90 days and what went before them; only once one is logged. */
function Migraine({ data, today }: { data: Parameters<typeof migraineLinks>[0]; today: string }) {
  const { S } = useTheme();
  const l = migraineLinks(data, today);
  if (!l.days && !Object.keys(data.migraine ?? {}).length) return null;
  const last = l.last ? new Date(`${l.last}T12:00:00`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' }) : null;
  return (
    <Card>
      <Kicker>{t('Migraine')}</Kicker>
      <Text style={[S.text, { marginTop: 6 }]}>{l.days ? t('Migraine days in the last 90: {n}, average level {a} of 3', { n: l.days, a: l.average.toLocaleString(LOCALE) }) : t('None in the last 90 days')}{last ? ` · ${t('last {d}', { d: last })}` : ''}</Text>
      {l.sleep !== null || l.recovery !== null ? (
        <Text style={[S.dim, { marginTop: 6 }]}>{t('Before a migraine, against other days:')} {[l.sleep !== null ? `${t('sleep')} ${signedNum(l.sleep)}` : null, l.recovery !== null ? `${t('recovery')} ${signedNum(l.recovery)}` : null].filter(Boolean).join(' · ')}</Text>
      ) : null}
      {l.habits.map((h) => (
        <View key={h.habit} style={[S.between, { marginTop: 8 }]}>
          <Text style={[S.text, { flex: 1 }]}>{t(HABIT_LABEL[h.habit])}</Text>
          <Text style={S.dim}>{t('the day before: {a} % against {b} %', { a: h.withPct, b: h.withoutPct })}</Text>
        </View>
      ))}
      <Text style={[S.dim, { marginTop: 8, fontSize: 11 }]}>{l.days >= 3 ? t('A pattern, not proof of a cause. Habits count only from days with the journal filled in the day before.') : t('After at least 3 migraine days this shows what went before them: sleep, recovery and the habits of the day before.')}</Text>
    </Card>
  );
}

/** Each metric over the last 7, 30 or 90 days, with its average against the period before. */
export default function Trends() {
  const { C, S } = useTheme();
  const data = useData();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const end = useToday();
  const fmt = (v: number, decimals: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: decimals });
  return (
    <Screen title={t('Trends')} back>
      <Seg label={t('Period')} value={days} options={PERIODS.map((p) => ({ value: p, label: t('{n} days', { n: p }) }))} onChange={setDays} />
      {TREND_METRICS.map((m) => {
        const meta = META[m];
        const s = series(data, m, end, days);
        if (!s.some((x) => x.value !== null)) return null;
        const { now, before } = compare(data, m, end, days);
        const latest = [...s].reverse().find((x) => x.value !== null)?.value ?? null;
        const diff = now !== null && before !== null ? now - before : null;
        const better = diff === null || Math.abs(diff) < 10 ** -meta.decimals ? null : (diff > 0) !== !!meta.lowerIsBetter;
        const have = s.filter((x) => x.value !== null).length;
        return (
          <Card key={m}>
            <Kicker>{t(meta.title)}</Kicker>
            <View style={[S.row, { alignItems: 'baseline', marginTop: 4 }]}>
              <Text style={S.big}>{now !== null ? fmt(now, meta.decimals) : '–'}</Text>
              <Text style={S.unit}>{meta.unit} · {t('average')}</Text>
            </View>
            {latest !== null && now !== null ? <Text style={[S.text, { marginTop: 4 }]}>{verdict(latest, now, meta)}</Text> : null}
            {meta.better ? <Text style={S.dim}>{meta.better === 'down' ? t('Lower is better.') : t('Higher is better.')}</Text> : null}
            {diff !== null ? (
              <Text style={[S.dim, better !== null && { color: better ? C.ok : C.warn }]}>
                {`${diff > 0 ? '+' : ''}${fmt(diff, meta.decimals)} ${meta.unit} ${t('against the {n} days before', { n: days })}`}
              </Text>
            ) : null}
            {have < days ? <Text style={S.dim}>{t('{n} of {days} days have data so far', { n: have, days })}</Text> : null}
            {meta.line
              ? <Line values={s.map((x) => x.value ?? 0)} color={C[meta.color]} height={70} axis={false} decimals={meta.decimals} unit={meta.unit} slots={(i) => shortDate(s[i].key)} label={t(meta.title)} />
              : days === 7
              ? <WeekBars items={s.map((x) => ({ key: x.key, value: x.value ?? 0 }))} color={C[meta.color]} unit={meta.unit} label={t(meta.title)} />
              : <Bars values={s.map((x) => x.value ?? 0)} color={C[meta.color]} height={70} axis={false} unit={meta.unit} slots={(i) => shortDate(s[i].key)} label={t(meta.title)} />}
          </Card>
        );
      })}
      <Habits data={data} today={end} />
      <Migraine data={data} today={end} />
      <Btn label={t('Report of the week from the AI')} style={{ marginTop: 6 }} onPress={() => router.push({ pathname: '/ai', params: { task: 'week' } })} />
      <Text style={[S.dim, { marginTop: 8 }]}>{t('Computed on this device from what the band stored. Days without data are left out of the averages.')}</Text>
    </Screen>
  );
}
