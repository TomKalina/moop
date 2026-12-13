// Line icons from Lucide (lucide.dev, ISC licence, © Lucide Icons and Contributors), drawn on a 24 × 24 grid with
// react-native-svg so they stay sharp, take the scheme's colours and need no icon font.
import Svg, { Circle, Path } from 'react-native-svg';

const ICONS = {
  today: [['p', 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2']],
  workouts: [
    ['p', 'M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z'],
    ['p', 'm2.5 21.5 1.4-1.4'], ['p', 'm20.1 3.9 1.4-1.4'],
    ['p', 'M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z'],
    ['p', 'm9.6 14.4 4.8-4.8'],
  ],
  band: [
    ['p', 'M12 10v2.2l1.6 1'], ['p', 'm16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05'],
    ['p', 'm7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05'], ['c', '12 12 6'],
  ],
  me: [['p', 'M17.925 20.056a6 6 0 0 0-11.851.001'], ['c', '12 11 4'], ['c', '12 12 10']],
  back: [['p', 'm15 18-6-6 6-6']],
  next: [['p', 'm9 18 6-6-6-6']],
  settings: [
    ['p', 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'],
    ['c', '12 12 3'],
  ],
  send: [['p', 'm5 12 7-7 7 7'], ['p', 'M12 19V5']],
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name, color, size = 24, weight = 2 }: { name: IconName; color: string; size?: number; weight?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {ICONS[name].map(([kind, d], i) => {
        if (kind === 'p') return <Path key={i} d={d} />;
        const [cx, cy, r] = d.split(' ').map(Number);
        return <Circle key={i} cx={cx} cy={cy} r={r} />;
      })}
    </Svg>
  );
}
