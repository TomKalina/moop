// Workouts: start one on the band, follow it live, and the records the band keeps (its own and the activities it recognised).
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { endTraining, pauseTraining, startTraining, useApp } from '@/src/state/store';
import { stats } from '@/src/data/scores';
import { t } from '@/src/ui/i18n';
import { sportsFirst } from '@/src/data/model';
import { bandKind } from '@/src/data/sportNames';
import { Btn, Card, dateTime, duration, Item, knownSport, num, Screen, sport, SportPicker, Stat, sportIconName, startable, useOwnSports, useSportIcons, useNow } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const DEFAULT_TYPES = [0, 1, 2, 8, 12, 13, 18, 65];

function Live() {
  const { S } = useTheme();
  const tr = useApp((s) => s.training)!;
  const liveHr = useApp((s) => s.liveHr);
  const steps = useApp((s) => s.data.live?.steps ?? 0);
  const now = useNow(1000, tr.state === 'running');
  const elapsed = ((tr.pausedAt ?? now) - tr.startedAt - tr.pausedMs) / 1000;
  return (
    <Card>
      <Text style={S.h2}>{sport(tr.type)}{tr.state === 'paused' ? ` · ${t('paused')}` : ''}</Text>
      <Text style={[S.big, { fontSize: 46, textAlign: 'center', marginVertical: 10 }]}>{duration(elapsed)}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat label={t('Heart rate')} value={liveHr ? String(liveHr) : '–'} />
        <Stat label={t('Steps')} value={num(Math.max(0, steps - tr.startSteps))} />
        <Stat label={t('Average')} value={String(stats(tr.hr)?.avg ?? '–')} />
      </View>
      <View style={[S.row, { marginTop: 12 }]}>
        <Btn style={{ flex: 1 }} label={tr.state === 'running' ? t('Pause') : t('Resume')} onPress={() => void pauseTraining(tr.state === 'running')} />
        <Btn style={{ flex: 1 }} primary label={t('End')} onPress={() => void endTraining()} />
      </View>
      <Text style={[S.dim, { marginTop: 8 }]}>{t('The band records the workout. You can close the app; the record is read at the next connection.')}</Text>
    </Card>
  );
}

export default function Workouts() {
  const { S } = useTheme();
  const training = useApp((s) => s.training);
  const conn = useApp((s) => s.conn);
  const types = useApp((s) => s.data.band.trainingTypes);
  const workouts = useApp((s) => s.data.workouts);
  const battery = useApp((s) => s.data.band.battery);
  const favourites = useApp((s) => s.data.sports);
  // phone-GPS workouts (30–34) are not offered: this app records no route; nor are the kinds the band lists without a known
  // name ("Sport no. 22" says nothing). A workout of such a kind recorded on the band keeps its number.
  const kinds = (types?.length ? types : DEFAULT_TYPES).filter((x) => (x < 30 || x > 34) && knownSport(x));
  const own = useOwnSports();
  const icons = useSportIcons();
  const options = startable(kinds, own);
  const [picked, setType] = useState<number | null>(null);
  const fallback = DEFAULT_TYPES.filter((id) => options.includes(id)).slice(0, 3);
  const type = picked ?? sportsFirst(favourites, fallback, options)[0] ?? 1;
  const low = battery !== undefined && battery <= 5;
  return (
    <Screen tabs title={t('Workouts')}>
      {training ? <Live /> : (
        <Card>
          <Text style={S.h2}>{t('Start a workout')}</Text>
          <SportPicker value={type} onChange={setType} favourites={favourites} fallback={fallback} allowed={options} />
          {bandKind(type) !== type ? <Text style={[S.dim, { marginBottom: 6 }]}>{t('The band does not know {sport}: it records it as {kind}, and MOOP files it as {sport}.', { sport: sport(type), kind: sport(bandKind(type)) })}</Text> : null}
          {favourites?.some((x) => !options.includes(x)) ? <Text style={[S.dim, { marginBottom: 6 }]}>{t('The band cannot record: {list}. Such a workout still counts when you name it under "Was it a workout?" on Today.', { list: favourites.filter((x) => !options.includes(x)).map(sport).join(', ') })}</Text> : null}
          <Btn primary style={{ marginTop: 12 }} label={`${t('Start')}: ${sport(type)}`} disabled={conn !== 'on' || low} onPress={() => void startTraining(type)} />
          {conn !== 'on' ? <Text style={[S.dim, { marginTop: 6 }]}>{t('Connect the band. The workout is measured by the band, not the phone.')}</Text> : low ? <Text style={[S.dim, { marginTop: 6 }]}>{t('The band\'s battery is almost empty.')}</Text> : null}
        </Card>
      )}
      <View style={[S.between, { marginTop: 14 }]}>
        <Text style={[S.h2, { flexShrink: 1 }]}>{t('Records')}</Text>
        <Btn small label={t('Add a workout')} onPress={() => router.push('/workout-edit')} />
      </View>
      {workouts.length ? (
        <View style={S.list}>
          {[...workouts].reverse().map((w, i) => <Item key={w.start} first={i === 0} icon={sportIconName(w.type, icons)} title={sport(w.type)} sub={`${dateTime(w.start)} · ${Math.round(w.seconds / 60)} min · ${num(w.kcal)} kcal`} onPress={() => router.push({ pathname: '/workout/[start]', params: { start: String(w.start) } })} />)}
        </View>
      ) : <Text style={S.dim}>{t('No workout yet. Records are read from the band.')}</Text>}
    </Screen>
  );
}
