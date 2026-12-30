// Setting up Today: which cards show, in what order, and which values (heart rate, HRV, …) get a tile.
import { Pressable, Text, View } from 'react-native';

import { cardOrder, DEFAULT_LAYOUT, hiddenCards, moveCard, TODAY_TILES, type TodayCard, toggleCard, toggleTile } from '@/src/data/today';
import { setTodayLayout, useApp } from '@/src/state/store';
import { t } from '@/src/ui/i18n';
import { Icon } from '@/src/ui/icons';
import { Btn, Card, Screen, Toggle } from '@/src/ui/kit';
import { useTheme } from '@/src/ui/theme';

const NAME: Record<TodayCard, string> = {
  question: 'Question of the day', effort: 'Was it a workout?', words: 'The day in words', strain: 'Strain and sleep', activity: 'Activity', sleep: 'Sleep', values: 'Values',
  trends: 'Trends', workouts: 'Workouts', journal: 'Journal', ai: 'AI assistant', relax: 'Calm down',
};
const TILE: Record<(typeof TODAY_TILES)[number], string> = {
  hr: 'Heart rate', hrv: 'HRV', spo2: 'Blood oxygen', stress: 'Stress', strength: 'Body energy', temp: 'Band temperature',
};

/** A small arrow button to move a card. */
function Arrow({ up, label, disabled, onPress }: { up: boolean; label: string; disabled: boolean; onPress: () => void }) {
  const { C, S } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={6}
      style={[S.btn, { minHeight: 34, width: 34, paddingHorizontal: 0, opacity: disabled ? 0.3 : 1 }]}>
      <View style={{ transform: [{ rotate: up ? '90deg' : '-90deg' }] }}><Icon name="back" size={16} color={C.text} /></View>
    </Pressable>
  );
}

export default function TodayEdit() {
  const { S } = useTheme();
  const layout = useApp((s) => s.data.todayLayout) ?? DEFAULT_LAYOUT;
  const order = cardOrder(layout);
  const hidden = hiddenCards(layout);
  return (
    <Screen title={t('Edit Today')} back>
      <Text style={[S.dim, { marginBottom: 10 }]}>{t('Switch off what you do not need and move the rest with the arrows. The rings at the top always stay.')}</Text>
      <View style={S.list}>
        {order.map((card, i) => {
          const on = !hidden.includes(card);
          return (
            <View key={card} style={[S.item, i === 0 && { borderTopWidth: 0 }]}>
              <Text style={[S.text, { flex: 1, opacity: on ? 1 : 0.5 }]}>{t(NAME[card])}</Text>
              <View style={[S.row, { gap: 6 }]}>
                <Arrow up label={t('Move {card} up', { card: t(NAME[card]) })} disabled={i === 0} onPress={() => setTodayLayout(moveCard(layout, card, -1))} />
                <Arrow up={false} label={t('Move {card} down', { card: t(NAME[card]) })} disabled={i === order.length - 1} onPress={() => setTodayLayout(moveCard(layout, card, 1))} />
                <Toggle label={t(NAME[card])} value={on} onChange={(v) => setTodayLayout(toggleCard(layout, card, v))} />
              </View>
            </View>
          );
        })}
      </View>
      {!hidden.includes('values') ? (
        <Card>
          <Text style={S.h2}>{t('Values')}</Text>
          <Text style={[S.dim, { marginBottom: 6 }]}>{t('The small tiles; a value the band did not measure that day shows no tile anyway.')}</Text>
          {TODAY_TILES.map((tile) => (
            <View key={tile} style={[S.between, { paddingVertical: 4 }]}>
              <Text style={S.text}>{t(TILE[tile])}</Text>
              <Toggle label={t(TILE[tile])} value={!layout.hiddenTiles.includes(tile)} onChange={(v) => setTodayLayout(toggleTile(layout, tile, v))} />
            </View>
          ))}
        </Card>
      ) : null}
      <Btn style={{ marginTop: 12 }} label={t('Back to the default')} onPress={() => setTodayLayout(DEFAULT_LAYOUT)} />
    </Screen>
  );
}
