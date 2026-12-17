// The phone has no device chooser: this screen lists what is nearby and the owner taps the band.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { connectTo, scanBands } from '@/src/state/store';
import type { Found } from '@/src/ble/types';
import { t } from '@/src/ui/i18n';
import { Btn, Item, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const LIKELY = /wowme|vital|\bb\d\d\b|halo|moy|ring|band|fit|arc|qore/i;

export default function Scan() {
  const { S } = useTheme();
  const [found, setFound] = useState<Found[]>([]);
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    setFound([]);
    void scanBands(8, (f) => setFound((list) => (list.some((x) => x.id === f.id) ? list : [...list, f])))
      .finally(() => setBusy(false));
  };
  useEffect(run, []);
  const sorted = [...found].sort((a, b) => Number(LIKELY.test(b.name)) - Number(LIKELY.test(a.name)) || b.rssi - a.rssi);
  return (
    <Screen title={t('Pick your band')} back>
      <Text style={S.dim}>{busy ? t('Looking for devices nearby…') : t('{n} devices found', { n: found.length })}</Text>
      {sorted.length ? (
        <View style={S.list}>
          {sorted.map((f, i) => <Item key={f.id} first={i === 0} title={f.name} sub={`${f.id}${f.rssi ? ` · ${f.rssi} dBm` : ''}`} onPress={() => { void connectTo(f); router.back(); }} />)}
        </View>
      ) : null}
      <Btn label={t('Search again')} disabled={busy} onPress={run} />
      <Text style={[S.dim, { marginTop: 8 }]}>{t('A band held by the vendor\'s app cannot be found. Force-stop that app first (Android: Settings → Apps → the app → Force stop).')}</Text>
    </Screen>
  );
}
