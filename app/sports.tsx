// The owner's sports: favourites (offered first wherever a sport is picked), their own sports, and the ones taken off the lists.
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { DEFAULT_RULES, effortLimit } from '@/src/data/efforts';
import { dayKey } from '@/src/data/model';
import { SPORT_ICONS } from '@/src/data/sportIcons';
import { CUSTOM_FROM } from '@/src/data/sportNames';
import { addOwnSport, hideSport, setEffortRules, setSportIcon, showSport, toggleFavouriteSport, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Icon, type IconName } from '@/src/ui/icons';
import { allSports, Btn, Card, Item, pickableSports, Screen, Seg, sport, sportIconName, useOwnSports, useSportIcons } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const Mark = ({ on }: { on: boolean }) => {
  const { C } = useTheme();
  return <Text style={{ color: on ? C.text : C.faint, fontSize: 18, minWidth: 18, textAlign: 'center' }}>{on ? '✓' : '+'}</Text>;
};

/** The icons to pick from, in a sheet over the list. */
function IconSheet({ type, close }: { type: number | null; close: () => void }) {
  const { C, S } = useTheme();
  const icons = useSportIcons();
  return (
    <Modal visible={type !== null} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={close} accessibilityLabel={t('Close')} />
      <View style={{ backgroundColor: C.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: C.line, padding: 16, paddingBottom: 34, maxHeight: '70%' }}>
        <Text style={[S.h2, { marginBottom: 10 }]}>{type !== null ? t('Icon for {sport}', { sport: sport(type) }) : ''}</Text>
        <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {type !== null ? SPORT_ICONS.map((icon) => {
            const on = sportIconName(type, icons) === `sport_${icon}`;
            return (
              <Pressable key={icon} accessibilityRole="button" accessibilityLabel={icon} accessibilityState={{ selected: on }} onPress={() => { setSportIcon(type, icon); close(); }}
                style={[S.btn, { width: 54, height: 54, paddingHorizontal: 0 }, on && S.btnPrimary]}>
                <Icon name={`sport_${icon}` as IconName} size={26} color={on ? C.onPrimary : C.text} />
              </Pressable>
            );
          }) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** A sport's row: its icon (tap to change), tap for favourite, × to take it off the lists. */
function Row({ type, first, favourite, pickIcon }: { type: number; first: boolean; favourite: boolean; pickIcon: (type: number) => void }) {
  const { C, S } = useTheme();
  const icons = useSportIcons();
  return (
    <Item first={first} title={sport(type)} sub={type >= CUSTOM_FROM ? t('Your own sport') : undefined} onPress={() => toggleFavouriteSport(type)}
      right={
        <View style={[S.row, { gap: 14 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Icon for {sport}', { sport: sport(type) })} hitSlop={8} onPress={() => pickIcon(type)}>
            <Icon name={sportIconName(type, icons)} size={22} color={C.text} />
          </Pressable>
          <Mark on={favourite} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('Remove {sport} from the list', { sport: sport(type) })} hitSlop={10} onPress={() => hideSport(type)}>
            <Text style={{ color: C.faint, fontSize: 18, minWidth: 18, textAlign: 'center' }}>×</Text>
          </Pressable>
        </View>
      } />
  );
}

export default function Sports() {
  const { C, S } = useTheme();
  const favourites = useApp((s) => s.data.sports) ?? [];
  const own = useOwnSports();
  const hidden = own.hiddenSports ?? [];
  const [name, setName] = useState('');
  const [iconFor, setIconFor] = useState<number | null>(null);
  const shownFavourites = favourites.filter((x) => !hidden.includes(x));
  const rest = pickableSports(own).filter((x) => !favourites.includes(x));
  const gone = allSports(own).filter((x) => hidden.includes(x)).sort((a, b) => sport(a).localeCompare(sport(b)));
  const add = () => { if (name.trim()) { addOwnSport(name); setName(''); } };
  const rules = useApp((s) => s.data.effortRules) ?? DEFAULT_RULES;
  // the limit for today's resting heart rate, to show what a setting means in beats per minute
  const limit = useApp((s) => effortLimit({ ...s.data, effortRules: rules }, dayKey(Date.now())));
  return (
    <Screen title={t('Sports')} back>
      <Text style={[S.dim, { marginBottom: 10 }]}>{t('Tap the sports you do. They are offered first wherever you pick a sport; all the others stay under "More sports". Tap an icon to change it; × takes a sport off the lists.')}</Text>
      <Card>
        <Text style={S.h2}>{t('Add your own sport')}</Text>
        <View style={[S.row, { marginTop: 6 }]}>
          <TextInput accessibilityLabel={t('Name of the sport')} style={[S.input, { flex: 1 }]} value={name} onChangeText={setName} placeholder={t('e.g. Climbing')}
            placeholderTextColor={C.faint} maxLength={40} returnKeyType="done" onSubmitEditing={add} />
          <Btn small primary disabled={!name.trim()} label={t('Add')} onPress={add} />
        </View>
        <Text style={[S.dim, { marginTop: 6 }]}>{t('The band does not know your own sports: started on the band they are recorded as free training and filed under your name.')}</Text>
      </Card>
      <Card>
        <Text style={S.h2}>{t('Was it a workout?')}</Text>
        <Text style={[S.dim, { marginBottom: 8 }]}>{t('When Today asks about raised heart rate without a workout. Lower: it asks about more, including a brisk walk or stress. Higher: only about hard trainings.')}</Text>
        <Text style={[S.dim, { marginBottom: 4 }]}>{t('Heart rate from')}</Text>
        <Seg label={t('Heart rate from')} value={rules.reserve} onChange={(reserve) => setEffortRules({ ...rules, reserve })}
          options={[30, 40, 50].map((n) => ({ value: n, label: t(n === 30 ? 'Lower' : n === 40 ? 'Middle' : 'Higher') }))} />
        <Text style={[S.dim, { marginTop: 10, marginBottom: 4 }]}>{t('At least')}</Text>
        <Seg label={t('At least')} value={rules.minutes} onChange={(minutes) => setEffortRules({ ...rules, minutes })}
          options={[20, 30, 45].map((n) => ({ value: n, label: `${n} min` }))} />
        <Text style={[S.text, { marginTop: 10 }]}>{t('For you today: from {bpm} bpm for at least {n} minutes.', { bpm: limit, n: rules.minutes })}</Text>
        <Text style={[S.dim, { marginTop: 4, fontSize: 11 }]}>{t('The limit is your resting heart rate plus {p} % of the way to your maximum (208 − 0.7 × age).', { p: rules.reserve })}</Text>
      </Card>
      <Text style={S.h2}>{t('Your favourites')}</Text>
      {shownFavourites.length ? (
        <View style={S.list}>{shownFavourites.map((type, i) => <Row key={type} type={type} first={i === 0} favourite pickIcon={setIconFor} />)}</View>
      ) : <Text style={[S.dim, { marginBottom: 6 }]}>{t('None yet.')}</Text>}
      <Text style={[S.h2, { marginTop: 14 }]}>{t('All sports')}</Text>
      <View style={S.list}>{rest.map((type, i) => <Row key={type} type={type} first={i === 0} favourite={false} pickIcon={setIconFor} />)}</View>
      {gone.length ? (
        <>
          <Text style={[S.h2, { marginTop: 14 }]}>{t('Removed from the lists')}</Text>
          <View style={S.list}>
            {gone.map((type, i) => <Item key={type} first={i === 0} title={sport(type)} sub={t('Tap to bring it back')} onPress={() => showSport(type)} right={<Mark on={false} />} />)}
          </View>
        </>
      ) : null}
      <IconSheet type={iconFor} close={() => setIconFor(null)} />
    </Screen>
  );
}
