// Charts in react-native-svg, the same on the phone and on the web: bars per half-hour, a line of 5-minute values, the night's
// stages, the three rings of the day, a week of bars.
import { memo, type ReactNode, useEffect } from 'react';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle, G, Line as SvgLine, Path, Rect, Text as SvgText } from 'react-native-svg';

import { stageRuns } from '../data/scores.ts';
import { LOCALE } from './i18n.ts';
import { C } from './theme.ts';

const W = 320;
// SVG text falls back to a serif face in the browser; give it the same font as the rest of the page
const FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' : undefined;
const HOURS = [0, 6, 12, 18, 24];
const Axis = ({ y }: { y: number }) => (
  <>{HOURS.map((h) => <SvgText key={h} x={(h / 24) * W} y={y} fontSize={10} fontFamily={FONT} fill={C.faint} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>{`${h}:00`}</SvgText>)}</>
);
const box = (h: number) => ({ width: '100%' as const, aspectRatio: W / h });

function BarsView({ values, color, height = 110, max, label, axis = true }: { values: readonly number[]; color: string; height?: number; max?: number; label: string; axis?: boolean }) {
  const top = Math.max(max ?? 0, ...values, 1);
  const bw = W / values.length;
  const H = axis ? height - 16 : height - 2;
  return (
    <View style={box(height)} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${height}`}>
        <SvgLine x1={0} x2={W} y1={H} y2={H} stroke={C.line} />
        {values.map((v, i) => (v > 0 ? <Rect key={i} x={i * bw + bw * 0.15} width={bw * 0.7} y={H - (v / top) * (H - 4)} height={(v / top) * (H - 4)} rx={1.5} fill={color} /> : null))}
        {axis ? <Axis y={height - 3} /> : null}
      </Svg>
    </View>
  );
}

function LineView({ values, color, height = 120, min, max, label, axis = true, decimals = 0 }: { values: readonly number[]; color: string; height?: number; min?: number; max?: number; label: string; axis?: boolean; decimals?: number }) {
  const real = values.filter((v) => v > 0);
  const lo = Math.min(min ?? Infinity, ...real);
  const hi = Math.max(max ?? -Infinity, ...real);
  const H = height - 16;
  const span = hi - lo || 1;
  // with the axis, the line keeps clear of the highest and lowest value printed at its left edge
  const y = (v: number) => (axis ? 16 + (1 - (v - lo) / span) * (H - 30) : 6 + (1 - (v - lo) / span) * (H - 12));
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * W;
  let d = '';
  let gap = 99;
  const dots: [number, number][] = [];
  let run = 0;
  values.forEach((v, i) => {
    if (v > 0) {
      // readings an hour apart or closer are joined
      const start = gap > 12 || !d;
      if (start && run === 1) dots.push([x(i - gap), y(values[i - gap])]);
      d += `${start ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      run = start ? 1 : run + 1;
      gap = 0;
    }
    gap++;
  });
  if (run === 1 && real.length) { const i = values.length - gap; dots.push([x(i), y(values[i])]); }
  return (
    <View style={box(height)} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${height}`}>
        <SvgLine x1={0} x2={W} y1={H} y2={H} stroke={C.line} />
        {real.length && axis ? <><SvgText x={0} y={10} fontSize={10} fontFamily={FONT} fill={C.faint}>{hi.toLocaleString(LOCALE, { maximumFractionDigits: decimals })}</SvgText><SvgText x={0} y={H - 3} fontSize={10} fontFamily={FONT} fill={C.faint}>{lo.toLocaleString(LOCALE, { maximumFractionDigits: decimals })}</SvgText></> : null}
        {d ? <Path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {dots.map(([px, py], i) => <Circle key={i} cx={px} cy={py} r={2} fill={color} />)}
        {axis ? <Axis y={height - 3} /> : null}
      </Svg>
    </View>
  );
}

const STAGE_ROW: Record<string, number> = { a: 0, r: 1, l: 2, d: 3 };
const stageColor = (s: string) => ({ a: C.awake, r: C.rem, l: C.light, d: C.deep })[s];

function HypnogramView({ start, stages, label }: { start: number; stages: string; label: string }) {
  const total = Math.max(1, stages.length);
  const rowH = 22;
  let at = 0;
  const fmt = (ms: number) => new Date(ms).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  const h = rowH * 4 + 18;
  return (
    <View style={box(h)} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${h}`}>
        {stageRuns(stages).map(([s, n], i) => {
          const px = (at / total) * W;
          at += n;
          return <Rect key={i} x={px} width={Math.max(0.6, (n / total) * W)} y={STAGE_ROW[s] * rowH + 3} height={rowH - 5} rx={2} fill={stageColor(s)} />;
        })}
        <SvgText x={0} y={h - 4} fontSize={10} fontFamily={FONT} fill={C.faint}>{fmt(start)}</SvgText>
        <SvgText x={W} y={h - 4} fontSize={10} fontFamily={FONT} fill={C.faint} textAnchor="end">{fmt(start + total * 60_000)}</SvgText>
      </Svg>
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** One ring's filled part; it grows to its share when shown and moves when the value changes. */
function Arc({ c, r, w, len, share, color }: { c: number; r: number; w: number; len: number; share: number; color: string }) {
  const shown = useSharedValue(0);
  useEffect(() => { shown.value = withTiming(share, { duration: 900, easing: Easing.out(Easing.cubic) }); }, [share, shown]);
  const props = useAnimatedProps(() => ({ strokeDasharray: [len * shown.value, len] }));
  return <AnimatedCircle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" rotation={-90} origin={`${c}, ${c}`} animatedProps={props} />;
}

