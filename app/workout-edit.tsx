// Adding a workout by hand, or changing one: its sport, and for one added by hand or named from heart rate, its day and times.
// The heart rate, steps and energy come from what the band measured all day in that time.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { timesEditable } from '@/src/data/efforts';
import { addDays, dayKey, dayStart } from '@/src/data/model';
import { saveWorkout, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, DayNav, Screen, SportPicker } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const pad = (n: number) => String(n).padStart(2, '0');
const clockOf = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** "18:05" or "1805" → minutes after midnight; null when it is no time of day. */
function parseClock(text: string): number | null {
  const m = /^\s*(\d{1,2})\s*[:.]?\s*(\d{2})\s*$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export default function WorkoutEdit() {
  const { C, S } = useTheme();
  const p = useLocalSearchParams<{ start?: string }>();
  const old = useApp((s) => (p.start ? s.data.workouts.find((x) => String(x.start) === p.start) ?? null : null));
  const favourites = useApp((s) => s.data.sports);
  const now = Date.now();
  const [type, setType] = useState(old?.type ?? favourites?.[0] ?? 13);
  const [day, setDay] = useState(dayKey(old?.start ?? now));
  const [from, setFrom] = useState(old ? clockOf(old.start) : clockOf(now - 3_600_000));
  const [minutes, setMinutes] = useState(old ? String(Math.round((old.end - old.start) / 60_000)) : '60');
  const movable = !old || timesEditable(old);
  const startMin = parseClock(from);
  const length = Number(minutes);
  const start = startMin === null ? NaN : dayStart(day) + startMin * 60_000;
  const end = start + length * 60_000;
  const problem = !movable ? null
    : startMin === null ? t('Write the start as hours and minutes, e.g. 18:05.')
      : !(length >= 5 && length <= 600) ? t('The length is 5 to 600 minutes.')
        : end > now ? t('The workout cannot end in the future.') : null;
  const save = () => {
    saveWorkout(old, type, movable ? start : old!.start, movable ? end : old!.end);
    router.back();
  };
  return (
    <Screen title={old ? t('Change the workout') : t('Add a workout')} back>
      <Card>
        <Text style={[S.h2, { marginBottom: 6 }]}>{t('Sport')}</Text>
        <SportPicker value={type} onChange={setType} favourites={favourites} fallback={[type]} />
      </Card>
      {movable ? (
        <Card>
          <Text style={[S.h2, { marginBottom: 4 }]}>{t('When')}</Text>
          <DayNav day={day} onChange={(d) => setDay(d > dayKey(now) ? dayKey(now) : d < addDays(dayKey(now), -400) ? day : d)} />
          <View style={[S.row, { marginTop: 6 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[S.dim, { marginBottom: 4 }]}>{t('Start')}</Text>
              <TextInput accessibilityLabel={t('Start')} style={S.input} value={from} onChangeText={setFrom} placeholder="18:00" placeholderTextColor={C.faint} keyboardType="numbers-and-punctuation" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[S.dim, { marginBottom: 4 }]}>{t('Length (min)')}</Text>
              <TextInput accessibilityLabel={t('Length (min)')} style={S.input} value={minutes} onChangeText={(v) => setMinutes(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
            </View>
          </View>
          <Text style={[S.dim, { marginTop: 8 }]}>{t('Heart rate, steps and energy are taken from what the band measured in that time.')}</Text>
        </Card>
      ) : <Text style={[S.dim, { marginBottom: 10 }]}>{t('The band keeps this record with its own times: you can change its sport, or delete it.')}</Text>}
      {problem ? <Text style={[S.text, { color: C.warn, marginBottom: 8 }]}>{problem}</Text> : null}
      <Btn primary disabled={!!problem} label={t('Save')} onPress={save} />
    </Screen>
  );
}
