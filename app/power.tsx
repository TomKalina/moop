import { useState } from 'react';
import { Text, View } from 'react-native';

import { power, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Item, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

export default function Power() {
  const { S } = useTheme();
  const off = useApp((s) => s.conn) !== 'on';
  const [sure, setSure] = useState(false);
  return (
    <Screen title={t('Restart and power off')} back>
      <View style={S.list}>
        <Item first disabled={off} title={t('Restart the band')} sub={t('The data in the band stays')} onPress={() => void power('restart')} />
        <Item disabled={off} title={t('Power the band off')} sub={t('It turns on again on the charger')} onPress={() => void power('shutdown')} />
      </View>
      <Card>
        <Text style={S.h2}>{t('Factory reset')}</Text>
        <Text style={[S.dim, { marginBottom: 10 }]}>{t('Erases all data and settings from the band. It cannot be undone. The data kept in this app stays.')}</Text>
        {sure ? <View style={S.row}><Btn danger style={{ flex: 1 }} disabled={off} label={t('Yes, erase the band')} onPress={() => { void power('reset'); setSure(false); }} /><Btn style={{ flex: 1 }} label={t('No')} onPress={() => setSure(false)} /></View>
          : <Btn danger disabled={off} label={t('Reset to factory settings')} onPress={() => setSure(true)} />}
      </Card>
    </Screen>
  );
}
