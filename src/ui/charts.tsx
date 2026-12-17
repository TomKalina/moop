// Charts in react-native-svg, the same on the phone and on the web: bars per half-hour, a line of 5-minute values, the night's
// stages, the three rings of the day, a week of bars. Holding a finger on a bar, line or night chart shows the exact value.
import { memo, type ReactNode, useEffect, useId, useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line as SvgLine, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { stageRuns } from '../data/scores.ts';
import { tick } from './haptics.ts';
import { LOCALE, t } from './i18n.ts';
import { useTheme } from './theme.ts';

const W = 320;
// SVG text falls back to a serif face in the browser; give it the same font as the rest of the page
const FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' : undefined;
const HOURS = [0, 6, 12, 18, 24];
const Axis = ({ y }: { y: number }) => {
  const { C } = useTheme();
  return (
    <>{HOURS.map((h) => <SvgText key={h} x={(h / 24) * W} y={y} fontSize={11} fontFamily={FONT} fill={C.dim} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>{`${h}:00`}</SvgText>)}</>
  );
};
const box = (h: number) => ({ width: '100%' as const, aspectRatio: W / h });

/** 0 → 1 once, when a chart first shows (0.7 s, easing out); at once when the phone asks for reduced motion. */
function useEntrance() {
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (!reduced) p.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }); }, [p, reduced]);
  return p;
}

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Shows its part of a chart through a window that opens upwards (bars grow) or to the right (a line draws itself). */
function SweepWeb({ w, h, up, children }: { w: number; h: number; up?: boolean; children: ReactNode }) {
  // an id without the colons of useId, which break url(#…) in the browser
  const id = `sweep${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const p = useEntrance();
  const props = useAnimatedProps(() => (up ? { y: h * (1 - p.value), width: w, height: h * p.value } : { y: 0, width: w * p.value, height: h }));
  return (
    <>
      <Defs><ClipPath id={id}><AnimatedRect x={0} y={0} width={w} height={h} animatedProps={props} /></ClipPath></Defs>
      <G clipPath={`url(#${id})`}>{children}</G>
    </>
  );
}

/**
 * On Android and iOS a clip path does not follow its animated rectangle: the window stayed at its first frame, so a line showed
 * only its first minutes and bars stayed flat (0.5.8–0.5.17). There the chart is drawn at once; the browser keeps the sweep.
 */
const Sweep = Platform.OS === 'web' ? SweepWeb : ({ children }: { w: number; h: number; up?: boolean; children: ReactNode }) => <G>{children}</G>;

const pad2 = (n: number) => String(n).padStart(2, '0');
/** The start of a slot of a day's values: 48 half-hours or 288 five-minute slots; other lengths have no time. */
export const slotTime = (i: number, count: number) => {
  const step = count === 48 ? 30 : count === 288 ? 5 : 0;
  return step ? `${Math.floor((i * step) / 60)}:${pad2((i * step) % 60)}` : '';
};
const fmtValue = (v: number, decimals = 0) => v.toLocaleString(LOCALE, { maximumFractionDigits: decimals });

/**
 * A finger held on the chart (a quarter of a second, so scrolling and the day swipe still work) shows a line and the value
 * under it; moving the finger moves both. `describe` gives the text for the slot under the finger, or null for none.
 */
function Scrub({ count, bars, describe, pick, place, fixed, children }: {
  count: number; bars?: boolean; describe: (i: number) => string | null; children: ReactNode;
  /** For slots of unequal width: the slot at a fraction of the width, and the middle of a slot as a fraction. */
  pick?: (f: number) => number; place?: (i: number) => number;
  /** One readout for the whole chart (the rings): no line, the text centred above. */
  fixed?: boolean;
}) {
  const { C } = useTheme();
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const choose = (x: number) => {
    if (fixed) return 0;
    if (!width || count < 1) return 0;
    const f = Math.max(0, Math.min(1, x / width));
    if (pick) return pick(f);
    return bars ? Math.min(count - 1, Math.floor(f * count)) : Math.round(f * (count - 1));
  };
  // Two ways in, whichever comes first: sliding the finger sideways over the chart (an up or down move is left to the page's
  // scrolling), or holding it still for a quarter second. A thin bar (the shares) takes a finger a little above and below it.
  const follow = (g: ReturnType<typeof Gesture.Pan>) => g.hitSlop({ top: 16, bottom: 16 }).runOnJS(true)
    .onStart((e) => { tick(); setAt(choose(e.x)); })
    // a tick per slot where slots are few (bars of a week, stages); a line of 288 points would buzz all the time
    .onUpdate((e) => { const i = choose(e.x); setAt((old) => { if (old !== i && count <= 60) tick(); return i; }); })
    .onFinalize(() => setAt(null));
  const pan = Gesture.Race(
    follow(Gesture.Pan().activeOffsetX([-8, 8]).failOffsetY([-12, 12])),
    follow(Gesture.Pan().activateAfterLongPress(250)),
  );
  const text = at === null ? null : describe(at);
  const frac = at === null ? 0 : place ? place(at) : bars ? (at + 0.5) / count : at / Math.max(1, count - 1);
  const left = frac * width;
  const bubble = { backgroundColor: C.card2, color: C.text, fontSize: 12, fontWeight: '600' as const, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' as const, borderWidth: 1, borderColor: C.line };
  return (
    <GestureDetector gesture={pan}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {children}
        {at !== null && fixed && text ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }}>
            <Text style={[bubble, { textAlign: 'center' }]}>{text}</Text>
          </View>
        ) : null}
        {at !== null && !fixed ? (
          <>
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left, width: 1, backgroundColor: C.text, opacity: 0.5 }} />
            {text ? (
              <View pointerEvents="none" style={{ position: 'absolute', top: -6, left: Math.max(0, Math.min(width - 160, left - 80)), width: 160, alignItems: 'center' }}>
                <Text style={bubble} numberOfLines={1}>{text}</Text>
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    </GestureDetector>
  );
}

