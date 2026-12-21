// Shared pieces of the screens: the page frame, cards, buttons, small controls, formatting.
import { router, useScrollToTop } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, type ScrollViewInstance, Switch as RNSwitch, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedScrollHandler, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { connectAny, dismiss, getState, sync, useApp } from '../state/store.ts';
import { addDays, dayKey, sportsFirst } from '../data/model.ts';
import { bandKind, CUSTOM_FROM, type CustomSport, SPORT_NAMES } from '../data/sportNames.ts';
import { sportIcon } from '../data/sportIcons.ts';
import { LOCALE, t } from './i18n.ts';
import { barHidden } from './barState.ts';
import { tick } from './haptics.ts';
import { Icon, type IconName } from './icons.tsx';
import { useToday } from './clock.ts';
import { useTheme } from './theme.ts';

/**
 * `onRefresh`: pulling the screen down runs it (Today reads the band). `onSwipe`: a horizontal swipe goes to the previous (right)
 * or next (left) day; vertical scrolling wins over it.
 */
/**
 * `tabs`: a screen of the bottom menu. Its scrolling moves the floating bar out of the way going down (so it covers no card
 * while reading) and brings it back going up, near the top and at the end; screens without the bar leave it alone.
 */
/** `head` replaces the title text in the header row (Today puts its day there); `title` is still the screen's name. */
export function Screen({ title, head, back, right, children, onRefresh, onSwipe, tabs }: { title: string; head?: ReactNode; back?: boolean; right?: ReactNode; children: ReactNode; onRefresh?: () => Promise<unknown>; onSwipe?: (to: -1 | 1) => void; tabs?: boolean }) {
  const { C, S } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  // a tap on the tab that is already open scrolls its screen back to the top
  const scroll = useRef<ScrollViewInstance>(null);
  useScrollToTop(scroll as Parameters<typeof useScrollToTop>[0]);
  const reduced = useReducedMotion();
  const lastY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    const y = Math.max(0, e.contentOffset.y);
    const dy = y - lastY.value;
    lastY.value = y;
    const atEnd = y + e.layoutMeasurement.height >= e.contentSize.height - 1;
    if (y < 40 || atEnd) barHidden.value = withTiming(0, { duration: 200 });
    else if (dy > 6) barHidden.value = withTiming(1, { duration: 220 });
    else if (dy < -6) barHidden.value = withTiming(0, { duration: 200 });
  });
  const pan = Gesture.Pan().enabled(!!onSwipe).activeOffsetX([-40, 40]).failOffsetY([-20, 20]).runOnJS(true)
    .onEnd((e) => { if (Math.abs(e.translationX) > 80 && Math.abs(e.velocityX) > 200) { tick(); onSwipe?.(e.translationX > 0 ? -1 : 1); } });
  const error = useApp((s) => s.error);
  const notice = useApp((s) => s.notice);
  const pairing = useApp((s) => s.pairing);
  const syncing = useApp((s) => s.sync);
  const demo = useApp((s) => s.demo);
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={S.screen} edges={['top', 'left', 'right']}>
      {/* the floating menu sits above the phone's own bottom bar, so the content keeps room for both */}
      <GestureDetector gesture={pan}>
      <Animated.ScrollView ref={scroll as never} onScroll={tabs && !reduced ? onScroll : undefined} scrollEventThrottle={16} contentContainerStyle={[S.content, { paddingBottom: 120 + insets.bottom }]} keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} tintColor={C.text} colors={[C.violet]} progressBackgroundColor={C.card2} onRefresh={() => { setRefreshing(true); void onRefresh().finally(() => setRefreshing(false)); }} /> : undefined}>
        <View style={[S.between, { marginBottom: 8 }]}>
          <View style={[S.row, { flex: 1 }]}>
            {/* a bare chevron with a full-size touch area: lighter than a framed button, the title stays the main thing */}
            {back ? <Pressable accessibilityRole="button" accessibilityLabel={t('Back')} hitSlop={6} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={({ pressed }) => ({ width: 40, height: 44, marginLeft: -10, marginRight: -6, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? C.pill : 'transparent' })}>
              <Icon name="back" size={26} color={C.text} weight={2.2} />
            </Pressable> : null}
            {head ?? <Text style={[S.h1, { flexShrink: 1 }]} numberOfLines={2} accessibilityRole="header">{title}</Text>}
          </View>
          {right}
        </View>
        {/* errors and notices right under the title, where the eye is; the progress of a read is the line at the top */}
        {error ? <View style={[S.banner, S.row, { borderColor: C.danger, backgroundColor: C.dangerBg }]} accessibilityRole="alert"><Text style={[S.text, { flex: 1 }]}>{t(error)}</Text><Btn small label={t('Close')} onPress={dismiss} /></View> : null}
        {notice ? <View style={[S.banner, S.row, { borderColor: C.warn, backgroundColor: C.warnBg }]}><Text style={[S.text, { flex: 1 }]}>{t(notice)}</Text><Btn small label={t('Close')} onPress={dismiss} /></View> : null}
        {pairing ? <View style={[S.banner, { borderColor: C.teal }]} accessibilityRole="alert" accessibilityLiveRegion="assertive"><Text style={[S.text, { fontWeight: '600' }]}>{t('Press the band\'s button')}</Text><Text style={[S.text, { marginTop: 4 }]}>{t('The band buzzes and its light runs through its colours: one press lets this phone pair. If the phone asks whether to pair, allow it.')}</Text></View> : null}
        {children}
        {demo ? <Text style={[S.dim, { textAlign: 'center', marginTop: 8 }]}>{t('Demo with made-up data. Nothing is saved.')}</Text> : null}
      </Animated.ScrollView>
      </GestureDetector>
      {/* a read of the band: a thin line along the top that stays while the page scrolls, the share in the read button */}
      {syncing ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top, height: 3, backgroundColor: C.track }}
          accessible accessibilityLabel={`${t('Reading the band')} · ${t(syncing.label)} ${syncing.done}/${syncing.total}`} accessibilityLiveRegion="polite">
          <View style={{ height: 3, backgroundColor: C.ok, width: `${Math.max(4, (syncing.done / Math.max(1, syncing.total)) * 100)}%` }} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export function Card({ children, onPress, style, label }: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; label?: string }) {
  const { S } = useTheme();
  if (!onPress) return <View style={[S.card, style]}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [S.card, style, pressed && { opacity: 0.8 }]}>{children}</Pressable>;
}

