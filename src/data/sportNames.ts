// The English names of the band's workout kinds; the screens translate them (ui/kit.tsx sport()), the AI summary uses them as
// they are. Pure, so the tests run it under node.
export const SPORT_NAMES: Record<number, string> = {
  0: 'Walking', 1: 'Running', 2: 'Cycling', 3: 'Skipping', 4: 'Badminton', 5: 'Basketball', 6: 'Football', 7: 'Swimming', 8: 'Hiking', 9: 'Tennis', 12: 'Yoga',
  13: 'Fitness', 14: 'Dancing', 16: 'Elliptical', 17: 'Indoor cycling', 18: 'Free training', 19: 'Rowing machine', 20: 'Trail running', 21: 'Skiing',
  23: 'Dumbbells', 24: 'Sit-ups', 25: 'On foot', 26: 'Indoor walking', 27: 'Indoor running', 60: 'Core training', 62: 'Pilates', 64: 'Stretching', 65: 'Strength',
  78: 'HIIT', 99: 'Volleyball', 101: 'Hockey', 102: 'Table tennis', 110: 'Ice skating', 251: 'Running (detected)', 252: 'Walking (detected)', 255: 'Activity (detected)',
};

/** A kind's English name, or its number when it has none. */
export const sportName = (type: number) => SPORT_NAMES[type] ?? `sport ${type}`;
