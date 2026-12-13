// Cards of the Today screen that stand on their own: the day's strain with tonight's sleep need, the habit journal, and the way
// to the AI assistant.
import { router, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { HABITS } from '../data/habits.ts';
import type { Data } from '../data/model.ts';
import { sleepNeed, strainOf, type StrainLevel } from '../data/strain.ts';
import { loadAi } from '../state/ai.ts';
import { logNoHabits, setHabit } from '../state/store.ts';
import { tick } from './haptics.ts';
import { t } from './i18n.ts';
import { Btn, Card, hm, Kicker } from './kit.tsx';
import { C, S } from './theme.ts';

const STRAIN_TEXT: Record<StrainLevel, string> = { light: 'Light strain', moderate: 'Moderate strain', high: 'High strain', veryHigh: 'Very high strain' };

/** Strain 0–100 as a bar, and how long to sleep tonight with the reasons. Only for today: the need is about the coming night. */
export function StrainCard({ data, day, today }: { data: Data; day: string; today: string }) {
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
      <Kicker color={C.coral}>{t('Strain and sleep')}</Kicker>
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

/** Ticks for the day's habits; after some weeks Trends shows how each goes with the next night and morning. */
export function JournalCard({ data, day }: { data: Data; day: string }) {
  const entry = data.tags[day];
  const on = new Set(entry?.tags ?? []);
  return (
    <Card>
      <Kicker color={C.violet}>{t('Journal')}</Kicker>
      <Text style={[S.dim, { marginBottom: 8 }]}>{t('Tick what was part of this day. After a few weeks Trends shows how each habit goes with your sleep and recovery.')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {HABITS.map(([id, label]) => {
          const active = on.has(id);
          return (
            <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked: active }} onPress={() => { tick(); setHabit(day, id, !active); }}
              style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: active ? C.violet : C.line, backgroundColor: active ? C.pill : C.card2 }}>
              <Text style={{ color: active ? C.pillText : C.text, fontSize: 13, fontWeight: active ? '600' : '400' }}>{t(label)}</Text>
            </Pressable>
          );
        })}
      </View>
      {entry ? <Text style={[S.dim, { marginTop: 8 }]}>{on.size ? t('Saved for this day.') : t('Saved: none of them.')}</Text>
        : <Btn small style={{ marginTop: 10, alignSelf: 'flex-start' }} label={t('None of them today')} onPress={() => logNoHabits(day)} />}
    </Card>
  );
}

/** Invites to the AI assistant: a one-tap report once a key is set, else what it does and how to start. */
export function AiCard() {
  const focused = useIsFocused();
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => { if (focused) void loadAi().then((s) => setReady(!!s.apiKey)).catch(() => setReady(false)); }, [focused]);
  if (ready === null) return null;
  return (
    <Card>
      <Kicker color={C.teal}>{t('AI assistant')}</Kicker>
      {ready ? (
        <>
          <Text style={[S.dim, { marginBottom: 8 }]}>{t('Your data explained in plain words, with a tip for today.')}</Text>
          <View style={[S.row, { flexWrap: 'wrap' }]}>
            <Btn small primary label={t('Report of today')} onPress={() => router.push({ pathname: '/ai', params: { task: 'day' } })} />
            <Btn small label={t('Report of the week')} onPress={() => router.push({ pathname: '/ai', params: { task: 'week' } })} />
            <Btn small label={t('Ask')} onPress={() => router.push('/ai')} />
          </View>
        </>
      ) : (
        <>
          <Text style={[S.text, { marginBottom: 4 }]}>{t('Let an AI explain your sleep, recovery and training.')}</Text>
          <Text style={[S.dim, { marginBottom: 8 }]}>{t('A daily report, the week against the week before, and answers to your questions. With your own key (OpenRouter); nothing is sent until you tap.')}</Text>
          <Btn small label={t('Set up the AI assistant')} style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/ai')} />
        </>
      )}
    </Card>
  );
}
