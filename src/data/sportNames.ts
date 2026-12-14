// The English names of the band's workout kinds; the screens translate them (ui/kit.tsx sport()), the AI summary uses them as
// they are. Pure, so the tests run it under node.
export const SPORT_NAMES: Record<number, string> = {
  0: 'Walking', 1: 'Running', 2: 'Cycling', 3: 'Skipping', 4: 'Badminton', 5: 'Basketball', 6: 'Football', 7: 'Swimming', 8: 'Hiking', 9: 'Tennis', 12: 'Yoga',
  13: 'Fitness', 14: 'Dancing', 16: 'Elliptical', 17: 'Indoor cycling', 18: 'Free training', 19: 'Rowing machine', 20: 'Trail running', 21: 'Skiing',
  23: 'Dumbbells', 24: 'Sit-ups', 25: 'On foot', 26: 'Indoor walking', 27: 'Indoor running', 60: 'Core training', 62: 'Pilates', 64: 'Stretching', 65: 'Strength',
  78: 'HIIT', 99: 'Volleyball', 101: 'Hockey', 102: 'Table tennis', 110: 'Ice skating', 251: 'Running (detected)', 252: 'Walking (detected)', 255: 'Activity (detected)',
  // MOOP's own kinds, which the band does not know: started on the band as BAND_KIND says, filed under their own name
  1001: 'CrossFit', 1002: 'MMA', 1003: 'Boxing', 1004: 'BJJ',
};

/** The owner's own sports get numbers from here up. */
export const CUSTOM_FROM = 2001;
export type CustomSport = { id: number; name: string };

/** The band's kind a sport is started as when the band does not know it: HIIT for CrossFit, free training for the rest. */
export const BAND_KIND: Record<number, number> = { 1001: 78 };
export const bandKind = (type: number) => (type < 1000 ? type : BAND_KIND[type] ?? 18);

/** A kind's English name (or the owner's own name for it), or its number when it has none. */
export const sportName = (type: number, custom?: readonly CustomSport[]) =>
  SPORT_NAMES[type] ?? custom?.find((c) => c.id === type)?.name ?? `sport ${type}`;