/** A card title: plain grey text, a chevron when the card opens more. */
export function Kicker({ children, chevron }: { children: string; chevron?: boolean }) {
  const { C, S } = useTheme();
  return (
    <View style={S.between}>
      <Text style={[S.title, { flexShrink: 1 }]} numberOfLines={2}>{children}</Text>
      {chevron ? <View style={{ flexShrink: 0 }}><Icon name="next" size={16} color={C.faint} /></View> : null}
    </View>
  );
}

/** The heading of a group of rows or cards. */
export function Section({ children }: { children: string }) {
  const { S } = useTheme();
  return <Text style={S.section} accessibilityRole="header">{children}</Text>;
}

/** A quiet text link, for actions that should not look like the main one. */
/** A link in the accent colour (grey text read as a note, not as something to tap). */
export function TextLink({ label, onPress, style }: { label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const { C, S } = useTheme();
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8} style={({ pressed }) => [{ paddingVertical: 8, paddingHorizontal: 4 }, style, pressed && { opacity: 0.5 }]}>
      <Text style={[S.text, { color: C.teal, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

/** With `icon` the label is not shown but read out by screen readers. */
/** `icon`: an icon instead of the label (the label is read out); `leading`: an icon before the label. */
export function Btn({ label, onPress, primary, danger, disabled, small, style, icon, leading }: { label: string; onPress: () => void; primary?: boolean; danger?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; icon?: IconName; leading?: IconName }) {
  const { C, S } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={icon ? label : undefined} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [S.btn, primary && S.btnPrimary, small && { minHeight: 40, paddingHorizontal: 12 }, (disabled || pressed) && { opacity: 0.5 }, style]}>
      {icon ? <Icon name={icon} size={20} color={primary ? C.onPrimary : C.text} />
        : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {leading ? <Icon name={leading} size={16} color={primary ? C.onPrimary : C.text} /> : null}
            <Text style={[S.btnText, primary && S.btnTextPrimary, danger && { color: C.danger }, small && { fontSize: 13 }]}>{label}</Text>
          </View>}
    </Pressable>
  );
}

export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const { C } = useTheme();
  return <RNSwitch accessibilityLabel={label} value={value} onValueChange={(v) => { tick(); onChange(v); }} disabled={disabled} trackColor={{ true: C.teal, false: C.line }} thumbColor="#fff" />;
}

/**
 * One choice of a few. Up to three options: a segmented control on one row, all equally wide, labels kept to one line. More
 * than three: a select, one row with the current value that opens the list from the bottom. The same rule everywhere, so no
 * row of choices wraps.
 */
/** `placeholder`: shown in a select (more than three options) while nothing is chosen. */
export function Seg<T extends string | number>({ value, options, onChange, label, placeholder }: { value: T | undefined; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; placeholder?: string }) {
  const { S } = useTheme();
  if (options.length > 3) return <Select value={value} options={options} onChange={onChange} label={label} placeholder={placeholder} />;
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={String(o.value)} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { tick(); onChange(o.value); }}
            style={[S.btn, { flex: 1, minHeight: 44, paddingHorizontal: 6 }, on && S.btnPrimary]}>
            <Text style={[S.btnText, { fontWeight: on ? '700' : '400', fontSize: 14 }, on && S.btnTextPrimary]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The select of Seg: the current value with a chevron; a tap opens the options in a sheet from the bottom. */
function Select<T extends string | number>({ value, options, onChange, label, placeholder }: { value: T | undefined; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; placeholder?: string }) {
  const { C, S } = useTheme();
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const current = options.find((o) => o.value === value);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${current?.label ?? ''}`} onPress={() => setOpen(true)}
        style={({ pressed }) => [S.btn, { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14 }, pressed && { opacity: 0.7 }]}>
        <Text style={[S.btnText, { flex: 1, textAlign: 'left' }, !current && placeholder ? { color: C.dim, fontWeight: '400' } : null]} numberOfLines={1}>{current?.label ?? placeholder ?? '–'}</Text>
        <Icon name="next" size={18} color={C.dim} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={() => setOpen(false)} accessibilityLabel={t('Close')} />
        <View style={{ backgroundColor: C.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: C.line, paddingBottom: insets.bottom + 10, maxHeight: '75%' }}>
          <View style={{ width: 42, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginTop: 10 }} />
          <Text style={[S.h2, { paddingHorizontal: 16, marginTop: 10 }]}>{label}</Text>
          <ScrollView style={[S.list, { marginHorizontal: 14 }]}>
            {options.map((o, i) => (
              <Pressable key={String(o.value)} accessibilityRole="button" accessibilityState={{ selected: o.value === value }} onPress={() => { tick(); onChange(o.value); setOpen(false); }}
                style={({ pressed }) => [S.item, i === 0 && { borderTopWidth: 0 }, pressed && { opacity: 0.6 }]}>
                <Text style={[S.text, { flex: 1 }, o.value === value && { fontWeight: '700' }]}>{o.label}</Text>
                <Text style={{ color: C.text, fontSize: 18, minWidth: 18 }}>{o.value === value ? '✓' : ''}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

export function Item({ title, sub, onPress, right, first, disabled, icon }: { title: string; sub?: string; onPress?: () => void; right?: ReactNode; first?: boolean; disabled?: boolean; icon?: IconName }) {
  const { C, S } = useTheme();
  const body = (
    <>
      {icon ? <View><Icon name={icon} size={22} color={C.pillText} /></View> : null}
      <View style={{ flex: 1, gap: 3 }}><Text style={[S.text, { fontWeight: '500' }]}>{title}</Text>{sub ? <Text style={S.dim}>{sub}</Text> : null}</View>
      {right ?? (onPress ? <Icon name="next" size={18} color={C.faint} /> : null)}
    </>
  );
  const style = [S.item, first && { borderTopWidth: 0 }, disabled && { opacity: 0.5 }];
  return onPress ? <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [style, pressed && { backgroundColor: C.pill }]}>{body}</Pressable> : <View style={style}>{body}</View>;
}

/** One numbered step of a guide (first start, AI setup). */
export function Step({ n, title, text, children }: { n: number; title: string; text: string; children?: ReactNode }) {
  const { C, S } = useTheme();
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

export function Stat({ label, value, style }: { label: string; value: string; style?: StyleProp<ViewStyle> }) {
  const { S } = useTheme();
  return <View style={[S.stat, style]}><Text style={[S.dim, { fontSize: 12 }]}>{label}</Text><Text style={S.statValue}>{value}</Text></View>;
}

/** The day before (-1) or after (1); never past today. */
export const stepDay = (day: string, to: -1 | 1) => { const next = addDays(day, to); return next > dayKey(Date.now()) ? day : next; };

/** `night`: the sleep screen, where a day's data is the night before it ("Last night" rather than "Today"). */
const dayName = (day: string, today: string, night?: boolean) => {
  return day === today ? t(night ? 'Last night' : 'Today') : day === addDays(today, -1) ? t(night ? 'The night before' : 'Yesterday') : new Date(`${day}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
};

/** A bare chevron to the day before or after, like the back button. */
function DayArrow({ day, to, onChange }: { day: string; to: -1 | 1; onChange: (d: string) => void }) {
  const { C } = useTheme();
  const off = to > 0 && day >= useToday();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t(to < 0 ? 'Previous day' : 'Next day')} accessibilityState={{ disabled: off }} disabled={off} hitSlop={6}
      onPress={() => { tick(); onChange(addDays(day, to)); }}
      style={({ pressed }) => ({ width: 40, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.25 : 1, backgroundColor: pressed ? C.pill : 'transparent' })}>
      <Icon name={to < 0 ? 'back' : 'next'} size={22} color={C.pillText} />
    </Pressable>
  );
}

