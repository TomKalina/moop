import { router } from 'expo-router';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { type Recovery } from '../data/scores.ts';
import { Rings } from './charts.tsx';
import { t } from './i18n.ts';
import { Icon } from './icons.tsx';
import { Card, CountUp, hm, signed } from './kit.tsx';
import { useTheme } from './theme.ts';

const ticks = Array.from({ length: 100 }, (_, i) => {
  const angle = i * Math.PI / 50;
  const point = (r: number) => `${(140 + Math.sin(angle) * r).toFixed(2)} ${(140 - Math.cos(angle) * r).toFixed(2)}`;
  return `M${point(139)}L${point(i % 5 ? 132 : 126)}`;
});

function Dial({ value, size }: { value: number; size: number }) {
  const { C, S } = useTheme();
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 280 280" style={{ position: 'absolute' }}>
        <Path d={ticks.join('')} stroke={C.line} strokeWidth={2} fill="none" />
        <Path d={ticks.slice(0, value).join('')} stroke={C.primary} strokeWidth={2} fill="none" />
      </Svg>
      <Rings size={size * 0.84} items={[{ value: value / 100, color: C.primary, label: t('Recovery') }]}>
        <Text style={[S.kicker, { maxWidth: size * 0.6 }]} numberOfLines={1} adjustsFontSizeToFit>{t('Recovery')}</Text>
        <CountUp value={value} style={[S.big, { fontSize: size * 0.32, color: C.primary }]} />
        <Text style={S.dim}>/ 100</Text>
      </Rings>
    </View>
  );
}

type Reading = { title: string; value: string; detail: string; color: string; background: string; onPress: () => void };

function ReadingRow({ reading }: { reading: Reading }) {
  const { C, S } = useTheme();
  return (
    <Pressable onPress={reading.onPress} accessibilityRole="button"
      style={({ pressed }) => [S.row, { borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 15, opacity: pressed ? 0.65 : 1 }]}>
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={[S.text, { fontWeight: '600' }]}>{reading.title}</Text>
        <Text style={S.dim}>{reading.detail}</Text>
      </View>
      <Text style={[S.number, { color: reading.color, fontSize: 21, fontWeight: '600', maxWidth: '48%' }]}>{reading.value}</Text>
      <Icon name="next" size={18} color={C.dim} />
    </Pressable>
  );
}

function SummaryTile({ reading, heart }: { reading: Reading; heart: boolean }) {
  const { C, S, design } = useTheme();
  const soft = design === 'wellness';
  return (
    <Card onPress={reading.onPress} style={{ flexGrow: 1, flexBasis: '45%', minWidth: 145, gap: 5, marginVertical: 0, backgroundColor: soft ? reading.background : C.card }}>
      <View style={[S.between, { marginBottom: 8 }]}>
        {heart ? <Icon name="sport_heart" color={reading.color} size={24} /> : (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path d="M21 13A9 9 0 1 1 11 3A7 7 0 0 0 21 13Z" stroke={reading.color} strokeWidth={2} fill="none" strokeLinejoin="round" />
          </Svg>
        )}
        <Icon name="next" color={C.dim} size={17} />
      </View>
      <Text style={S.text}>{reading.title}</Text>
      <Text style={[S.big, { fontSize: soft ? 27 : 33, color: soft ? C.text : reading.color }]} numberOfLines={1} adjustsFontSizeToFit>{reading.value}</Text>
      <Text style={[S.dim, { marginTop: 6 }]}>{reading.detail}</Text>
    </Card>
  );
}

type SummaryProps = {
  day: string;
  recovery: Recovery;
  sleep: number | null;
  sleepScore: number | null;
  sleepDelta: number | null;
  strain: number | null;
  target: number;
  showHeart: boolean;
  recoveryLabel: string;
};