/** Concentric rings from the outside in, each filled to its share (0..1). */
export function Rings({ items, size = 220, children }: { items: { value: number | null; color: string; label: string }[]; size?: number; children?: ReactNode }) {
  const w = 12;
  const gap = 4;
  const c = 110;
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }} accessible accessibilityRole="image"
      accessibilityLabel={items.map((i) => `${i.label} ${i.value === null ? '–' : `${Math.round(i.value * 100)} %`}`).join(', ')}>
      <Svg width={size} height={size} viewBox="0 0 220 220" style={{ position: 'absolute' }}>
        {items.map((it, i) => {
          const r = c - w / 2 - i * (w + gap);
          const len = 2 * Math.PI * r;
          const share = Math.max(0, Math.min(1, it.value ?? 0));
          return (
            <G key={it.label}>
              <Circle cx={c} cy={c} r={r} fill="none" stroke={C.track} strokeWidth={w} />
              {share > 0 ? <Arc c={c} r={r} w={w} len={len} share={share} color={it.color} /> : null}
            </G>
          );
        })}
      </Svg>
      <View style={{ alignItems: 'center' }}>{children}</View>
    </View>
  );
}

export function WeekBars({ items, color, label }: { items: { key: string; value: number }[]; color: string; label: string }) {
  const top = Math.max(...items.map((i) => i.value), 1);
  const bw = W / items.length;
  const day = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'short' });
  return (
    <View style={box(110)} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} 110`}>
        {items.map((it, i) => (
          <G key={it.key}>
            {it.value > 0 ? <Rect x={i * bw + bw * 0.2} width={bw * 0.6} y={78 - (it.value / top) * 64} height={(it.value / top) * 64} rx={3} fill={color} /> : null}
            <SvgText x={i * bw + bw / 2} y={78 - (it.value / top) * 64 - 3} fontSize={10} fontFamily={FONT} fill={C.faint} textAnchor="middle">{it.value > 0 ? it.value.toLocaleString(LOCALE, { maximumFractionDigits: it.value < 30 ? 1 : 0 }) : ''}</SvgText>
            <SvgText x={i * bw + bw / 2} y={94} fontSize={10} fontFamily={FONT} fill={C.faint} textAnchor="middle">{day(it.key)}</SvgText>
          </G>
        ))}
      </Svg>
    </View>
  );
}

/** A horizontal bar split by shares, with a legend. */
export function Shares({ parts, legendOnly }: { parts: { label: string; value: number; color: string; text?: string }[]; legendOnly?: boolean }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <View style={legendOnly ? { alignItems: 'center', marginTop: 8 } : undefined}>
      {legendOnly ? null : (
        <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: C.line, marginVertical: 8, gap: 2 }}>
          {parts.map((p) => (p.value > 0 ? <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} /> : null))}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {parts.map((p) => (
          <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: p.color }} />
            <Text style={{ color: C.dim, fontSize: 12 }}>{p.label} {p.text ?? `${Math.round((p.value / total) * 100)} %`}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// A chart redraws only when its own props change (a day's arrays keep their identity until that day is read again), so a
// screen that rerenders during a sync does not repaint hundreds of SVG points it already shows.
export const Bars = memo(BarsView);
export const Line = memo(LineView);
export const Hypnogram = memo(HypnogramView);
