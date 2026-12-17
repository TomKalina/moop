import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import type { DesignStyle } from './design';
import { palette } from './palette';

export function ThemePreview({ design, dark }: { design: DesignStyle; dark: boolean }) {
  const C = palette(design, dark);
  return (
    <View pointerEvents="none" style={{ backgroundColor: C.bg, aspectRatio: 94 / 112, width: '100%', maxHeight: 176 }}>
      <Svg width="100%" height="100%" viewBox="0 0 94 112">
        <Rect x={8} y={10} width={design === 'wellness' ? 50 : 26} height={5} rx={2} fill={C.text} />
        {design === 'minimal' ? (
          <>
            {[C.teal, C.violet, C.coral].map((colour, i) => (
              <Circle key={i} cx={47} cy={47} r={22 - 5 * i} fill="none" stroke={colour} strokeWidth={3.5}
                strokeDasharray={[[112, 90, 22][i], 150]} rotation={-90} origin="47,47" />
            ))}
            {[C.violet, C.hr, C.coral].map((colour, i) => (
              <G key={i} transform={`translate(0 ${79 + i * 10})`}>
                <Path d="M8 0h32" stroke={C.dim} strokeWidth={3} />
                <Path d="M66 0h18" stroke={colour} strokeWidth={3} />
              </G>
            ))}
          </>
        ) : design === 'performance' ? (
          <>
            <Circle cx={47} cy={44} r={23} stroke={C.primary} strokeWidth={4} strokeDasharray={[1.6, 2.4]} fill="none" />
            <Circle cx={47} cy={44} r={18} stroke={C.primary} strokeWidth={3} strokeDasharray={[91, 120]} fill="none" rotation={-90} origin="47,44" />
            <Path d="M34 44h7l4 -7 4 14 4 -7h7" fill="none" stroke={C.primary} strokeWidth={2} />
            <Rect x={8} y={74} width={78} height={6} rx={1} fill={C.track} />
            <Path d="M8 77h24" stroke={C.primary} strokeWidth={6} strokeDasharray={[3, 1]} />
            <Rect x={8} y={87} width={37} height={17} rx={3} fill={C.card} />
            <Rect x={49} y={87} width={37} height={17} rx={3} fill={C.card} />
            <Path d="M14 96h18" stroke={C.violet} strokeWidth={4} />
            <Path d="M55 96h18" stroke={C.hr} strokeWidth={4} />
          </>
        ) : (
          <>
            <Rect x={7} y={24} width={80} height={42} rx={9} fill={C.recoveryBg} />
            <Circle cx={29} cy={45} r={14} fill="none" stroke={C.teal} strokeWidth={3} strokeDasharray={[70, 90]} rotation={-90} origin="29,45" />
            <Path d="M50 41h28 M50 49h17" stroke={C.text} strokeWidth={3} />
            <Rect x={7} y={71} width={38} height={33} rx={8} fill={C.sleepBg} />
            <Rect x={49} y={71} width={38} height={33} rx={8} fill={C.heartBg} />
            <Path d="M14 91h23 M56 91h18" stroke={C.text} strokeWidth={4} />
          </>
        )}
      </Svg>
    </View>
  );
}