/** "14:30 · 92 bpm", or the slot's own label (a date in the trends) instead of the time. */
const describeSlot = (values: readonly number[], unit: string | undefined, slots: ((i: number) => string) | undefined, decimals = 0) => (i: number) => {
  const when = slots ? slots(i) : slotTime(i, values.length);
  const v = values[i];
  const value = v > 0 ? `${fmtValue(v, decimals)}${unit ? ` ${unit}` : ''}` : t('no data');
  return when ? `${when} · ${value}` : value;
};

type Scrubbing = { unit?: string; slots?: (i: number) => string };

function BarsView({ values, color, height = 110, max, label, axis = true, unit, slots }: { values: readonly number[]; color: string; height?: number; max?: number; label: string; axis?: boolean } & Scrubbing) {
  const { C } = useTheme();
  const top = Math.max(max ?? 0, ...values, 1);
  const bw = W / values.length;
  const H = axis ? height - 16 : height - 2;
  return (
    <Scrub count={values.length} bars describe={describeSlot(values, unit, slots)}>
      <View style={box(height)} accessible accessibilityRole="image" accessibilityLabel={label}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${height}`}>
          <SvgLine x1={0} x2={W} y1={H} y2={H} stroke={C.line} />
          <Sweep w={W} h={H} up>{values.map((v, i) => (v > 0 ? <Rect key={i} x={i * bw + bw * 0.15} width={bw * 0.7} y={H - (v / top) * (H - 4)} height={(v / top) * (H - 4)} rx={1.5} fill={color} /> : null))}</Sweep>
          {axis ? <Axis y={height - 3} /> : null}
        </Svg>
      </View>
    </Scrub>
  );
}

function LineView({ values, color, height = 120, min, max, label, axis = true, decimals = 0, unit, slots }: { values: readonly number[]; color: string; height?: number; min?: number; max?: number; label: string; axis?: boolean; decimals?: number } & Scrubbing) {
  const { C, design } = useTheme();
  const detailed = axis && height >= 160;
  const real = values.filter((v) => v > 0);
  const lo = Math.min(min ?? Infinity, ...real);
  const hi = Math.max(max ?? -Infinity, ...real);
  const H = height - 16;
  const span = hi - lo || 1;
  // with the axis, the line keeps clear of the highest and lowest value printed at its left edge
  const y = (v: number) => (axis ? 16 + (1 - (v - lo) / span) * (H - 30) : 6 + (1 - (v - lo) / span) * (H - 12));
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * W;
  let d = '';
  let area = '';
  let first = 0;
  let gap = 99;
  const dots: [number, number][] = [];
  let run = 0;
  values.forEach((v, i) => {
    if (v > 0) {
      // readings an hour apart or closer are joined
      const start = gap > 12 || !d;
      if (start && run === 1) dots.push([x(i - gap), y(values[i - gap])]);
      const point = `${start ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      if (detailed) {
        if (start && d) area += ` L${x(i - gap)} ${H} L${first} ${H} Z`;
        if (start) first = x(i);
        area += point;
      }
      d += point;
      run = start ? 1 : run + 1;
      gap = 0;
    }
    gap++;
  });
  if (run === 1 && real.length) { const i = values.length - gap; dots.push([x(i), y(values[i])]); }
  const lastIndex = values.length - gap;
  if (area) area += ` L${x(lastIndex)} ${H} L${first} ${H} Z`;
  const gaps: [number, number][] = [];
  for (let i = 0, last = -1; i < values.length; i++) {
    if (values[i] > 0) { if (last >= 0 && i - last > 12) gaps.push([last, i]); last = i; }
  }
  return (
    <Scrub count={values.length} describe={describeSlot(values, unit, slots, decimals)}>
    <View style={box(height)} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${height}`}>
        <SvgLine x1={0} x2={W} y1={H} y2={H} stroke={C.line} />
        {detailed ? [0, 1, 2, 3].map((n) => <SvgLine key={n} x1={0} x2={W} y1={16 + n * (H - 30) / 4} y2={16 + n * (H - 30) / 4} stroke={C.line} />) : null}
        {real.length && axis ? <><SvgText x={0} y={11} fontSize={11} fontFamily={FONT} fill={C.dim}>{hi.toLocaleString(LOCALE, { maximumFractionDigits: decimals })}</SvgText><SvgText x={0} y={H - 3} fontSize={11} fontFamily={FONT} fill={C.dim}>{lo.toLocaleString(LOCALE, { maximumFractionDigits: decimals })}</SvgText></> : null}
        {/* gaps of an hour or more between readings: the band was off the wrist or not measuring; shaded, not drawn as a line */}
        {gaps.map(([a, b]) => <Rect key={a} x={x(a)} y={0} width={Math.max(1, x(b) - x(a))} height={H} fill={C.track} />)}
        <Sweep w={W} h={height}>
          {area ? <Path d={area} fill={color} fillOpacity={design === 'performance' ? 0.16 : 0.1} /> : null}
          {area ? <Circle cx={x(lastIndex)} cy={y(values[lastIndex])} r={4} fill={color} /> : null}
          {d ? <Path d={d} fill="none" stroke={color} strokeWidth={detailed ? 2.6 : 2} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {dots.map(([px, py], i) => <Circle key={i} cx={px} cy={py} r={2} fill={color} />)}
        </Sweep>
        {axis ? <Axis y={height - 3} /> : null}
      </Svg>
    </View>
    </Scrub>
  );
}

const STAGE_ROW: Record<string, number> = { a: 0, r: 1, l: 2, d: 3 };
function HypnogramView({ start, stages, label }: { start: number; stages: string; label: string }) {
  const { C, design } = useTheme();
  const stageColor = (s: string) => ({ a: C.awake, r: C.rem, l: C.light, d: C.deep })[s];
  const total = Math.max(1, stages.length);
  const rowH = 22;
  let at = 0;
  const fmt = (ms: number) => new Date(ms).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  const h = rowH * 4 + 18;
  const name: Record<string, string> = { a: t('Awake'), r: t('REM'), l: t('Light'), d: t('Deep') };
  const clockAt = (min: number) => { const d = new Date(start + min * 60_000); return `${d.getHours()}:${pad2(d.getMinutes())}`; };
  return (
    <Scrub count={total} bars describe={(i) => (stages[i] ? `${clockAt(i)} · ${name[stages[i]] ?? ''}` : null)}>
    <View style={box(h)} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${h}`}>
        <Sweep w={W} h={h}>{stageRuns(stages).map(([s, n], i) => {
          const px = (at / total) * W;
          at += n;
          return <Rect key={i} x={px} width={Math.max(0.6, (n / total) * W)} y={STAGE_ROW[s] * rowH + 3} height={rowH - 5} rx={design === 'performance' ? 2 : 5} fill={stageColor(s)} />;
        })}</Sweep>
        <SvgText x={0} y={h - 4} fontSize={11} fontFamily={FONT} fill={C.dim}>{fmt(start)}</SvgText>
        <SvgText x={W} y={h - 4} fontSize={11} fontFamily={FONT} fill={C.dim} textAnchor="end">{fmt(start + total * 60_000)}</SvgText>
      </Svg>
    </View>
    </Scrub>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** One ring's filled part; it grows to its share when shown and moves when the value changes. */
