// Band settings: phone notifications to the band (a switch, the system permission when it is missing, which kinds go, and what
// is read: the app and kind of a notification, never its text), and shake control (what one, two or three shakes do).
import { TextInput, Text, View } from 'react-native';

import { GROUPS, KIND } from '../notify/forward.ts';
import { validHook, WAND_ACTIONS } from '../notify/wand.ts';
import { forwardAvailable, openListenerSettings, setForward, setGroup, setWand, setWandAction, setWandHook, tryWand, useForward } from '../state/forward';
import { useApp } from '../state/store.ts';
import { t } from './i18n.ts';
import { Btn, Card, Seg, Toggle } from './kit.tsx';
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

/** Shake control: the band's own shake gesture, counted, as three commands for the phone. */
export function WandCard() {
  const f = useForward();
  if (!forwardAvailable) return null;
  const usesHook = f.actions.includes('webhook');
  return (
    <Card>
      <View style={S.between}>
        <View style={{ flex: 1 }}>
          <Text style={S.h2}>{t('Shake control')}</Text>
          <Text style={S.dim}>{t('Shake your wrist once, twice or three times and the phone does what you choose. The band recognises the shake by itself.')}</Text>
        </View>
        <Toggle label={t('Shake control')} value={f.wand} onChange={(on) => void setWand(on)} />
      </View>
      {f.wand ? ([1, 2, 3] as const).map((n) => (
        <View key={n} style={{ marginTop: 12 }}>
          <View style={S.between}>
            <Text style={S.text}>{t(n === 1 ? 'One shake' : n === 2 ? 'Two shakes' : 'Three shakes')}</Text>
            <Btn small label={t('Try')} onPress={() => void tryWand(n)} />
          </View>
          <View style={{ marginTop: 6 }}>
            <Seg label={t('Action')} value={f.actions[n - 1] ?? 'none'} options={WAND_ACTIONS.map((a) => ({ value: a.id, label: t(a.label) }))} onChange={(v) => setWandAction(n, v)} />
          </View>
        </View>
      )) : null}
      {f.wand && usesHook ? (
        <View style={{ marginTop: 12 }}>
          <Text style={[S.dim, { marginBottom: 4 }]}>{t('Web address')}</Text>
          <TextInput accessibilityLabel={t('Web address')} style={S.input} value={f.hook} onChangeText={setWandHook} autoCapitalize="none" autoCorrect={false} keyboardType="url"
            placeholder="http://homeassistant.local:8123/api/webhook/…" placeholderTextColor={C.faint} />
          {f.hook && !validHook(f.hook) ? <Text style={[S.dim, { color: C.danger, marginTop: 4 }]}>{t('Only addresses starting with http:// or https://.')}</Text> : null}
          <Text style={[S.dim, { marginTop: 4, fontSize: 12 }]}>{t('MOOP sends this address an empty POST with the number of shakes, nothing else. It is the only request besides the AI assistant, and only to the address you enter.')}</Text>
        </View>
      ) : null}
      <Text style={[S.dim, { marginTop: 10, fontSize: 12 }]}>{t('After the last shake MOOP waits about a second, then counts. While this is on, the band stays in its camera mode and MOOP stays connected in the background.')}</Text>
    </Card>
  );
}
