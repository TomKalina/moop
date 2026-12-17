// "Share the day": a card with the day's rings and three numbers, shown first, then made into a picture and handed to the share
// sheet (messages, social apps, Files). Nothing leaves the phone unless the owner picks where to send it. The browser has
// shareDay.tsx, which shows nothing.
import { shareAsync } from 'expo-sharing';
import { useRef, useState } from 'react';
import { Modal, Pressable, type HostInstance, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { recoveryTone } from '../data/day.ts';
import { Rings } from './charts.tsx';
import { LOCALE, t } from './i18n.ts';
import { Btn, hm, num } from './kit.tsx';
import { useTheme } from './theme.ts';

export type DayCard = { day: string; recovery: number | null; sleepMin: number | null; sleepScore: number | null; steps: number; stepsGoal: number; strain: number | null; target: number | null };

export function ShareDay(p: DayCard) {
  const { C, S } = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const card = useRef<HostInstance>(null);
  const date = new Date(`${p.day}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
  const share = async () => {
    setBusy(true);
    try {
      const uri = await captureRef(card as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile' });
      await shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('Share the day') });
      setOpen(false);
    } catch { /* the owner closed the share sheet */ } finally { setBusy(false); }
  };
  const row = (color: string, label: string, value: string) => (
    <View style={[S.between, { marginTop: 8 }]}>
      <View style={S.row}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} /><Text style={S.dim}>{label}</Text></View>
      <Text style={[S.text, { fontWeight: '600' }]}>{value}</Text>
    </View>
  );
  return (
    <>
      <Btn small label={t('Share the day')} onPress={() => setOpen(true)} style={{ alignSelf: 'center', marginTop: 10 }} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 }} onPress={() => setOpen(false)}>
          <Pressable onPress={() => {}}>
            <View ref={card} collapsable={false} style={{ backgroundColor: C.bg, borderRadius: 28, padding: 22, borderWidth: 1, borderColor: C.line }}>
              <View style={S.between}><Text style={[S.h2, { marginBottom: 0 }]}>MOOP</Text><Text style={S.dim}>{date}</Text></View>
              <View style={{ marginVertical: 12 }}>
                <Rings size={180} items={[
                  { value: p.recovery !== null ? p.recovery / 100 : null, color: p.recovery !== null ? C[recoveryTone(p.recovery)] : C.teal, label: t('Recovery') },
                  { value: p.sleepScore !== null ? p.sleepScore / 100 : null, color: C.violet, label: t('Sleep') },
                  { value: p.strain !== null ? p.strain / (p.target ?? 100) : null, color: C.coral, label: t('Strain') },
                ]}>
                  <Text style={S.kicker}>{p.recovery !== null ? t('Recovery') : t('Steps')}</Text>
                  <Text style={[S.big, { fontSize: 38, fontWeight: '200' }]}>{p.recovery !== null ? p.recovery : num(p.steps)}</Text>
                </Rings>
              </View>
              {row(C.teal, t('Recovery'), p.recovery !== null ? `${p.recovery} %` : '–')}
              {row(C.violet, t('Sleep'), p.sleepMin !== null ? `${hm(p.sleepMin)}${p.sleepScore !== null ? ` · ${p.sleepScore}` : ''}` : '–')}
              {row(C.coral, t('Strain'), p.strain !== null ? (p.target !== null ? `${p.strain} / ${p.target}` : String(p.strain)) : '–')}
              {row(C.steps, t('Steps'), num(p.steps))}
              <Text style={[S.dim, { textAlign: 'center', marginTop: 14, fontSize: 11 }]}>moop.kaln.cz</Text>
            </View>
            <View style={[S.row, { marginTop: 14 }]}>
              <Btn style={{ flex: 1 }} label={t('Close')} onPress={() => setOpen(false)} />
              <Btn primary style={{ flex: 1 }} label={t('Share')} disabled={busy} onPress={() => void share()} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
