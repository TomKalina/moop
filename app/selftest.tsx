// "Test all functions": every function of the band tried once, one after another (store.ts runSelfTest), each with how it went,
// and the result with the communication log for the owner to send when something does not work.
import { Platform, Text, View } from 'react-native';

import { cancelSelfTest, runSelfTest, selfTestReport, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Item, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';
import { shareText } from './probe';

export default function SelfTest() {
  const { C, S } = useTheme();
  const test = useApp((s) => s.selftest);
  const conn = useApp((s) => s.conn);
  const syncing = useApp((s) => s.sync);
  const mark = { ok: '✓', failed: '✗', info: '·', running: '…' } as const;
  const colour = { ok: C.ok, failed: C.danger, info: C.dim, running: C.dim } as const;
  return (
    <Screen title={t('Test all functions')} back>
      <Card>
        <Text style={[S.text, { marginBottom: 10 }]}>{t('MOOP tries every function of the band once: battery, wearing, steps, a buzz and its light, heart rate, blood oxygen, HRV and temperature, then asks it about all its other functions. Wear the band and keep still while it buzzes twice before a measurement: it takes about 7 minutes. Then share the result: it carries the survey and the communication log.')}</Text>
        {test.running
          ? <Btn label={t('Stop')} onPress={cancelSelfTest} />
          : <Btn primary label={test.steps.length ? t('Test again') : t('Start the test')} disabled={conn !== 'on' || !!syncing} onPress={() => void runSelfTest()} />}
        {conn !== 'on' ? <Text style={[S.dim, { marginTop: 6 }]}>{t('Connect the band.')}</Text> : syncing ? <Text style={[S.dim, { marginTop: 6 }]}>{t('Wait until the reading of data ends.')}</Text> : null}
      </Card>
      {test.steps.length ? (
        <>
          <View style={S.list}>
            {test.steps.map((s, i) => (
              <Item key={s.id} first={i === 0} title={`${mark[s.status]}  ${t(s.name)}`} sub={s.status === 'running' ? t('Testing…') : s.text}
                right={<Text style={[S.text, { color: colour[s.status], fontWeight: '700' }]}>{mark[s.status]}</Text>} />
            ))}
          </View>
          {!test.running ? <Btn primary style={{ marginTop: 12 }} label={Platform.OS === 'web' ? t('Copy the result') : t('Share the result')} onPress={() => void shareText(selfTestReport())} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
