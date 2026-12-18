// The journal over time: how often each habit and migraine came up in the last 30 days, and every day with what was ticked;
// a tap on a day opens the same editor as on Today, so older days can be filled in or corrected.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { HABITS } from '@/src/data/habits';
import { addDays } from '@/src/data/model';
import { useData } from '@/src/state/useData';
import { useToday } from '@/src/ui/clock';
import { JournalCard } from '@/src/ui/dayCards';
import { LOCALE, t } from '@/src/ui/i18n';
import { Icon } from '@/src/ui/icons';
import { Card, Kicker, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const SPAN = 30;
const LABEL = Object.fromEntries(HABITS) as Record<string, string>;
const LEVEL = ['', 'Mild', 'Moderate', 'Severe'];

export default function Journal() {
  const { C, S } = useTheme();
  const data = useData();
  const today = useToday();
  const [open, setOpen] = useState<string | null>(null);
  const days = Array.from({ length: SPAN }, (_, i) => addDays(today, -i));
  const counts = HABITS.map(([id]) => [id, days.filter((k) => data.tags[k]?.tags.includes(id)).length] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const migraineDays = days.filter((k) => (data.migraine?.[k] ?? 0) > 0).length;
  const filled = days.filter((k) => data.tags[k] || data.migraine?.[k] !== undefined).length;
  return (
    <Screen title={t('Journal')} back>
      <Card>
        <Kicker>{t('Last {n} days', { n: SPAN })}</Kicker>
        <Text style={[S.dim, { marginTop: 4 }]}>{t('Filled in on {n} of {all} days', { n: filled, all: SPAN })}{migraineDays ? ` · ${t('days with migraine: {n}', { n: migraineDays })}` : ''}</Text>
        {counts.length ? counts.map(([id, n]) => (
          <View key={id} style={[S.between, { marginTop: 8 }]}>
            <Text style={[S.text, { flex: 1 }]}>{t(LABEL[id])}</Text>
            <View style={{ width: 90, height: 6, borderRadius: 3, backgroundColor: C.track, overflow: 'hidden' }}><View style={{ width: `${(n / SPAN) * 100}%`, height: 6, backgroundColor: C.violet }} /></View>
            <Text style={[S.dim, { width: 34, textAlign: 'right' }]}>{n}×</Text>
          </View>
        )) : <Text style={[S.dim, { marginTop: 8 }]}>{t('Nothing ticked yet. Tap a day below to fill it in.')}</Text>}
      </Card>

      {days.map((k) => {
        const entry = data.tags[k];
        const level = data.migraine?.[k] ?? 0;
        const migraineFilled = data.migraine?.[k] !== undefined;
        const name = new Date(`${k}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'numeric' });
        if (open === k) return <View key={k}><Pressable accessibilityRole="button" onPress={() => setOpen(null)} style={{ paddingTop: 8, paddingHorizontal: 4 }}><Text style={[S.title]}>{k === today ? t('Today') : name} ▴</Text></Pressable><JournalCard data={data} day={k} /></View>;
        return (
          <Pressable key={k} accessibilityRole="button" accessibilityLabel={`${name}: ${t('edit')}`} onPress={() => setOpen(k)}
            style={({ pressed }) => [S.card, { marginVertical: 3, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.7 }]}>
            <Text style={[S.text, { width: 78, fontWeight: '500' }]}>{k === today ? t('Today') : name}</Text>
            <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {level ? <Text style={{ fontSize: 12, fontWeight: '700', color: C.danger, backgroundColor: C.dangerBg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' }}>{t('Migraine')}: {t(LEVEL[level])}</Text> : null}
              {entry?.tags.map((id) => <Text key={id} style={{ fontSize: 12, color: C.pillText, backgroundColor: C.pill, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' }}>{t(LABEL[id] ?? id)}</Text>)}
              {entry && !entry.tags.length && !level ? <Text style={S.dim}>{t('none of them')}</Text> : null}
              {!entry && !migraineFilled ? <Text style={[S.dim, { color: C.faint }]}>{t('not filled in')}</Text> : null}
            </View>
            <Icon name="next" size={16} color={C.faint} />
          </Pressable>
        );
      })}
    </Screen>
  );
}
