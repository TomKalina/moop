// Which icon a sport shows (ui/icons.tsx, the `sport_` ones): a default for each kind, which the owner can change. Pure.
export const SPORT_ICONS = [
  'activity', 'walk', 'run', 'bike', 'swim', 'hike', 'ski', 'skate', 'hockey', 'football', 'basketball', 'volleyball', 'tennis', 'pingpong', 'golf',
  'rugby', 'baseball', 'dance', 'yoga', 'dumbbell', 'biceps', 'hiit', 'flame', 'boxing', 'swords', 'shield', 'sail', 'trophy', 'target', 'heart',
  'timer', 'whistle', 'medal', 'person', 'trees', 'sun',
] as const;
export type SportIcon = (typeof SPORT_ICONS)[number];

const DEFAULT: Record<number, SportIcon> = {
  0: 'walk', 25: 'walk', 26: 'walk', 252: 'walk', 1: 'run', 20: 'run', 27: 'run', 251: 'run', 2: 'bike', 17: 'bike', 3: 'timer', 4: 'target',
  5: 'basketball', 6: 'football', 7: 'swim', 8: 'hike', 9: 'tennis', 12: 'yoga', 13: 'dumbbell', 14: 'dance', 19: 'sail', 21: 'ski', 23: 'dumbbell',
  24: 'biceps', 60: 'biceps', 62: 'yoga', 64: 'person', 65: 'dumbbell', 78: 'hiit', 99: 'volleyball', 101: 'hockey', 102: 'pingpong', 110: 'skate',
  1001: 'flame', 1002: 'swords', 1003: 'boxing', 1004: 'shield',
};

/** The icon of a sport: the owner's choice, else its default, else a pulse line. */
export const sportIcon = (type: number, chosen?: Record<string, string>): SportIcon => {
  const own = chosen?.[String(type)];
  return own && (SPORT_ICONS as readonly string[]).includes(own) ? (own as SportIcon) : DEFAULT[type] ?? 'activity';
};
