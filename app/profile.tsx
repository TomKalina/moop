import { router } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { saveProfile, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Screen, Seg } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

export function NumField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const { S } = useTheme();
  return (
    <View style={{ marginVertical: 6 }}>
      <Text style={[S.dim, { marginBottom: 4 }]}>{label}</Text>
      <TextInput accessibilityLabel={label} style={S.input} keyboardType="number-pad" value={Number.isFinite(value) && value ? String(value) : ''} onChangeText={(v) => onChange(Number(v.replace(/[^0-9]/g, '')))} />
    </View>
  );
}

export default function Profile() {
  const { S } = useTheme();
  const saved = useApp((s) => s.data.profile);
  const on = useApp((s) => s.conn) === 'on';
  const [p, setP] = useState(saved);
  const year = new Date().getFullYear();
  const ok = p.heightCm >= 100 && p.heightCm <= 230 && p.weightKg >= 25 && p.weightKg <= 250 && p.birthYear >= year - 110 && p.birthYear <= year - 5 && p.strideCm >= 30 && p.strideCm <= 150;
  return (
    <Screen title={t('Profile')} back>
      <Card>
        <Text style={[S.dim, { marginBottom: 4 }]}>{t('Sex')}</Text>
        <Seg label={t('Sex')} value={p.male ? 1 : 0} options={[{ value: 1, label: t('Man') }, { value: 0, label: t('Woman') }]} onChange={(v) => setP({ ...p, male: v === 1 })} />
        <NumField label={t('Year of birth')} value={p.birthYear} onChange={(birthYear) => setP({ ...p, birthYear })} />
        <NumField label={`${t('Height')} (cm)`} value={p.heightCm} onChange={(heightCm) => setP({ ...p, heightCm })} />
        <NumField label={`${t('Weight')} (kg)`} value={p.weightKg} onChange={(weightKg) => setP({ ...p, weightKg })} />
        <NumField label={`${t('Stride length')} (cm)`} value={p.strideCm} onChange={(strideCm) => setP({ ...p, strideCm })} />
      </Card>
      <Btn primary disabled={!ok} label={on ? t('Save and send to the band') : t('Save')} onPress={() => void saveProfile(p).then(() => router.back())} />
      <Text style={[S.dim, { marginTop: 8 }]}>{t('The band counts distance and energy from these values; the app uses them for heart rate zones and the sleep goal.')}</Text>
    </Screen>
  );
}
