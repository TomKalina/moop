import { Text, View } from 'react-native';

import { sendMessage, setAutoLock, setBrightness, setHrAlert, setReminder, setRfPower, setSos, setTiming, setVibration, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Item, Screen, Seg, Toggle } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

export default function BandSettings() {
  const b = useApp((s) => s.data.band);
  const off = useApp((s) => s.conn) !== 'on';
  const r = b.reminder;
  const types = b.messageTypes ?? [];
  const every = (n: number | undefined) => (n && n > 0 && n < 255 ? t('every {n} min', { n: n * 5 }) : t('Off'));
  const rows = [
    b.hrAlert ? <Item key="hr" title={t('High heart rate alert')} sub={t('The band vibrates above {n} bpm', { n: b.hrAlert.bpm || 160 })} right={<Toggle label={t('High heart rate alert')} value={b.hrAlert.on} disabled={off} onChange={(on) => void setHrAlert(on, b.hrAlert!.bpm || 160)} />} /> : null,
    r ? <Item key="rem" title={t('Move reminder')} sub={t('When you sit for an hour, between {a}:00 and {b}:00', { a: r.startHour, b: r.endHour })} right={<Toggle label={t('Move reminder')} value={r.on} disabled={off} onChange={(on) => void setReminder({ on, startHour: 10, endHour: 22, period: 60, steps: 50 })} />} /> : null,
    b.timing.spo2 !== undefined ? <Item key="spo2" title={t('Blood oxygen measuring')} sub={`${b.spo2Mode === 1 ? t('The band measures only in sleep') : t('All day')}, ${every(b.timing.spo2)}`} right={<Toggle label={t('Blood oxygen measuring')} value={b.timing.spo2 > 0} disabled={off} onChange={(on) => void setTiming('spo2', on ? 12 : 0)} />} /> : null,
    b.timing.stress !== undefined ? <Item key="stress" title={t('All-day stress')} sub={every(b.timing.stress)} right={<Toggle label={t('All-day stress')} value={b.timing.stress > 0} disabled={off} onChange={(on) => void setTiming('stress', on ? 12 : 0)} />} /> : null,
    b.rfPower !== undefined ? <Item key="rf" title={t('Stronger Bluetooth signal')} sub={t('Better range, shorter battery life')} right={<Toggle label={t('Stronger Bluetooth signal')} value={b.rfPower > 0} disabled={off} onChange={(on) => void setRfPower(on)} />} /> : null,
    b.sos !== undefined ? <Item key="sos" title="SOS" sub={t('The emergency call is made by the phone through system pairing')} right={<Toggle label="SOS" value={b.sos} disabled={off} onChange={(on) => void setSos(on)} />} /> : null,
  ].filter(Boolean);
  return (
    <Screen title={t('Band settings')} back>
      {off ? <View style={[S.banner, { borderColor: C.warn }]}><Text style={S.text}>{t('Settings can be changed only with the band connected.')}</Text></View> : null}
      {rows.length ? <View style={S.list}>{rows.map((row, i) => <View key={i} style={i === 0 ? { marginTop: -1 } : undefined}>{row}</View>)}</View> : null}
      {b.vibration !== undefined ? <Card><Text style={S.h2}>{t('Vibration strength')}</Text><Seg label={t('Vibration strength')} value={b.vibration} options={[{ value: 0, label: t('Off') }, { value: 1, label: t('Weak') }, { value: 2, label: t('Medium') }, { value: 3, label: t('Strong') }]} onChange={(v) => { if (!off) void setVibration(v); }} /></Card> : null}
      {b.brightness !== undefined ? <Card><Text style={S.h2}>{t('Display brightness')}</Text><Seg label={t('Display brightness')} value={b.brightness} options={[{ value: 30, label: t('Low') }, { value: 45, label: t('Medium') }, { value: 60, label: t('High') }]} onChange={(v) => { if (!off) void setBrightness(v); }} /></Card> : null}
      {b.autoLock !== undefined ? <Card><Text style={S.h2}>{t('Display timeout')}</Text><Seg label={t('Display timeout')} value={b.autoLock} options={[5, 10, 15, 20, 30].map((v) => ({ value: v, label: `${v} s` }))} onChange={(v) => { if (!off) void setAutoLock(v); }} /></Card> : null}
      <Text style={S.dim}>{t('Only the settings the band answered to are shown. The heart rate and HRV interval are on their own pages.')}</Text>
      {types.length ? (
        <Card>
          <Text style={S.h2}>{t('Notifications from the phone')}</Text>
          <Text style={[S.dim, { marginBottom: 8 }]}>{t('This app does not forward calls, messages or app notifications yet. Here you can only try how the band reacts to each kind.')}</Text>
          <View style={[S.row, { flexWrap: 'wrap' }]}>
            {([[0, 'Call'], [1, 'SMS'], [8, 'WhatsApp'], [11, 'E-mail'], [128, 'Other']] as const).filter(([k]) => types.includes(k)).map(([k, label]) => <Btn key={k} small disabled={off} label={t(label)} onPress={() => void sendMessage(k)} />)}
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}
