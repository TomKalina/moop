// Band settings: phone notifications to the band. A switch, the system permission when it is missing, which kinds go, and what
// is read (the app and kind of a notification, never its text).
import { Text, View } from 'react-native';

import { GROUPS, KIND } from '../notify/forward.ts';
import { forwardAvailable, openListenerSettings, setForward, setGroup, useForward } from '../state/forward';
import { useApp } from '../state/store.ts';
import { t } from './i18n.ts';
import { Btn, Card, Toggle } from './kit.tsx';
import { C, S } from './theme.ts';

export function ForwardCard() {
  const f = useForward();
  const supported = useApp((s) => s.data.band.messageTypes ?? []);
  if (!forwardAvailable) return null;
  return (
    <Card>
      <View style={S.between}>
        <View style={{ flex: 1 }}>
          <Text style={S.h2}>{t('Notifications to the band')}</Text>
          <Text style={S.dim}>{t('The band buzzes when a call, SMS or message comes. It has no screen, so it shows no text.')}</Text>
        </View>
        <Toggle label={t('Notifications to the band')} value={f.on} onChange={(on) => void setForward(on)} />
      </View>
      {f.on && !f.listener ? (
        <View style={[S.banner, { borderColor: C.warn, backgroundColor: C.warnBg }]}>
          <Text style={S.text}>{t('Android has not allowed MOOP to see notifications yet.')}</Text>
          <Btn small primary style={{ marginTop: 8, alignSelf: 'flex-start' }} label={t('Allow notification access')} onPress={() => void openListenerSettings()} />
        </View>
      ) : null}
      {f.on ? (
        <View style={{ marginTop: 8 }}>
          {GROUPS.map((g) => {
            const can = supported.length === 0 || g.kinds.some((k) => supported.includes(k)) || supported.includes(KIND.other);
            return (
              <View key={g.id} style={[S.between, { marginTop: 8, opacity: can ? 1 : 0.5 }]}>
                <Text style={[S.text, { flex: 1 }]}>{t(g.label)}</Text>
                <Toggle label={t(g.label)} value={f.groups.includes(g.id)} disabled={!can} onChange={(on) => setGroup(g.id, on)} />
              </View>
            );
          })}
        </View>
      ) : null}
      <Text style={[S.dim, { marginTop: 10, fontSize: 12 }]}>{t('MOOP reads only which app a notification is from and its kind, never its text, and sends the band one number for the kind. While this is on, MOOP stays connected in the background with a quiet notification; that uses a little more battery.')}</Text>
    </Card>
  );
}
