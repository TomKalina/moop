// Calm down: guided breathing. A circle grows on the breath in and shrinks on the breath out, and the band buzzes at the start
// of each phase, so it works with closed eyes and the phone aside (the phone buzzes when no band is connected). With a band the
// heart rate is measured before and after.
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { fullness, phaseAt, RHYTHMS, type Phase } from '@/src/data/breath';
import { measure, pulse, useApp } from '@/src/state/store';
import { success, tick } from '@/src/ui/haptics';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Screen, Seg } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

const MINUTES = [1, 3, 5];
const WORD: Record<Phase, string> = { in: 'Breathe in', hold: 'Hold', out: 'Breathe out', rest: 'Hold' };

export default function Relax() {
  const conn = useApp((s) => s.conn);
  const spot = useApp((s) => s.measure);
  const [rhythm, setRhythm] = useState(RHYTHMS[0].id);
  const [minutes, setMinutes] = useState(3);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [hr, setHr] = useState<{ before?: number; after?: number }>({});
  const want = useRef<'before' | 'after' | null>(null);
  const lastPhase = useRef(-1);
  const reduced = useReducedMotion();
  const size = useSharedValue(0.35);
  const r = RHYTHMS.find((x) => x.id === rhythm) ?? RHYTHMS[0];
  const total = minutes * 60_000;
  const running = startedAt !== null && now - startedAt < total;
  const done = startedAt !== null && !running;

  // a measured heart rate goes to the side that asked for it
  useEffect(() => {
    if (spot?.kind === 'hr' && spot.value && want.current) { const side = want.current; want.current = null; setHr((h) => ({ ...h, [side]: spot.value })); }
  }, [spot]);

  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    if (!running || startedAt === null) return;
    const p = phaseAt(r, now - startedAt);
    const key = p.round * 10 + p.index;
    if (key !== lastPhase.current) {
      lastPhase.current = key;
      // a buzz at the start of each breath in and out; the band, or the phone without one
      if (p.phase === 'in' || p.phase === 'out') void pulse().then((sent) => { if (!sent) tick(); });
      const len = r.phases[p.index].s * 1000;
      size.value = withTiming(0.35 + 0.65 * fullness(p.phase, 1), { duration: reduced ? 0 : len });
    }
  }, [now, running, startedAt, r, size, reduced]);

  useEffect(() => {
    if (!done) return;
    success();
    if (conn === 'on') { want.current = 'after'; void measure('hr'); }
  // once, when the time is up
  }, [done]);

  const start = () => {
    setHr({});
    lastPhase.current = -1;
    size.value = 0.35;
    if (conn === 'on') { want.current = 'before'; void measure('hr'); }
    setStartedAt(Date.now());
    setNow(Date.now());
  };
  const circle = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }));
  const p = startedAt !== null ? phaseAt(r, now - startedAt) : null;
  const left = startedAt !== null ? Math.max(0, total - (now - startedAt)) : total;

  return (
    <Screen title={t('Calm down')} back>
      {!running ? (
        <Card>
          <Text style={S.h2}>{t('Breathing')}</Text>
          <Seg label={t('Breathing')} value={rhythm} options={RHYTHMS.map((x) => ({ value: x.id, label: t(x.label) }))} onChange={setRhythm} />
          <Text style={[S.dim, { marginTop: 8 }]}>{t(r.about)}</Text>
          <Text style={[S.h2, { marginTop: 14 }]}>{t('Length')}</Text>
          <Seg label={t('Length')} value={minutes} options={MINUTES.map((m) => ({ value: m, label: `${m} min` }))} onChange={setMinutes} />
          <Btn primary style={{ marginTop: 14 }} label={t('Start')} onPress={start} />
          <Text style={[S.dim, { marginTop: 8 }]}>{conn === 'on' ? t('The band buzzes when to breathe in and out, so you can close your eyes.') : t('Without a connected band the phone buzzes instead.')}</Text>
        </Card>
      ) : null}
      {startedAt !== null ? (
        <View style={{ alignItems: 'center', marginVertical: 16 }}>
          <View style={{ width: 260, height: 260, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={[{ position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: C.teal, opacity: 0.22 }, circle]} />
            <Animated.View style={[{ position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 2, borderColor: C.teal }, circle]} />
            <Text style={[S.big, { fontSize: 26 }]} accessibilityLiveRegion="polite">{running && p ? t(WORD[p.phase]) : t('Done')}</Text>
          </View>
          {running ? <Text style={[S.dim, { marginTop: 12 }]}>{Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</Text> : null}
          {running ? <Btn small style={{ marginTop: 12 }} label={t('Stop')} onPress={() => setStartedAt(null)} /> : null}
        </View>
      ) : null}
      {hr.before || hr.after ? (
        <Card>
          <Text style={S.h2}>{t('Heart rate')}</Text>
          <Text style={S.text}>{t('Before')} {hr.before ?? '…'} bpm → {t('after')} {hr.after ?? (done ? '…' : '–')} bpm</Text>
        </Card>
      ) : null}
      {done ? <Btn label={t('Again')} onPress={start} /> : null}
      <Text style={[S.dim, { marginTop: 8 }]}>{t('Slow breathing helps many people relax. It is no treatment; if you feel dizzy, breathe normally.')}</Text>
    </Screen>
  );
}
