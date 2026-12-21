// All-day measuring settings: the interval of one measurement (on its detail page and in the band settings), and the whole set
// with its profiles in the band settings.
import { Text, View } from 'react-native';

import type { TimingKind } from '@/src/crp/extra';
import { isMoopFirmware } from '@/src/data/firmware';
import { applyMeasureProfile, dayTemp, measureProfileOf, setTempTiming, setTiming, useApp, type MeasureProfile } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Card, Seg, Toggle } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const INTERVALS = [5, 10, 15, 30, 60];

const TITLES: Record<TimingKind, string> = { hr: 'Heart rate', hrv: 'HRV', spo2: 'Blood oxygen', stress: 'Stress' };

/** The interval of one all-day measurement, or why there is none. */
export function TimingBox({ kind, title = false }: { kind: TimingKind; title?: boolean }) {
  const { S } = useTheme();
  const n = useApp((s) => s.data.band.timing[kind]);
  const spo2Mode = useApp((s) => s.data.band.spo2Mode);
  const moop = useApp((s) => isMoopFirmware(s.data.band.firmware));
  const off = useApp((s) => s.conn) !== 'on';
  const head = title ? <Text style={[S.text, { marginTop: 12, marginBottom: 4 }]}>{t(TITLES[kind])}</Text> : null;
  if (n === undefined) return title ? null : <Text style={S.dim}>{kind === 'stress' ? t('This band measures stress only on request.') : t('The all-day setting shows after the band is read.')}</Text>;
  if (kind === 'hr' && n === 255) return <>{head}<Text style={S.dim}>{t('This band measures heart rate continuously; there is no interval to set.')}</Text></>;
  const options = [...INTERVALS.map((v) => ({ value: v, label: v === 60 ? '1 h' : `${v} min` })), { value: 0, label: t('Off') }];
  // a value the band holds that is not in the list is still shown as chosen
  if (n > 0 && !INTERVALS.includes(n * 5)) options.unshift({ value: n * 5, label: `${n * 5} min` });
  return (
    <>
      {head}
      <Seg label={t(TITLES[kind])} value={n * 5} options={options} onChange={(v) => { if (!off) void setTiming(kind, v / 5); }} />
      {!title ? <Text style={[S.dim, { marginTop: 6 }]}>{off ? `${t('Can be changed only with the band connected.')} ` : ''}{t('A shorter interval drains the battery faster.')}</Text> : null}
      {/* MOOP firmware takes HRV and SpO2 on its own whenever the wearer has been still, day or night */}
      {moop && (kind === 'spo2' || kind === 'hrv') ? <Text style={[S.dim, { marginTop: 4 }]}>{t('MOOP firmware measures it when you have been still for 10 minutes, by day and at night; by hand any time.')}</Text>
        : kind === 'spo2' && spo2Mode === 1 ? <Text style={[S.dim, { marginTop: 4 }]}>{t('The band measures only in sleep')}</Text> : null}
    </>
  );
}

const PROFILES: { value: MeasureProfile | 'own'; label: string }[] = [
  { value: 'off', label: 'Off' }, { value: 'saver', label: 'Saver' }, { value: 'balanced', label: 'Balanced' }, { value: 'max', label: 'Maximum' },
];

const ABOUT: Record<MeasureProfile, string> = {
  off: 'The band measures only when you ask it to.',
  saver: 'Heart rate every 30 min and blood oxygen every hour. The battery lasts longest.',
  balanced: 'Heart rate every 10 min, HRV and stress every 30 min, blood oxygen every hour, skin temperature.',
  max: 'Heart rate every 5 min, HRV, stress and blood oxygen every 10 min, skin temperature. The battery lasts noticeably shorter.',
};

/** Every all-day measurement the band answered to: a profile for all of them at once, then each on its own. */
export function MeasuringCard() {
  const { C, S } = useTheme();
  const band = useApp((s) => s.data.band);
  const off = useApp((s) => s.conn) !== 'on';
  const kinds = (['hr', 'hrv', 'spo2', 'stress'] as const).filter((k) => band.timing[k] !== undefined);
  if (!kinds.length && !dayTemp(band)) return null;
  const profile = measureProfileOf(band);
  const options = profile ? PROFILES : [...PROFILES, { value: 'own' as const, label: 'Own' }];
  return (
    <Card>
      <Text style={S.h2}>{t('Automatic measuring')}</Text>
      <Text style={[S.dim, { marginBottom: 8 }]}>{t('The band measures by itself, also without the phone; MOOP reads the values at the next sync.')}</Text>
      <Seg label={t('Automatic measuring')} value={profile ?? 'own'} options={options.map((o) => ({ value: o.value, label: t(o.label) }))} onChange={(v) => { if (!off && v !== 'own') void applyMeasureProfile(v); }} />
      <Text style={[S.dim, { marginTop: 6 }]}>{profile ? t(ABOUT[profile]) : t('Your own intervals, set below.')}</Text>
      {kinds.map((k) => <TimingBox key={k} kind={k} title />)}
      {dayTemp(band) ? (
        <View style={[S.row, { marginTop: 12, alignItems: 'center' }]}>
          <Text style={[S.text, { flex: 1 }]}>{t('Skin temperature all day')}</Text>
          <Toggle label={t('Skin temperature all day')} value={band.tempMode === 2} disabled={off} onChange={(on) => void setTempTiming(on)} />
        </View>
      ) : null}
      <Text style={[S.dim, { marginTop: 10 }, off && { color: C.warn }]}>{off ? t('Can be changed only with the band connected.') : t('A shorter interval drains the battery faster.')}</Text>
    </Card>
  );
}
