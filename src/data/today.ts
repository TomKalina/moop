// The cards of the Today screen the owner arranges: which show, in what order, and which values tiles stay out. Pure.
export const TODAY_CARDS = ['effort', 'strain', 'activity', 'sleep', 'values', 'trends', 'workouts', 'journal', 'ai', 'relax'] as const;
export type TodayCard = (typeof TODAY_CARDS)[number];
export const TODAY_TILES = ['hr', 'hrv', 'spo2', 'stress', 'strength', 'temp'] as const;
export type TodayLayout = { order: TodayCard[]; hidden: TodayCard[]; hiddenTiles: string[] };

/** Out of the way by default: the AI assistant has its own tab, guided breathing is under Me. */
export const DEFAULT_LAYOUT: TodayLayout = { order: [...TODAY_CARDS], hidden: ['ai', 'relax'], hiddenTiles: [] };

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
  const hidden = layout?.hidden ?? DEFAULT_LAYOUT.hidden;
  return cardOrder(layout).filter((c) => !hidden.includes(c));
};

/** One card a place up (-1) or down (1). */
export function moveCard(layout: TodayLayout | undefined, card: TodayCard, by: -1 | 1): TodayLayout {
  const order = cardOrder(layout);
  const i = order.indexOf(card);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return layout ?? DEFAULT_LAYOUT;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...DEFAULT_LAYOUT, ...layout, order };
}

/** A card or a values tile shown or not. */
export function toggleCard(layout: TodayLayout | undefined, card: TodayCard, on: boolean): TodayLayout {
  const l = { ...DEFAULT_LAYOUT, ...layout };
  return { ...l, hidden: on ? l.hidden.filter((c) => c !== card) : [...new Set([...l.hidden, card])] };
}
export function toggleTile(layout: TodayLayout | undefined, tile: string, on: boolean): TodayLayout {
  const l = { ...DEFAULT_LAYOUT, ...layout };
  return { ...l, hiddenTiles: on ? l.hiddenTiles.filter((x) => x !== tile) : [...new Set([...l.hiddenTiles, tile])] };
}
