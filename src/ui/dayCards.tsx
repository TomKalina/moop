// Cards of the Today screen that stand on their own: the day's strain with tonight's sleep need, a question about raised heart
// rate without a workout, the habit journal, the way to the AI assistant, and a request for support.
import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { type Effort, findEfforts, ownSports } from '../data/efforts.ts';
import { HABITS } from '../data/habits.ts';
import { addDays, type Data } from '../data/model.ts';
import { recoveryTone, weekOf } from '../data/day.ts';
import { dayWords } from '../data/dayWords.ts';
import { heartProblem } from '../data/heartWatch.ts';
import { recoveryOf } from '../data/scores.ts';
import { firmwareUpdate, parseFirmware } from '../data/firmware.ts';
import { sleepNeed, strainOf, type StrainLevel } from '../data/strain.ts';
import { loadAi } from '../state/ai.ts';
import { backgroundWanted } from '../state/background';
import { batteryGuide, openBatterySettings } from '../state/battery';
import { answerQuestion, setMigraine, setNoneOfThem, changeWorkoutSport, confirmEffort, dismissEffort, keepHrOff, logNoHabits, putOffQuestion, questionShown, setHabit, setTiming, useApp } from '../state/store.ts';
import { success, tick } from './haptics.ts';
import { LANG, LOCALE, t } from './i18n.ts';
import { Btn, Card, clock, hm, Kicker, num, sport, SportPicker } from './kit.tsx';
import { useClock, useToday } from './clock.ts';
import { CAUSES, FRESH, questionOfDay } from '../data/questions.ts';
import { useTheme } from './theme.ts';

const STRAIN_TEXT: Record<StrainLevel, string> = { light: 'Light strain', moderate: 'Moderate strain', high: 'High strain', veryHigh: 'Very high strain' };

/** Strain 0–100 as a bar, and how long to sleep tonight with the reasons. Only for today: the need is about the coming night. */
export function StrainCard({ data, day, today }: { data: Data; day: string; today: string }) {
  const { C, S } = useTheme();
  const strain = strainOf(data, day);
  if (!strain) return null;
  const need = day === today ? sleepNeed(data, day) : null;
  const extras = need ? [
    need.strain ? t('+{n} min for the strain', { n: need.strain }) : null,
    need.debt ? t('+{n} min for shorter nights', { n: need.debt }) : null,
    need.recovery ? t('+{n} min for low recovery', { n: need.recovery }) : null,
  ].filter(Boolean) : [];
  return (
    <Card>
      <Kicker>{t('Strain and sleep')}</Kicker>
      <View style={[S.between, { marginTop: 4 }]}>
        <Text style={S.big}>{strain.score}<Text style={S.unit}> / 100</Text></Text>
        <Text style={S.dim}>{t(STRAIN_TEXT[strain.level])}</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: C.track, marginTop: 6, overflow: 'hidden' }}>
        <View style={{ height: 8, width: `${strain.score}%`, backgroundColor: C.coral, borderRadius: 4 }} />
      </View>
      {need ? (
        <>
          <Text style={[S.text, { marginTop: 10 }]}>{t('Tonight you need about {t} of sleep.', { t: hm(need.minutes) })}</Text>
          <Text style={S.dim}>{[t('Goal for your age {t}', { t: hm(need.base) }), ...extras].join(' · ')}</Text>
        </>
      ) : null}
      <Text style={[S.dim, { marginTop: 6, fontSize: 11 }]}>{t('Strain is MOOP\'s estimate from heart rate zones, workouts and steps.')}</Text>
    </Card>
  );
}

/** Sports offered first when the owner has none of their own yet. */
const COMMON_SPORTS = [1, 2, 13, 65, 6, 101];
const SWIMMING = 7;
/** Only the last week is asked about: older stretches are hard to remember. */
const ASK_DAYS = 7;

/**
 * A stretch of raised heart rate, hours of movement, or time without the band, that no workout explains (data/efforts.ts), as a question: "Hockey?" when the owner's own
 * workouts suggest one, else "What was it?". The answer makes it a workout; "not a workout" keeps it from being asked again.
 */