export function DayNav({ day, onChange, night }: { day: string; onChange: (d: string) => void; night?: boolean }) {
  const { S } = useTheme();
  const today = useToday();
  return (
    <View style={[S.between, { marginVertical: 2 }]}>
      <DayArrow day={day} to={-1} onChange={onChange} />
      <Text style={[S.text, { fontWeight: '700' }]}>{dayName(day, today, night)}</Text>
      <DayArrow day={day} to={1} onChange={onChange} />
    </View>
  );
}

/** The band's state in the page header: connect, or read the band again. */
export function ConnectionPill() {
  const { C, S } = useTheme();
  const conn = useApp((s) => s.conn);
  const syncing = useApp((s) => s.sync);
  const dot = (color: string) => <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />;
  const pill = { minHeight: 42, borderRadius: 21, backgroundColor: C.pill, borderColor: 'transparent', paddingHorizontal: 14, flexDirection: 'row' as const, gap: 8 };
  if (conn === 'on') {
    return <Pressable accessibilityRole="button" disabled={!!syncing} onPress={() => void sync('light')} style={[S.btn, pill]}>{dot(syncing ? C.warn : C.ok)}<Text style={[S.btnText, { color: C.pillText, fontSize: 14, fontVariant: ['tabular-nums'] }]}>{syncing ? `${t('Reading')} ${Math.round((syncing.done / Math.max(1, syncing.total)) * 100)} %` : t('Read')}</Text></Pressable>;
  }
  if (conn === 'connecting') return <View style={[S.btn, pill]}>{dot(C.warn)}<Text style={[S.btnText, { color: C.pillText, fontSize: 14 }]}>{t('Connecting')}</Text></View>;
  return <Pressable accessibilityRole="button" onPress={() => void connectAny().then((r) => { if (r === 'scan') router.push('/scan'); })} style={[S.btn, pill]}>{dot(C.faint)}<Text style={[S.btnText, { color: C.pillText, fontSize: 14 }]}>{t('Connect')}</Text></Pressable>;
}

