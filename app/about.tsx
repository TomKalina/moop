import { Linking, Text } from 'react-native';

import { t } from '@/src/ui/i18n';
import { Btn, Card, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

export const REPO = 'https://github.com/TomKalina/moop';

export default function About() {
  const { S } = useTheme();
  return (
    <Screen title={t('About MOOP')} back>
      <Card>
        <Text style={S.h2}>{t('Your band. Your data. Your device.')}</Text>
        <Text style={S.text}>{t('MOOP talks to screenless MoYoung bands (WOWME Vital and its sister models) directly over Bluetooth. It keeps everything on this device and computes recovery, sleep score and heart rate zones locally. No account, no cloud, no subscription.')}</Text>
      </Card>
      <Card>
        <Text style={S.h2}>{t('What it cannot do')}</Text>
        <Text style={S.text}>{t('It does not update the band\'s firmware (on purpose: a failed update can break the band). It does not forward calls and notifications yet. In a browser it reads the band only while the page is open, and only in Chrome or Edge.')}</Text>
      </Card>
      <Card>
        <Text style={S.h2}>{t('Not a medical device')}</Text>
        <Text style={S.text}>{t('All values are approximate and are no medical advice. MOOP is an independent project, not affiliated with MoYoung, Alza or any seller of these bands.')}</Text>
      </Card>
      <Btn label={t('Source code and documentation')} onPress={() => void Linking.openURL(REPO)} />
    </Screen>
  );
}
