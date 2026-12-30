// The cards of the Today screen the owner arranges: which show, in what order, and which values tiles stay out. Pure.
export const TODAY_CARDS = ['question', 'effort', 'words', 'strain', 'activity', 'sleep', 'values', 'trends', 'workouts', 'journal', 'ai', 'relax'] as const;
export type TodayCard = (typeof TODAY_CARDS)[number];
export const TODAY_TILES = ['hr', 'hrv', 'spo2', 'stress', 'strength', 'temp'] as const;
/** `v` 2: the layout after the strain card left the defaults (0.5.30); an older one gets it hidden once. */
export type TodayLayout = { order: TodayCard[]; hidden: TodayCard[]; hiddenTiles: string[]; v?: number };

/** Out of the way by default: the rings already show strain and tonight's sleep, the AI assistant has its own tab, guided
 * breathing is under Me. */
export const DEFAULT_LAYOUT: TodayLayout = { order: [...TODAY_CARDS], hidden: ['strain', 'ai', 'relax'], hiddenTiles: [], v: 2 };

/** The hidden cards, with the strain card hidden in a layout saved before version 2. */
export function hiddenCards(layout: TodayLayout | undefined): TodayCard[] {
  if (!layout) return DEFAULT_LAYOUT.hidden;
  return layout.v === 2 ? layout.hidden : [...new Set<TodayCard>([...layout.hidden, 'strain'])];
}

const normal = (layout: TodayLayout | undefined): TodayLayout => ({ ...DEFAULT_LAYOUT, ...layout, hidden: hiddenCards(layout), v: 2 });

/** The owner's order, with cards added in later versions at their default place and unknown ones dropped. */
export function cardOrder(layout: TodayLayout | undefined): TodayCard[] {
  const known = (layout?.order ?? []).filter((c): c is TodayCard => (TODAY_CARDS as readonly string[]).includes(c));
  const out = [...known];
  // a missing card goes right after the card before it in the default order (or first)
  TODAY_CARDS.forEach((c, i) => {
    if (out.includes(c)) return;
    const before = TODAY_CARDS.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, c);
  });
  return out;
}

/** The cards to show, in order. */
export const visibleCards = (layout: TodayLayout | undefined) => {
  const hidden = hiddenCards(layout);
  return cardOrder(layout).filter((c) => !hidden.includes(c));
};

/** One card a place up (-1) or down (1). */
export function moveCard(layout: TodayLayout | undefined, card: TodayCard, by: -1 | 1): TodayLayout {
  const order = cardOrder(layout);
  const i = order.indexOf(card);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return layout ?? DEFAULT_LAYOUT;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...normal(layout), order };
}

/** A card or a values tile shown or not. */
export function toggleCard(layout: TodayLayout | undefined, card: TodayCard, on: boolean): TodayLayout {
  const l = normal(layout);
  return { ...l, hidden: on ? l.hidden.filter((c) => c !== card) : [...new Set([...l.hidden, card])] };
}
export function toggleTile(layout: TodayLayout | undefined, tile: string, on: boolean): TodayLayout {
  const l = normal(layout);
  return { ...l, hiddenTiles: on ? l.hiddenTiles.filter((x) => x !== tile) : [...new Set([...l.hiddenTiles, tile])] };
}