export const num = (n: number) => Math.round(n).toLocaleString(LOCALE);
export const hm = (minutes: number) => `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`;
export const clock = (ms: number) => new Date(ms).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
export const dateTime = (ms: number) => new Date(ms).toLocaleString(LOCALE, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
/** A change with its sign: +0.3, −0.2, and 0 rather than −0. */
export const signed = (n: number) => { const v = n || 0; return `${v > 0 ? '+' : ''}${v.toLocaleString(LOCALE)}`; };
export const km = (m: number) => `${(m / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 2 })} km`;
export const duration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
/** `now`: pass useClock('minute') from a screen, so the text moves on while it is open. */
export function ago(ms: number | undefined, now = Date.now()): string {
  if (!ms) return t('not yet');
  const min = Math.round((now - ms) / 60_000);
  if (min < 1) return t('just now');
  if (min < 60) return t('{n} min ago', { n: min });
  if (min < 24 * 60) return t('{n} h ago', { n: Math.round(min / 60) });
  return dateTime(ms);
}

/** The time now, renewed every `ms` while `on` (timers of a measurement or a workout). Compute from the returned value: a
 * value worked out from Date.now() in the component itself is kept by the React Compiler and stops counting. */
export function useNow(ms: number, on = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms, on]);
  return now;
}

