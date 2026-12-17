import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { saveGoals, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';
import { NumField } from './profile';

export default function Goals() {
  const { S } = useTheme();
  const saved = useApp((s) => s.data.goals);
  const [g, setG] = useState(saved);
  const ok = g.steps >= 1000 && g.steps <= 100_000 && g.kcal >= 50 && g.kcal <= 10_000 && g.minutes >= 5 && g.minutes <= 600 && g.distanceM >= 500 && g.distanceM <= 100_000;
  return (
    <Screen title={t('Daily goals')} back>
      <Card>
        <NumField label={t('Steps')} value={g.steps} onChange={(steps) => setG({ ...g, steps })} />
        <NumField label={`${t('Energy')} (kcal)`} value={g.kcal} onChange={(kcal) => setG({ ...g, kcal })} />
        <NumField label={`${t('Movement')} (min)`} value={g.minutes} onChange={(minutes) => setG({ ...g, minutes })} />
        <NumField label={`${t('Distance')} (m)`} value={g.distanceM} onChange={(distanceM) => setG({ ...g, distanceM })} />
      </Card>
      <Btn primary disabled={!ok} label={t('Save')} onPress={() => void saveGoals(g).then(() => router.back())} />
      <Text style={[S.dim, { marginTop: 8 }]}>{t('The band vibrates when you reach a goal.')}</Text>
    </Screen>
  );
}