function Arc({ c, r, w, len, share, color }: { c: number; r: number; w: number; len: number; share: number; color: string }) {
  // a soft run-in like the app icon: lighter towards the top left, the full colour towards the bottom right
  const shown = useSharedValue(0);
  useEffect(() => { shown.value = withTiming(share, { duration: 900, easing: Easing.out(Easing.cubic) }); }, [share, shown]);
  const props = useAnimatedProps(() => ({ strokeDasharray: [len * shown.value, len] }));
  const id = `ring${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <>
      <Defs>
        {/* the circle is turned by -90° to start at the top: this direction lands top left after the turn */}
        <LinearGradient id={id} x1="1" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.5} />
          <Stop offset="1" stopColor={color} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <AnimatedCircle cx={c} cy={c} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={w} strokeLinecap="round" rotation={-90} origin={`${c}, ${c}`} animatedProps={props} />
    </>
  );
}

/** Concentric rings from the outside in, each filled to its share (0..1). */
export function Rings({ items, size = 220, children }: { items: { value: number | null; color: string; label: string }[]; size?: number; children?: ReactNode }) {
  const { C } = useTheme();
  const w = 12;
  const gap = 4;
  const c = 110;
  const lines = items.map((i) => `${i.label} ${i.value === null ? '–' : `${Math.round(i.value * 100)} %`}`);
  return (
    <Scrub count={1} fixed describe={() => lines.join('\n')}>
    <View style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }} accessible accessibilityRole="image"
      accessibilityLabel={lines.join(', ')}>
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
    </Scrub>
  );
}

export function WeekBars({ items, color, label, unit, decimals, highlightLast }: { items: { key: string; value: number }[]; color: string; label: string; unit?: string; decimals?: number; highlightLast?: boolean }) {
  const { C, design } = useTheme();
  const digits = (v: number) => decimals ?? (v < 30 ? 1 : 0);
  const top = Math.max(...items.map((i) => i.value), 1);
  const bw = W / items.length;
  const day = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'short' });
  const date = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'numeric' });
  const describe = (i: number) => { const it = items[i]; return `${date(it.key)} · ${it.value > 0 ? `${fmtValue(it.value, digits(it.value))}${unit ? ` ${unit}` : ''}` : '–'}`; };
  return (
    <Scrub count={items.length} bars describe={describe}>
    <View style={box(110)} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} 110`}>
        <Sweep w={W} h={80} up>{items.map((it, i) => (
          <G key={it.key}>
            {it.value > 0 ? <Rect x={i * bw + bw * 0.2} width={bw * 0.6} y={78 - (it.value / top) * 64} height={(it.value / top) * 64} rx={design === 'performance' ? 3 : 8} fill={color} fillOpacity={highlightLast && i < items.length - 1 ? 0.48 : 1} /> : null}
            <SvgText x={i * bw + bw / 2} y={78 - (it.value / top) * 64 - 3} fontSize={10} fontFamily={FONT} fill={C.text} textAnchor="middle">{it.value > 0 ? it.value.toLocaleString(LOCALE, { maximumFractionDigits: digits(it.value) }) : ''}</SvgText>
          </G>
        ))}</Sweep>
        {items.map((it, i) => <SvgText key={it.key} x={i * bw + bw / 2} y={94} fontSize={11} fontFamily={FONT} fill={C.dim} textAnchor="middle">{day(it.key)}</SvgText>)}
      </Svg>
    </View>
    </Scrub>
  );
}