const SPORT = SPORT_NAMES;
export const knownSport = (type: number) => type in SPORT;
type OwnSports = { customSports?: CustomSport[]; hiddenSports?: number[] };
/**
 * The owner's own and hidden sports, for the lists below. A screen passes them in from this hook rather than the lists reading
 * the store, so the React Compiler sees them and redraws when they change.
 */
export const useOwnSports = (): OwnSports => ({ customSports: useApp((s) => s.data.customSports), hiddenSports: useApp((s) => s.data.hiddenSports) });
/** Every sport there is to pick, the hidden ones too: the band's kinds (its own guesses left out), MOOP's, the owner's own. */
export const allSports = (own: OwnSports) => [...Object.keys(SPORT).map(Number).filter((n) => n < 250 || (n >= 1000 && n < CUSTOM_FROM)), ...(own.customSports ?? []).map((c) => c.id)];
/** The sports an owner can pick, sorted by name: all of them but the ones they hid. */
export const pickableSports = (own: OwnSports) =>
  allSports(own).filter((n) => !(own.hiddenSports ?? []).includes(n)).sort((a, b) => sport(a).localeCompare(sport(b)));
/** What can be started on a band that knows `kinds`: those kinds, and MOOP's and the owner's sports whose stand-in it knows. */
export const startable = (kinds: readonly number[], own: OwnSports) => [...kinds, ...allSports(own).filter((n) => n >= 1000 && kinds.includes(bandKind(n)))];

/**
 * Picking a sport: the owner's favourites as buttons (or `fallback` while there are none), every other sport under "More sports",
 * and the way to the favourites setting. `allowed` keeps both to what the band can record.
 */