export function EffortCard({ data, day, today }: { data: Data; day: string; today: string }) {
  const { S } = useTheme();
  const efforts = useMemo(() => (day < addDays(today, -ASK_DAYS) ? [] : findEfforts(data, day, Date.now())), [data, day, today]);
  const [picking, setPicking] = useState(false);
  const e: Effort | undefined = efforts[efforts.length - 1];
  useEffect(() => setPicking(false), [e?.start]);
  if (!e) return null;
  const own = ownSports(data.workouts, Date.now());
  // most often the band comes off for water
  const offered = [...new Set([...(e.off ? [SWIMMING] : []), ...own, ...COMMON_SPORTS])].slice(0, 6);
  // a recognised walk is renamed; any other stretch becomes a workout of its own
  const name = (type: number) => { success(); if (e.workoutStart !== undefined) changeWorkoutSport(e.workoutStart, type); else confirmEffort(e, type); };
  const asking = e.guess === null || picking;
  return (
    <Card>
      <Kicker>{efforts.length > 1 ? t('Was it a workout? ({n} to answer)', { n: efforts.length }) : t('Was it a workout?')}</Kicker>
      <Text style={S.text}>{e.off ? t('{from}–{to}: you were not wearing the band.', { from: clock(e.start), to: clock(e.end) })
        : e.avgHr === null || e.maxHr === null ? t('{from}–{to}: hours of movement, but the band could not measure your heart rate.', { from: clock(e.start), to: clock(e.end) })
        : e.workoutStart !== undefined ? t('{from}–{to} the band filed as walking, but your heart rate averaged {avg}.', { from: clock(e.start), to: clock(e.end), avg: e.avgHr }) : t('{from}–{to}: heart rate {avg} on average, up to {max}.', { from: clock(e.start), to: clock(e.end), avg: e.avgHr, max: e.maxHr })}{e.steps >= 100 ? ` ${t('{n} steps.', { n: num(e.steps) })}` : ''}</Text>
      {asking ? (
        <>
          <Text style={[S.h2, { marginTop: 10, marginBottom: 6 }]}>{e.off ? t('What did you do?') : t('What was it?')}</Text>
          <SportPicker value={undefined} onChange={name} favourites={data.sports} fallback={offered} />
        </>
      ) : (
        <>
          <Text style={[S.h2, { marginTop: 10, marginBottom: 6 }]}>{`${sport(e.guess!)}?`}</Text>
          <View style={[S.row, { flexWrap: 'wrap' }]}>
            <Btn small primary style={{ flexGrow: 1 }} label={t('Yes')} onPress={() => name(e.guess!)} />
            <Btn small style={{ flexGrow: 1 }} label={t('Something else')} onPress={() => { tick(); setPicking(true); }} />
          </View>
        </>
      )}
      <Btn small style={{ marginTop: 8 }} label={t('Not a workout')} onPress={() => { tick(); dismissEffort(e); }} />
      <Text style={[S.dim, { marginTop: 6, fontSize: 11 }]}>{e.off ? t('You can change its start and end afterwards. Without the band it has no heart rate and no energy.') : e.avgHr === null ? t('You can change its start and end afterwards. Its energy is worked out from the steps.') : t('A raised heart rate can also be stress, heat or coffee, so MOOP asks instead of guessing.')}</Text>
    </Card>
  );
}

/** Ticks for the day's habits; after some weeks Trends shows how each goes with the next night and morning. */
const JOURNAL_FIRST = 6;
const MIGRAINE_CHOICES: [number, string][] = [[0, 'No'], [1, 'Mild'], [2, 'Moderate'], [3, 'Severe']];

