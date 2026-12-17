import { useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { bandLog } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';
import { shareText } from './probe';

export default function Log() {
  const { C, S } = useTheme();
  const [text, setText] = useState(bandLog);
  return (
    <Screen title={t('Communication log')} back>
      <View style={S.row}>
        <Btn small label={t('Refresh')} onPress={() => setText(bandLog())} />
        <Btn small label={Platform.OS === 'web' ? t('Copy') : t('Share')} onPress={() => void shareText(text)} />
      </View>
      <View style={[S.card, { backgroundColor: C.well }]}>
        <Text selectable style={{ color: C.dim, fontSize: 11, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) }}>{text || t('Nothing yet. The log fills while the app talks to the band.')}</Text>
      </View>
      <Text style={S.dim}>{t('The last 400 lines: > a command to the band, < its reply, # notes of the app (reading times, AI calls). Useful when something does not work.')}</Text>
    </Screen>
  );
}
