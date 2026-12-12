// The screen shown instead of the app after a crash (plugins/with-crash-log.js writes files/moop-crash.txt; index.ts finds it).
// It depends on nothing of the app but the texts, so it shows even when the app itself cannot start. The owner sends the report
// by e-mail or shares it; MOOP sends nothing by itself.
import { setStringAsync } from 'expo-clipboard';
import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import { registerRootComponent } from 'expo';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, Share, Text, View } from 'react-native';

import { t } from './ui/i18n.ts';

const TO = 'info@tomaskalina.cz';

function Button({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={{ minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, backgroundColor: primary ? '#F4F6FA' : 'rgba(255,255,255,0.08)' }}>
      <Text style={{ color: primary ? '#05070D' : '#F4F6FA', fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

function CrashReport({ file, text }: { file: File; text: string }) {
  const [gone, setGone] = useState(false);
  const [copied, setCopied] = useState(false);
  const version = Constants.expoConfig?.version ?? '';
  // the file names the version that crashed; this is the one installed now
  const report = `${text}\n\nInstalled now: MOOP ${version}`;
  const mail = () => void Linking.openURL(`mailto:${TO}?subject=${encodeURIComponent(`MOOP ${version}: crash report`)}&body=${encodeURIComponent(report.slice(0, 6000))}`);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#05070D' }} contentContainerStyle={{ padding: 24, paddingTop: 72, gap: 14 }}>
      <Text style={{ color: '#F4F6FA', fontSize: 24, fontWeight: '300' }}>{t('MOOP stopped working')}</Text>
      <Text style={{ color: '#A9B3C4', fontSize: 14 }}>{t('Sending this report helps to fix it. It holds the error, the app version and the phone model, no health data. MOOP does not send it by itself: your e-mail app opens and you decide.')}</Text>
      <Button primary label={t('Send the report by e-mail')} onPress={mail} />
      <Button label={copied ? t('Copied') : t('Copy the report')} onPress={() => void setStringAsync(report).then(() => setCopied(true)).catch(() => {})} />
      <Button label={t('Share the report')} onPress={() => void Share.share({ message: report }).catch(() => {})} />
      {gone ? <Text style={{ color: '#36C2B4', fontSize: 15 }}>{t('Done. Close MOOP and open it again.')}</Text>
        : <Button label={t('Delete the report and continue')} onPress={() => { try { if (file.exists) file.delete(); } catch { /* already gone */ } setGone(true); }} />}
      <View style={{ borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', padding: 12 }}>
        <Text selectable style={{ color: '#A9B3C4', fontFamily: 'monospace', fontSize: 10 }}>{report.slice(0, 8000)}</Text>
      </View>
    </ScrollView>
  );
}

export function showCrash(file: File, text: string) {
  registerRootComponent(() => <CrashReport file={file} text={text} />);
}