/** `history`: the link to the whole journal (Today has it; the journal screen itself does not). */
export function JournalCard({ data, day, history = false }: { data: Data; day: string; history?: boolean }) {
  const { C, S, design } = useTheme();
  const entry = data.tags[day];
  const on = new Set(entry?.tags ?? []);
  const none = !!entry && on.size === 0;
  // undefined: not filled in; 0: no migraine
  const level = data.migraine?.[day];
  const [all, setAll] = useState(false);
  // the first six and whatever is ticked; the rest behind "+ more", folded again with "Less"
  const shown = all ? HABITS : HABITS.filter(([id], i) => i < JOURNAL_FIRST || on.has(id));
  const more = HABITS.length - shown.length;
  const round = design === 'performance' ? 8 : 999;
  // ticked: filled; not ticked: only an outline, so the two never look alike
  const chip = (active: boolean) => ({ minHeight: 34, justifyContent: 'center' as const, paddingHorizontal: 12, borderRadius: round, borderWidth: 1,
    borderColor: active ? C.pill : C.line, backgroundColor: active ? C.pill : 'transparent' });
  const chipText = (active: boolean) => ({ color: active ? C.pillText : C.text, fontSize: 13, fontWeight: active ? '600' as const : '400' as const });
  return (
    <Card>
      {/* the header opens the whole journal, with the same chevron as the other cards */}
      {history ? (
        <Pressable accessibilityRole="link" accessibilityLabel={t('Journal')} hitSlop={8} onPress={() => router.push('/journal')} style={({ pressed }) => pressed && { opacity: 0.6 }}>
          <Kicker chevron>{t('Journal')}</Kicker>
        </Pressable>
      ) : <Kicker>{t('Journal')}</Kicker>}

      {/* migraine first: one short row (data/migraine.ts, kept apart from the habits) */}
      <View style={[S.row, { marginTop: 10, gap: 8 }]}>
        <Text style={[S.text, { width: 76 }]}>{t('Migraine')}</Text>
        <View style={{ flex: 1, flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={t('Migraine')}>
          {MIGRAINE_CHOICES.map(([value, label]) => {
            const active = level === value;
            const ill = active && value > 0;
            return (
              <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => { tick(); setMigraine(day, active ? -1 : value); }}
                style={[chip(active), { flex: 1, alignItems: 'center', paddingHorizontal: 2 }, ill ? { backgroundColor: C.dangerBg, borderColor: C.danger } : null]}>
                <Text style={[chipText(active), ill ? { color: C.danger } : null]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{t(label)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Text style={[S.text, { marginTop: 14 }]}>{t('What was part of this day?')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
        {shown.map(([id, label]) => {
          const active = on.has(id);
          return (
            <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked: active }} onPress={() => { tick(); setHabit(day, id, !active); }} style={chip(active)}>
              <Text style={chipText(active)}>{active ? `✓ ${t(label)}` : t(label)}</Text>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: none }} onPress={() => { tick(); setNoneOfThem(day, !none); }} style={chip(none)}>
          <Text style={chipText(none)}>{none ? `✓ ${t('None of them')}` : t('None of them')}</Text>
        </Pressable>
        {more > 0 || all ? (
          <Pressable accessibilityRole="button" onPress={() => setAll(!all)} style={{ minHeight: 34, justifyContent: 'center', paddingHorizontal: 6 }}>
            <Text style={{ color: C.pillText, fontSize: 13, fontWeight: '600' }}>{all ? t('Less') : t('+ {n} more', { n: more })}</Text>
          </Pressable>
        ) : null}
      </View>
      {!entry && level === undefined ? <Text style={[S.dim, { marginTop: 8, fontSize: 12 }]}>{t('After a few weeks Trends show how each habit goes with your sleep and recovery.')}</Text> : null}
    </Card>
  );
}

/** Invites to the AI assistant: a one-tap report once a key is set, else what it does and how to start. */
export function AiCard() {
  const { S } = useTheme();
  const focused = useIsFocused();
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => { if (focused) void loadAi().then((s) => setReady(!!s.apiKey)).catch(() => setReady(false)); }, [focused]);
  if (ready === null) return null;
  return (
    <Card>
      <Kicker>{t('AI assistant')}</Kicker>
      {ready ? (
        <>
          <Text style={[S.dim, { marginBottom: 8 }]}>{t('Your data explained in plain words, with a tip for today.')}</Text>
          <View style={[S.row, { flexWrap: 'wrap' }]}>
            <Btn small primary style={{ flexGrow: 1 }} label={t('Report of today')} onPress={() => router.push({ pathname: '/ai', params: { task: 'day' } })} />
            <Btn small style={{ flexGrow: 1 }} label={t('Report of the week')} onPress={() => router.push({ pathname: '/ai', params: { task: 'week' } })} />
            <Btn small style={{ flexGrow: 1 }} label={t('Ask')} onPress={() => router.push('/ai')} />
          </View>
        </>
      ) : (
        <>
          <Text style={[S.text, { marginBottom: 4 }]}>{t('Let an AI explain your sleep, recovery and training.')}</Text>
          <Text style={[S.dim, { marginBottom: 8 }]}>{t('A daily report, the week against the week before, and answers to your questions. With your own key (OpenRouter); nothing is sent until you tap.')}</Text>
          <Btn small label={t('Set up the AI assistant')} onPress={() => router.push('/ai')} />
        </>
      )}
    </Card>
  );
}

const SUPPORT_KEY = 'moop-support-hidden-until';
const SUPPORT_AFTER_DAYS = 7;
const SUPPORT_PAUSE_MS = 60 * 86_400_000;
export const supportUrl = () => `https://moop.kaln.cz/${LANG === 'cs' || LANG === 'hi' ? `${LANG}/` : ''}#support`;

/**
 * After a week of the owner's own data: MOOP is free, the iPhone version needs the Apple account, a small gift helps. "Not now"
 * hides it for two months. It leads to the web page, not to a payment: Google Play allows no other way of paying in the app.
 */
export function SupportCard({ data, demo }: { data: Data; demo: boolean }) {
  const { S } = useTheme();
  const [hiddenUntil, setHiddenUntil] = useState<number | null>(null);
  const now = useClock('hour');
  useEffect(() => { void AsyncStorage.getItem(SUPPORT_KEY).then((v) => setHiddenUntil(Number(v) || 0)).catch(() => setHiddenUntil(0)); }, []);
  if (demo || hiddenUntil === null || now < hiddenUntil || Object.keys(data.days).length < SUPPORT_AFTER_DAYS) return null;
  const later = () => { const until = Date.now() + SUPPORT_PAUSE_MS; setHiddenUntil(until); void AsyncStorage.setItem(SUPPORT_KEY, String(until)).catch(() => {}); };
  return (
    <Card>
      <Kicker>{t('Do you like MOOP?')}</Kicker>
      <Text style={[S.text, { marginTop: 4 }]}>{t('MOOP is free, with no ads and no subscription. I am collecting for the iPhone version: Apple charges 99 USD a year to publish it.')}</Text>
      <Text style={[S.dim, { marginTop: 6 }]}>{t('If MOOP is useful to you, you can send a small gift. Thank you!')}</Text>
      <View style={[S.row, { marginTop: 10 }]}>
        <Btn small primary style={{ flex: 1 }} label={t('Support MOOP')} onPress={() => void Linking.openURL(supportUrl())} />
        <Btn small style={{ flex: 1 }} label={t('Not now')} onPress={later} />
      </View>
    </Card>
  );
}

const BATTERY_KEY = 'moop-battery-hidden-until';
const STALE_MS = 8 * 3_600_000;

/**
 * When the band was not read for eight hours though reading in the background is on: Android most likely puts MOOP to sleep.
 * Leads to the battery settings; "Not now" hides it for a week.
 */
const FIRMWARE_KEY = 'moop-firmware-hidden';

/**
 * A newer firmware for the band than it has (data/firmware.ts): MOOP cannot install it, the band's official app can. Hidden for
 * that version once the owner says so; the next version shows again.
 */
/** The band answered that its steps and sleep algorithm has no valid licence: without it there are no steps or sleep at all. */
export function LicenceCard({ data }: { data: Data }) {
  const { C, S } = useTheme();
  if (data.band.gomoreKey !== false) return null;
  return (
    <Card style={{ borderColor: C.warn }}>
      <Kicker>{t('Steps and sleep are off on the band')}</Kicker>
      <Text style={[S.text, { marginTop: 4 }]}>{t('The band\'s licence for its steps and sleep algorithm is not valid, so the band counts no steps, calories or sleep. Only the band\'s official app can renew it: open Da Halo with the band once, then force-stop it so MOOP can reach the band again.')}</Text>
    </Card>
  );
}

export function FirmwareCard({ data }: { data: Data }) {
  const { C, S } = useTheme();
  const newer = firmwareUpdate(data.band.firmware);
  const [hidden, setHidden] = useState<string | null | undefined>(undefined);
  useEffect(() => { void AsyncStorage.getItem(FIRMWARE_KEY).then(setHidden).catch(() => setHidden(null)); }, []);
  if (!newer || hidden === undefined || hidden === newer) return null;
  const hide = () => { setHidden(newer); void AsyncStorage.setItem(FIRMWARE_KEY, newer).catch(() => {}); };
  return (
    <Card style={{ borderColor: C.teal }}>
      <Kicker>{t('Firmware update for the band')}</Kicker>
      <Text style={[S.text, { marginTop: 4 }]}>{t('Version {v} is out; your band has {cur}.', { v: newer, cur: parseFirmware(data.band.firmware)?.version ?? '?' })}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        <Btn small primary label={t('Update the band')} onPress={() => router.push('/firmware')} />
        <Btn small label={t('Hide until the next version')} onPress={hide} />
      </View>
    </Card>
  );
}

export function BatteryCard({ data, demo }: { data: Data; demo: boolean }) {
  const { C, S } = useTheme();
  const [state, setState] = useState<{ wanted: boolean; hiddenUntil: number } | null>(null);
  useEffect(() => {
    void Promise.all([backgroundWanted(), AsyncStorage.getItem(BATTERY_KEY)]).then(([wanted, v]) => setState({ wanted, hiddenUntil: Number(v) || 0 })).catch(() => {});
  }, []);
  const last = data.band.lastSync;
  const now = useClock('hour');
  if (!batteryGuide || demo || !state || !state.wanted || !data.band.id || !last || now < state.hiddenUntil || now - last < STALE_MS) return null;
  const later = () => { const until = Date.now() + 7 * 86_400_000; setState({ ...state, hiddenUntil: until }); void AsyncStorage.setItem(BATTERY_KEY, String(until)).catch(() => {}); };
  return (
    <Card style={{ borderColor: C.warn }}>
      <Kicker>{t('Not read for {h} h', { h: Math.floor((now - last) / 3_600_000) })}</Kicker>
      <Text style={[S.text, { marginTop: 4 }]}>{t('Android probably puts MOOP to sleep in the background, so the band is not read.')}</Text>
      <Text style={[S.dim, { marginTop: 6 }]}>{t('In the battery settings set MOOP to "Unrestricted" (or "Don\'t optimize"). On Xiaomi also allow Autostart, on Samsung remove MOOP from Sleeping apps.')}</Text>
      <View style={[S.row, { marginTop: 10 }]}>
        <Btn small primary style={{ flex: 1 }} label={t('Open battery settings')} onPress={() => void openBatterySettings()} />
        <Btn small style={{ flex: 1 }} label={t('Not now')} onPress={later} />
      </View>
    </Card>
  );
}

const HEART_KEY = 'moop-heart-hidden-until';
/** The interval heart rate is turned on with, in units of 5 minutes: every 10 minutes, as the Balanced profile has it. */
const HEART_ON = 2;

/** Heart rate the band no longer measures by itself (data/heartWatch.ts), with the button that turns it on again. */
export function HeartCard({ data, demo }: { data: Data; demo: boolean }) {
  const { C, S } = useTheme();
  const conn = useApp((s) => s.conn);
  const now = useClock('hour');
  const [hiddenUntil, setHiddenUntil] = useState<number | null>(null);
  useEffect(() => { void AsyncStorage.getItem(HEART_KEY).then((v) => setHiddenUntil(Number(v) || 0)).catch(() => setHiddenUntil(0)); }, []);
  const problem = useMemo(() => (demo ? null : heartProblem(data)), [data, demo]);
  if (!problem || hiddenUntil === null || (problem === 'silent' && now < hiddenUntil)) return null;
  const n = data.band.timing.hr;
  const later = () => { const until = Date.now() + 3 * 86_400_000; setHiddenUntil(until); void AsyncStorage.setItem(HEART_KEY, String(until)).catch(() => {}); };
  return (
    <Card style={{ borderColor: C.warn }}>
      <Kicker>{t(problem === 'off' ? 'Heart rate is not measured' : 'Heart rate is missing')}</Kicker>
      <Text style={[S.text, { marginTop: 4 }]}>{problem === 'off'
        ? t('Automatic heart rate is switched off on the band, so there is no resting heart rate, recovery or strain.')
        : t('The band counts steps but has sent no heart rate for over 12 hours. Wear it a finger above the wrist bone, snug, with the sensor clean, or turn the measuring on again.')}</Text>
      {conn !== 'on' && n !== 255 ? <Text style={[S.dim, { marginTop: 6 }]}>{t('Can be changed only with the band connected.')}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {n !== 255 ? <Btn small primary disabled={conn !== 'on'} label={t('Turn on measuring')} onPress={() => void setTiming('hr', n || HEART_ON)} /> : null}
        <Btn small label={problem === 'off' ? t('Keep it off') : t('Not now')} onPress={problem === 'off' ? keepHrOff : later} />
      </View>
    </Card>
  );
}

/** The day in a few sentences made on the phone (data/dayWords.ts); left out when there is hardly anything to say. */
export function WordsCard({ data, day, today }: { data: Data; day: string; today: string }) {
  const { S } = useTheme();
  const words = useMemo(() => dayWords(data, day, today), [data, day, today]);
  if (words.length < 2) return null;
  return (
    <Card>
      <Kicker>{t('The day in words')}</Kicker>
      <Text style={[S.text, { marginTop: 4 }]}>{words.map((w) => t(w.text, Object.fromEntries(Object.entries(w.vars).map(([k, v]) => [k, typeof v === 'number' ? num(v) : v])))).join(' ')}</Text>
      <Text style={[S.dim, { marginTop: 6, fontSize: 11 }]}>{t('Put together on this device from your numbers, without AI.')}</Text>
    </Card>
  );
}

/** The way to guided breathing (app/relax.tsx). */
export function RelaxCard() {
  const { S } = useTheme();
  return (
    <Card onPress={() => router.push('/relax')} label={t('Calm down')}>
      <Kicker chevron>{t('Calm down')}</Kicker>
      <Text style={S.dim}>{t('A few minutes of slow breathing; the band buzzes when to breathe in and out.')}</Text>
    </Card>
  );
}

/** Today's header strip: seven days, each with its recovery as a small ring in the colour of its band; a tap opens that day. */
export function WeekStrip({ data, day, onChange }: { data: Data; day: string; onChange: (d: string) => void }) {
  const { C, S, design } = useTheme();
  const today = useToday();
  const week = useMemo(() => weekOf(day, today), [day, today]);
  const recs = useMemo(() => week.map((k) => recoveryOf(data, k)?.score ?? null), [data, week]);
  const r = 16;
  const active = design === 'performance' ? C.primary : C.text;
  const activeText = design === 'performance' ? C.onPrimary : C.bg;
  const around = 2 * Math.PI * r;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
      {week.map((k, i) => {
        const on = k === day;
        const rec = recs[i];
        const color = on ? activeText : C.text;
        const date = new Date(`${k}T12:00:00`);
        const name = date.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
        return (
          <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={rec === null ? name : `${name}: ${t('Recovery')} ${rec} %`}
            onPress={() => { if (!on) { tick(); onChange(k); } }}
            style={({ pressed }) => ({ flex: 1, maxWidth: 56, alignItems: 'center', gap: 2, paddingVertical: 6, borderRadius: design === 'performance' ? 9 : 22, backgroundColor: on ? active : 'transparent', opacity: pressed ? 0.6 : 1 })}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[S.dim, { fontSize: 13, color: on ? activeText : C.dim, fontWeight: on ? '700' : '400' }]}>{date.toLocaleDateString(LOCALE, { weekday: 'short' })}</Text>
            <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={36} height={36} style={{ position: 'absolute' }}>
                <Circle cx={18} cy={18} r={r} stroke={on ? activeText : C.track} strokeWidth={2} opacity={on ? 0.3 : 1} fill="none" />
                {rec !== null ? <Circle cx={18} cy={18} r={r} stroke={on ? activeText : C[recoveryTone(rec)]} strokeWidth={2} fill="none" strokeLinecap="round"
                  strokeDasharray={`${(around * Math.max(2, rec)) / 100} ${around}`} transform="rotate(-90 18 18)" /> : null}
              </Svg>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[S.number, { fontSize: 17, fontWeight: '600', color }]}>{date.getDate()}</Text>
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 11, color: on ? activeText : C.dim }}>{rec === null ? '·' : `${rec}%`}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The question of the day: at most one, only when the data looks off, and less often when left unanswered (data/questions.ts).
 * After a bad morning the habits of the day before go into the journal; "feeling ill" goes into today's.
 */
export function QuestionCard({ data, day, today }: { data: Data; day: string; today: string }) {
  const { C, S, design } = useTheme();
  const q = useMemo(() => (day === today ? questionOfDay(data, today, data.questions ?? FRESH) : null), [data, day, today]);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => { if (q) questionShown(q, today); }, [q, today]);
  if (!q) return null;
  const chip = (on: boolean) => ({ minHeight: 36, justifyContent: 'center' as const, paddingHorizontal: 12, borderRadius: design === 'performance' ? 8 : 999, backgroundColor: on ? C.pill : C.card2 });
  const footer = (
    <View style={[S.row, { marginTop: 10, flexWrap: 'wrap', gap: 4 }]}>
      <Pressable accessibilityRole="button" hitSlop={6} onPress={() => putOffQuestion(q, today)} style={{ paddingVertical: 6, paddingHorizontal: 4 }}><Text style={S.dim}>{t('Not now')}</Text></Pressable>
      <Text style={S.dim}>·</Text>
      <Pressable accessibilityRole="button" hitSlop={6} onPress={() => answerQuestion(q, today, null, true)} style={{ paddingVertical: 6, paddingHorizontal: 4 }}><Text style={S.dim}>{t('Don\'t ask this')}</Text></Pressable>
    </View>
  );
  return (
    <Card style={{ borderColor: C.violet }}>
      <Kicker>{t('Question of the day')}</Kicker>
      {q.kind === 'causes' ? (
        <>
          <Text style={[S.text, { marginTop: 4 }]}>{t('Your resting heart rate is {n} above usual.', { n: q.restingUp })} {t('Which of these was there yesterday?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {CAUSES.map((id) => {
              const on = picked.includes(id);
              const label = HABITS.find(([h]) => h === id)?.[1] ?? id;
              return (
                <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => { tick(); setPicked((p) => (on ? p.filter((x) => x !== id) : [...p, id])); }} style={chip(on)}>
                  <Text style={{ color: on ? C.pillText : C.text, fontSize: 13, fontWeight: on ? '600' : '400' }}>{on ? `✓ ${t(label)}` : t(label)}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[S.row, { marginTop: 10 }]}>
            <Btn small primary style={{ flex: 1 }} label={picked.length ? t('Save') : t('None of them')} onPress={() => { success(); answerQuestion(q, today, { day: q.day, ids: picked }); }} />
            <Btn small style={{ flex: 1 }} label={t('I don\'t know')} onPress={() => answerQuestion(q, today, null)} />
          </View>
          <Text style={[S.dim, { marginTop: 6 }]}>{t('It goes into the journal for that day; Trends then show what goes with your recovery.')}</Text>
        </>
      ) : (
        <>
          <Text style={[S.text, { marginTop: 4 }]}>{t('Your resting heart rate has been above usual for the second day, today by {n}. Are you feeling ill?', { n: q.restingUp })}</Text>
          <View style={[S.row, { marginTop: 10 }]}>
            <Btn small primary style={{ flex: 1 }} label={t('Yes')} onPress={() => answerQuestion(q, today, { day: q.day, ids: ['sick'] })} />
            <Btn small style={{ flex: 1 }} label={t('No')} onPress={() => answerQuestion(q, today, null)} />
          </View>
          <Text style={[S.dim, { marginTop: 6 }]}>{t('With a yes, Today advises rest instead of training. MOOP is not a medical device.')}</Text>
        </>
      )}
      {footer}
    </Card>
  );
}
