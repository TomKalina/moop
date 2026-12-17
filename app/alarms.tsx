import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { saveAlarm, useApp } from '@/src/state/store';
import type { Alarm } from '@/src/crp/extra';
import { t } from '@/src/ui/i18n';
import { Btn, Item, Screen, Toggle } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const pad = (n: number) => String(n).padStart(2, '0');
export const dayName = (d: number) => t(DAYS[d]);
const repeatText = (a: Alarm) => (a.mode === 0 ? (a.date ? `${t('once')} ${a.date.day}. ${a.date.month}.` : t('once')) : a.mode === 1 || a.days === 0x7f ? t('every day') : DAY_ORDER.filter((d) => a.days & (1 << d)).map(dayName).join(' '));

export default function Alarms() {
  const { S } = useTheme();
  const alarms = useApp((s) => s.data.band.alarms);
  const off = useApp((s) => s.conn) !== 'on';
  const free = Array.from({ length: 8 }, (_, i) => i).find((i) => !alarms?.some((a) => a.id === i));
  return (
    <Screen title={t('Alarms')} back>
      {alarms === undefined ? <Text style={S.dim}>{t('Alarms show after the band is read. If they do not show even then, the band has no alarms.')}</Text> : (
        <View style={S.list}>
          {alarms.length === 0 ? <Item first title={t('No alarm')} /> : null}
          {alarms.map((a, i) => (
            <Item key={a.id} first={i === 0} title={`${pad(a.hour)}:${pad(a.minute)}`} sub={repeatText(a)} onPress={() => router.push({ pathname: '/alarm/[id]', params: { id: String(a.id) } })}
              right={<Toggle label={`${t('Alarm')} ${pad(a.hour)}:${pad(a.minute)}`} value={a.on} disabled={off} onChange={(on) => void saveAlarm({ ...a, on })} />} />
          ))}
        </View>
      )}
      <Btn primary label={t('Add an alarm')} disabled={off || free === undefined} onPress={() => router.push({ pathname: '/alarm/[id]', params: { id: 'new' } })} />
      <Text style={[S.dim, { marginTop: 8 }]}>{t('The band keeps up to 8 alarms and wakes you by vibration, also without the phone nearby.')}</Text>
    </Screen>
  );
}
