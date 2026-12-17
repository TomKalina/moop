// Happy Band: vibration rhythms of the band (pulse, heartbeat, wave, rising, steady) at a chosen strength, for a chosen time.
// The band can only buzz on and off (its "find the band" buzzing) at strength 1–3, so a rhythm is that switched in time
// (data/vibes.ts). The owner's own vibration strength is put back afterwards; the rhythm stops by itself when the time is up or
// the screen is left.
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { levelOf, VIBES } from '@/src/data/vibes';
import { useApp, vibe } from '@/src/state/store';
import { tick } from '@/src/ui/haptics';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Screen, Seg } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const MINUTES = [5, 10, 15];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Happy() {
  const { C, S } = useTheme();
  const conn = useApp((s) => s.conn);
  const demo = useApp((s) => s.demo);
  const ownLevel = useApp((s) => s.data.band.vibration);
  const [vibeId, setVibeId] = useState(VIBES[1].id);
  const [strength, setStrength] = useState<1 | 2 | 3>(3);
  const [minutes, setMinutes] = useState(10);
  const [running, setRunning] = useState(false);
  const run = useRef(0);
  const [left, setLeft] = useState(0);
  const v = VIBES.find((x) => x.id === vibeId) ?? VIBES[0];
  const ready = conn === 'on' && !demo;

  const stop = async () => {
    run.current++;
    setRunning(false);
    await vibe(false, ownLevel ?? 2);
  };

  const start = async () => {
    const id = ++run.current;
    setRunning(true);
    tick();
    const end = Date.now() + minutes * 60_000;
    let level = 0;
    for (let round = 0; run.current === id && Date.now() < end; round++) {
      for (const step of v.steps(round)) {
        if (run.current !== id || Date.now() >= end) break;
        const want = levelOf(step, strength);
        // the strength is sent only when it changes; the buzzing is switched every step (and renewed on long ones)
        await vibe(step.on, step.on && want !== level ? want : undefined);
        if (step.on) level = want;
        setLeft(end - Date.now());
        await sleep(step.ms);
      }
    }
    if (run.current === id) await stop();
  };

  // leaving the screen stops the band
  useEffect(() => () => { run.current++; void vibe(false, ownLevel ?? 2); }, [ownLevel]);

  return (
    <Screen title="Happy Band" back>
      <Card>
        <Text style={S.h2}>{t('Rhythm')}</Text>
        <Seg label={t('Rhythm')} value={vibeId} options={VIBES.map((x) => ({ value: x.id, label: t(x.label) }))} onChange={(x) => { setVibeId(x); if (running) void stop(); }} />
        <Text style={[S.dim, { marginTop: 8 }]}>{t(v.about)}</Text>
        <Text style={[S.h2, { marginTop: 14 }]}>{t('Strength')}</Text>
        <Seg label={t('Strength')} value={strength} options={[{ value: 1, label: t('Weak') }, { value: 2, label: t('Medium') }, { value: 3, label: t('Strong') }]} onChange={(x) => setStrength(x as 1 | 2 | 3)} />
        <Text style={[S.h2, { marginTop: 14 }]}>{t('Length')}</Text>
        <Seg label={t('Length')} value={minutes} options={MINUTES.map((m) => ({ value: m, label: `${m} min` }))} onChange={setMinutes} />
        <Btn primary style={{ marginTop: 16 }} disabled={!ready} label={running ? t('Stop') : t('Start')} onPress={() => void (running ? stop() : start())} />
        {running ? <Text style={[S.dim, { textAlign: 'center', marginTop: 8 }]}>{Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</Text> : null}
        {!ready ? <Text style={[S.dim, { marginTop: 8, color: C.warn }]}>{t('Connect the band first.')}</Text> : null}
      </Card>
      <View style={{ paddingHorizontal: 4 }}>
        <Text style={S.dim}>{t('The band can only buzz on and off at three strengths, so the rhythms are made of that. It stops by itself when the time is up or when you leave this screen, and your own vibration strength is set back.')}</Text>
        <Text style={[S.dim, { marginTop: 6 }]}>{t('Long buzzing drains the band\'s battery faster and can make it warm.')}</Text>
      </View>
    </Screen>
  );
}
