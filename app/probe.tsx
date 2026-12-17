// The survey of the band's functions: what it answers, also for the functions the vendor's app hides or never uses.
import { Platform, Share, Text, View } from 'react-native';

import { cancelProbe, runProbe, useApp } from '@/src/state/store';
import { IDENTITY, identityName, PROBES, probeReport } from '@/src/crp/probe';
import { t } from '@/src/ui/i18n';
import { Btn, Card, Item, Screen } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

/** Gives a text to the owner: the system share sheet on the phone, the clipboard in the browser. */
export async function shareText(text: string) {
  if (Platform.OS === 'web') await navigator.clipboard?.writeText(text).catch(() => {});
  else await Share.share({ message: text }).catch(() => {});
}

export default function Probe() {
  const { C, S } = useTheme();
  const probe = useApp((s) => s.probe);
  const conn = useApp((s) => s.conn);
  const syncing = useApp((s) => s.sync);
  const by = new Map(probe.results.map((r) => [r.id, r]));
  const identity = probe.results.filter((r) => r.id === 'mac' || r.id.startsWith('dis/'));
  const asked = probe.results.filter((r) => !identity.includes(r));
  const answered = asked.filter((r) => r.answered).length;
  const sections = [...new Set(PROBES.map((p) => p.section))];
  return (
    <Screen title={t('Survey of functions')} back>
      <Card>
        <Text style={[S.dim, { marginBottom: 10 }]}>{t('The app asks the band {n} questions, also about functions the vendor\'s app hides or never uses. It only asks: it sets, starts and erases nothing. It takes about 2 minutes.', { n: PROBES.length })}</Text>
        {probe.running ? (
          <>
            <View style={{ height: 4, backgroundColor: C.line, borderRadius: 2, overflow: 'hidden' }}><View style={{ height: 4, backgroundColor: C.ok, width: `${(asked.length / PROBES.length) * 100}%` }} /></View>
            <View style={[S.between, { marginTop: 10 }]}><Text style={S.dim} accessibilityLiveRegion="polite">{asked.length} / {PROBES.length}</Text><Btn small label={t('Stop')} onPress={cancelProbe} /></View>
          </>
        ) : <Btn primary label={probe.results.length ? t('Run again') : t('Run the survey')} disabled={conn !== 'on' || !!syncing} onPress={() => void runProbe()} />}
        {conn !== 'on' ? <Text style={[S.dim, { marginTop: 6 }]}>{t('Connect the band.')}</Text> : syncing ? <Text style={[S.dim, { marginTop: 6 }]}>{t('Wait until the reading of data ends.')}</Text> : null}
      </Card>
      {probe.results.length ? (
        <>
          <View style={S.between}><Text style={[S.text, { fontWeight: '700' }]}>{t('Answered {a} of {n}', { a: answered, n: asked.length })}</Text><Btn small label={Platform.OS === 'web' ? t('Copy the result') : t('Share the result')} onPress={() => void shareText(probeReport(probe.results))} /></View>
          {identity.length ? <><Text style={[S.h2, { marginTop: 14 }]}>{IDENTITY}</Text><View style={S.list}>{identity.map((r, i) => <Item key={r.id} first={i === 0} title={identityName(r.id)} sub={r.text} />)}</View></> : null}
          {sections.map((section) => {
            const items = PROBES.filter((p) => p.section === section && by.has(p.id));
            if (!items.length) return null;
            return (
              <View key={section}>
                <Text style={[S.h2, { marginTop: 14 }]}>{section}</Text>
                <View style={S.list}>
                  {items.map((p, i) => {
                    const r = by.get(p.id)!;
                    return <Item key={p.id} first={i === 0} title={`${r.answered ? '✓' : '–'}  ${p.name}`} sub={r.answered ? r.text : t('The band did not answer')} right={<Text style={S.dim}>{p.id.split('/').slice(0, 2).join('/')}</Text>} />;
                  })}
                </View>
              </View>
            );
          })}
          <Text style={[S.dim, { marginTop: 8 }]}>{t('An answer means the firmware knows the command. It does not yet mean the function gives sensible data. If your band is not a WOWME Vital, please share the result with the project: it tells what your model can do.')}</Text>
        </>
      ) : null}
    </Screen>
  );
}