export function SportPicker({ value, onChange, favourites, fallback, allowed }: { value: number | undefined; onChange: (type: number) => void; favourites: readonly number[] | undefined; fallback: readonly number[]; allowed?: readonly number[] }) {
  const { C, S } = useTheme();
  const preferred = sportsFirst(favourites, fallback, allowed);
  const own = useOwnSports();
  const hidden = own.hiddenSports ?? [];
  const icons = useSportIcons();
  const others = (allowed ? [...allowed].filter((x) => !hidden.includes(x)).sort((a, b) => sport(a).localeCompare(sport(b))) : pickableSports(own)).filter((x) => !preferred.includes(x));
  // a select only for more than three others; a few more are buttons like the favourites
  const first = others.length > 3 ? preferred : [...preferred, ...others];
  const rest = others.length > 3 ? others : [];
  return (
    <>
      <View style={[S.row, { flexWrap: 'wrap' }]}>
        {first.map((type) => {
          const selected = type === value;
          const color = selected ? C.pillText : C.dim;
          return (
            <Pressable key={type} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { tick(); onChange(type); }}
              style={({ pressed }) => [S.btn, { flexBasis: '29%', flexGrow: 1, minHeight: 84, paddingHorizontal: 6, gap: 7, backgroundColor: selected ? C.pill : C.card2, borderColor: selected ? C.pillText : 'transparent', opacity: pressed ? 0.7 : 1 }]}>
              <Icon name={sportIconName(type, icons)} size={26} color={color} />
              <Text style={[S.btnText, { fontSize: 14, color }]}>{sport(type)}</Text>
            </Pressable>
          );
        })}
      </View>
      {rest.length ? (
        <View style={{ marginTop: 8 }}>
          <Seg label={t('More sports')} placeholder={t('More sports')} value={value !== undefined && rest.includes(value) ? value : undefined}
            options={rest.map((type) => ({ value: type, label: sport(type) }))} onChange={onChange} />
        </View>
      ) : null}
      <Pressable accessibilityRole="link" onPress={() => router.push('/sports')} style={{ paddingVertical: 8 }}>
        <Text style={[S.dim, { textDecorationLine: 'underline' }]}>{favourites?.length ? t('Edit favourite sports') : t('Choose your favourite sports')}</Text>
      </Pressable>
    </>
  );
}
/**
 * A sport's icon as an icon name, with the owner's choices `icons` (data.sportIcons). A screen passes them from useSportIcons(),
 * so that it redraws when one changes: the React Compiler keeps what a screen drew until something it reads changes.
 */
export const sportIconName = (type: number, icons: Record<string, string> | undefined): IconName => `sport_${sportIcon(type, icons)}` as IconName;
export const useSportIcons = () => useApp((s) => s.data.sportIcons);
export const sport = (type: number) => (SPORT[type] ? t(SPORT[type]) : getState().data.customSports?.find((c) => c.id === type)?.name ?? t('Sport no. {n}', { n: type }));

/**
 * A number that counts up to its value when it first shows and runs to a new value when it changes (0.8 s, easing out); shown
 * at once when the phone asks for reduced motion.
 */
export function CountUp({ value, style, format = (n: number) => num(n) }: { value: number; style?: StyleProp<TextStyle>; format?: (n: number) => string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(reduced ? value : 0);
  useEffect(() => {
    if (reduced) { from.current = value; setShown(value); return; }
    const a = from.current;
    const start = Date.now();
    let frame = 0;
    const step = () => {
      const k = Math.min(1, (Date.now() - start) / 800);
      const v = a + (value - a) * (1 - (1 - k) ** 3);
      from.current = v;
      setShown(v);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return <Text style={style}>{format(Math.round(shown))}</Text>;
}

/** A delete that asks once more in place: the first tap shows what happens and Yes / No. */
export function ConfirmDelete({ label, note, onDelete }: { label: string; note: string; onDelete: () => void }) {
  const { C, S } = useTheme();
  const [asking, setAsking] = useState(false);
  if (!asking) return <Btn small danger label={label} style={{ alignSelf: 'flex-start', marginVertical: 6 }} onPress={() => setAsking(true)} />;
  return (
    <View style={[S.banner, { borderColor: C.danger, backgroundColor: C.dangerBg }]}>
      <Text style={S.text}>{note}</Text>
      <View style={[S.row, { marginTop: 8 }]}>
        <Btn small danger style={{ flex: 1 }} label={t('Yes, delete')} onPress={() => { setAsking(false); onDelete(); }} />
        <Btn small style={{ flex: 1 }} label={t('No')} onPress={() => setAsking(false)} />
      </View>
    </View>
  );
}