export function DaySummary({ day, recovery, sleep, sleepScore, sleepDelta, strain, target, showHeart, recoveryLabel }: SummaryProps) {
  const { design, C, S } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const minimal = design === 'minimal';
  const performance = design === 'performance';
  const size = Math.min(width - 48, performance ? 280 : 248);
  const dayDetail = () => router.push({ pathname: '/day', params: { d: day } });
  const sleepChange = sleepDelta ? t(sleepDelta > 0 ? '{n} min more sleep than usual.' : '{n} min less sleep than usual.', { n: Math.abs(sleepDelta) }) : null;
  const sleepReading: Reading = {
    title: t('Sleep'), value: sleep === null ? '–' : hm(sleep), color: C.violet, background: C.sleepBg,
    detail: performance && sleepChange ? sleepChange : sleepScore === null ? t('No night for this day.') : t('score {n}', { n: sleepScore }) + ' / 100',
    onPress: () => router.push({ pathname: '/sleep', params: { d: day } }),
  };
  const heartReading: Reading = {
    title: t('Resting heart rate'), value: `${recovery.restingHr} bpm`, color: C.hr, background: C.heartBg,
    detail: minimal ? t('usual {v}', { v: `${recovery.baseResting} bpm` }) : `${signed(recovery.restingHr - recovery.baseResting)} bpm ${t('against usual')}`,
    onPress: () => router.push({ pathname: '/metric/[kind]', params: { kind: 'hr', d: day } }),
  };
  const load: Reading = {
    title: t('Strain'), value: `${strain ?? '–'} / ${target}`, color: C.coral, background: C.card,
    detail: strain === null ? t('Day in detail') : t('{n} points to your goal', { n: Math.max(0, target - strain) }), onPress: dayDetail,
  };
  const progress = Math.min(1, (strain ?? 0) / target);
  if (minimal) return (
    <View style={{ marginHorizontal: 6, marginTop: 12 }}>
      <Pressable onPress={dayDetail} accessibilityRole="button" accessibilityLabel={t('The day in detail')} style={{ gap: 18, marginBottom: 18 }}>
        <Rings size={size} items={[
          { value: recovery.score / 100, color: C.teal, label: t('Recovery') },
          { value: sleepScore === null ? null : sleepScore / 100, color: C.violet, label: t('Sleep') },
          { value: strain === null ? null : progress, color: C.coral, label: t('Strain') },
        ]}>
          <CountUp value={recovery.score} format={(v) => `${v} %`} style={[S.big, { color: C.teal, fontSize: 43 / Math.max(1, fontScale) }]} />
          <Text style={[S.dim, { maxWidth: 126 }]} numberOfLines={1} adjustsFontSizeToFit>{t('Recovery')}</Text>
        </Rings>
        <Text style={[S.h2, { textAlign: 'center', marginBottom: 0 }]}>{sleepChange ?? recoveryLabel}</Text>
      </Pressable>
      {sleep !== null ? <ReadingRow reading={sleepReading} /> : null}
      {showHeart ? <ReadingRow reading={heartReading} /> : null}
      <ReadingRow reading={load} />
    </View>
  );
  const tiles = sleep !== null || showHeart ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {sleep !== null ? <SummaryTile reading={sleepReading} heart={false} /> : null}
      {showHeart ? <SummaryTile reading={heartReading} heart /> : null}
    </View>
  ) : null;
  const strainBar = (
    <Card onPress={dayDetail} style={{ gap: 12 }}>
      <View style={[S.between, { flexWrap: 'wrap' }]}>
        <Text style={performance ? S.kicker : S.h2}>{load.title}</Text>
        <Text style={[S.big, { fontSize: performance ? 31 : 22, color: performance ? C.primary : C.text }]}>{load.value}</Text>
      </View>
      {performance ? (
        <View style={{ flexDirection: 'row', gap: 2 }}>
          {Array.from({ length: 32 }, (_, i) => <View key={i} style={{ flex: 1, height: 14, borderRadius: 1, backgroundColor: i < Math.round(progress * 32) ? C.primary : C.track }} />)}
        </View>
      ) : (
        <View style={{ height: 10, borderRadius: 5, backgroundColor: C.track }}>
          <View style={{ height: 10, width: `${progress * 100}%`, borderRadius: 5, backgroundColor: C.primary }} />
        </View>
      )}
      <Text style={S.dim}>{load.detail}</Text>
    </Card>
  );
  if (performance) return (
    <View style={{ gap: 8, marginTop: 14 }}>
      <Pressable onPress={dayDetail} accessibilityRole="button" accessibilityLabel={t('The day in detail')}>
        <Dial size={size} value={recovery.score} />
      </Pressable>
      {strainBar}
      {tiles}
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      <Card onPress={dayDetail} style={{ backgroundColor: C.recoveryBg, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 18, paddingVertical: 28 }}>
        <Rings size={Math.min(158, width * 0.36)} items={[{ value: recovery.score / 100, label: t('Recovery'), color: C.primary }]}>
          <CountUp value={recovery.score} format={(v) => `${v} %`} style={[S.big, { fontSize: Math.min(34, width * 0.08) / Math.max(1, fontScale) }]} />
        </Rings>
        <View style={{ flexGrow: 1, flexBasis: 126, gap: 8 }}>
          <Text style={[S.display, { fontSize: 29, color: C.text }]}>{t('Recovery')}</Text>
          <Text style={S.text}>{sleepChange ?? recoveryLabel}</Text>
        </View>
      </Card>
      {tiles}
      {strainBar}
    </View>
  );
}
