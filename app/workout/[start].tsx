import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { timesEditable } from '@/src/data/efforts';
import { deleteEntry, useApp } from '@/src/state/store';
import { hrZones, stats } from '@/src/data/scores';
import { Line, Shares } from '@/src/ui/charts';
import { t } from '@/src/ui/i18n';
import { Btn, Card, ConfirmDelete, dateTime, duration, km, num, Screen, sport, Stat } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

/** Three tiles a row with a fixed basis: Stat's flex: 1 in a wrapping row made Android stretch the first row and lay the card
 * after it over the second (as the sleep screen's tiles do). */
const TILE = { flexBasis: '30%', flexGrow: 1 } as const;

export default function Workout() {
  const { C, S } = useTheme();
  const p = useLocalSearchParams<{ start?: string }>();
  const w = useApp((s) => s.data.workouts.find((x) => String(x.start) === p.start));
  const age = useApp((s) => new Date().getFullYear() - s.data.profile.birthYear);
  if (!w) return <Screen title={t('Workouts')} back><Text style={S.dim}>{t('Record not found.')}</Text></Screen>;
  const st = stats(w.hr);
  // the band keeps one heart-rate value per 10 seconds of a workout; a detected activity has one a minute
  const zones = w.zones ?? hrZones(w.hr, age, w.detected ? 1 : w.manual || w.fromHeartRate ? 5 : 1 / 6).map((v) => Math.round(v));
  // hours of movement the band could not take the heart rate of (data/efforts.ts)
  const lost = timesEditable(w) && w.steps > 0 && !w.hr.some(Boolean);
  return (
    <Screen title={sport(w.type)} back>
      <Text style={S.dim}>{dateTime(w.start)} · {duration(w.seconds)}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 }}>
        <Stat style={TILE} label={t('Energy')} value={`${num(w.kcal)} kcal`} />
        <Stat style={TILE} label={t('Steps')} value={num(w.steps)} />
        <Stat style={TILE} label={t('Distance')} value={w.distanceM ? km(w.distanceM) : '–'} />
        <Stat style={TILE} label={t('Average')} value={st?.avg ?? w.avgHr ? `${st?.avg ?? w.avgHr} bpm` : '–'} />
        <Stat style={TILE} label={t('Highest')} value={st?.max ? `${st.max} bpm` : '–'} />
        <Stat style={TILE} label={t('Lowest')} value={st?.min ? `${st.min} bpm` : '–'} />
      </View>
      {w.hr.length > 1 && !lost ? <Card><Text style={S.h2}>{t('Heart rate during the workout')}</Text><Line values={w.hr} color={C.hr} unit="bpm" label={t('Heart rate during the workout')} /></Card> : null}
      {zones.some(Boolean) ? <Card><Text style={S.h2}>{t('Heart rate zones')}</Text><Shares parts={zones.map((v, i) => ({ label: t(['Light', 'Fat burn', 'Aerobic', 'Anaerobic', 'Maximum'][i]), value: v, color: C.zones[i], text: `${v} min` }))} /></Card> : null}
      {w.detected ? <Text style={S.dim}>{t('The band recognised this activity by itself.')}</Text> : null}
      {lost ? <Text style={S.dim}>{t('The band could not measure your heart rate here; the energy is worked out from the steps.')}</Text> : null}
      {w.manual && !lost ? <Text style={S.dim}>{t('Added by you; heart rate from the band\'s readings every 5 minutes.')}</Text> : null}
      <Btn style={{ marginTop: 10 }} label={timesEditable(w) ? t('Change the workout') : t('Change the sport')} onPress={() => router.push({ pathname: '/workout-edit', params: { start: String(w.start) } })} />
      {w.fromHeartRate && !lost ? <Text style={S.dim}>{t('Named by you from a stretch of raised heart rate; the heart rate is the band\'s reading every 5 minutes.')}</Text> : null}
      <ConfirmDelete label={t('Delete this workout')} note={t('The workout is deleted in MOOP and the band will not bring it back. A copy already sent to Health Connect stays there; delete it in Health Connect if you want.')}
        onDelete={() => { deleteEntry('workout', w.start); router.back(); }} />
    </Screen>
  );
}