/** The split bar; it opens to the right when it first shows. */
function SharesBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const { C } = useTheme();
  const p = useEntrance();
  const open = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    <View style={{ height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: C.line, marginVertical: 8 }}>
      <Animated.View style={[{ flexDirection: 'row', height: 14, gap: 2, overflow: 'hidden' }, open]}>
        {parts.map((x) => <View key={x.label} style={{ flex: x.value, backgroundColor: x.color }} />)}
      </Animated.View>
    </View>
  );
}

/** A horizontal bar split by shares, with a legend. */
export function Shares({ parts, legendOnly, vertical }: { parts: { label: string; value: number; color: string; text?: string }[]; legendOnly?: boolean; vertical?: boolean }) {
  const { C } = useTheme();
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <View style={vertical ? { flex: 1 } : legendOnly ? { marginTop: 16 } : undefined}>
      {legendOnly ? null : (
        <Scrub count={shown.length} describe={(i) => `${shown[i].label}${shown[i].text ? ` ${shown[i].text}` : ''} · ${Math.round((shown[i].value / total) * 100)} %`}
          pick={(f) => { let acc = 0; for (let i = 0; i < shown.length; i++) { acc += shown[i].value / total; if (f <= acc) return i; } return shown.length - 1; }}
          place={(i) => (shown.slice(0, i).reduce((n, p) => n + p.value, 0) + shown[i].value / 2) / total}>
          <SharesBar parts={shown} />
        </Scrub>
      )}
      <View style={vertical ? { gap: 12 } : { flexDirection: 'row', flexWrap: 'wrap', gap: legendOnly ? 4 : 12 }}>
        {parts.map((p) => (
          <View key={p.label} style={[{ gap: 4, alignItems: 'center' }, vertical ? { alignItems: 'flex-start', gap: 1 } : legendOnly ? { flex: 1, justifyContent: 'space-between' } : { flexDirection: 'row' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.color }} />
              <Text style={{ color: C.dim, fontSize: vertical ? 14 : 12, flexShrink: 1 }}>{p.label}</Text>
            </View>
            <Text style={{ color: C.text, fontSize: vertical ? 22 : legendOnly ? 16 : 12, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{p.text ?? `${Math.round((p.value / total) * 100)} %`}</Text>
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
