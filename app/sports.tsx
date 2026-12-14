// The owner's favourite sports: offered first wherever a sport is picked (starting a workout, "Was it a workout?").
import { Text, View } from 'react-native';

import { toggleFavouriteSport, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Item, pickableSports, Screen, sport } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

const Tick = ({ on }: { on: boolean }) => <Text style={{ color: on ? C.text : C.faint, fontSize: 18, minWidth: 18 }}>{on ? '✓' : '+'}</Text>;

export default function Sports() {
  const favourites = useApp((s) => s.data.sports) ?? [];
  const rest = pickableSports().filter((x) => !favourites.includes(x));
  return (
    <Screen title={t('Favourite sports')} back>
      <Text style={[S.dim, { marginBottom: 10 }]}>{t('Tap the sports you do. They are offered first wherever you pick a sport; all the others stay under "More sports".')}</Text>
      <Text style={S.h2}>{t('Your favourites')}</Text>
      {favourites.length ? (
        <View style={S.list}>
          {favourites.map((type, i) => <Item key={type} first={i === 0} title={sport(type)} onPress={() => toggleFavouriteSport(type)} right={<Tick on />} />)}
        </View>
      ) : <Text style={[S.dim, { marginBottom: 6 }]}>{t('None yet.')}</Text>}
      <Text style={[S.h2, { marginTop: 14 }]}>{t('All sports')}</Text>
      <View style={S.list}>
        {rest.map((type, i) => <Item key={type} first={i === 0} title={sport(type)} onPress={() => toggleFavouriteSport(type)} right={<Tick on={false} />} />)}
      </View>
    </Screen>
  );
}
