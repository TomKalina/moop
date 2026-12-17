// The bottom menu: a rounded, see-through bar floating over the screen (blurred behind in the browser); the open tab sits on a
// tinted pill. Screens keep room for it at the bottom (`S.content`). Above it the content fades into the background, so a card
// half under the bar looks covered rather than tappable, and the bar slides away while a tab screen scrolls down (barState.ts).
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Icon, type IconName } from './icons.tsx';
import { barHidden } from './barState.ts';
import { tick } from './haptics.ts';
import { useTheme } from './theme.ts';

const FADE = 44;

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { C, design } = useTheme();
  const performance = design === 'performance';
  const wellness = design === 'wellness';
  const selectedBg = performance ? C.primary : wellness ? '#CAEFDD' : C.pill;
  const selectedText = performance ? C.onPrimary : wellness ? '#175D4B' : C.pillText;
  const inactive = wellness ? '#F6FCF9' : C.dim;
  // the whole bar with its margin below, measured, is how far it slides away
  const height = useSharedValue(100);
  // another tab always shows the bar: a short screen that cannot scroll would never bring it back
  useEffect(() => { barHidden.value = withTiming(0, { duration: 200 }); }, [state.index]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: barHidden.value * (height.value + FADE) }] }));
  return (
    <Animated.View pointerEvents="box-none" onLayout={(e) => { height.value = e.nativeEvent.layout.height; }}
      style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingBottom: Math.max(insets.bottom, 12) }, slide]}>
      <Svg pointerEvents="none" width="100%" height={FADE} style={{ position: 'absolute', left: 0, right: 0, top: -FADE }}>
        <Defs>
          <LinearGradient id="tabbar-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={C.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={C.bg} stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={FADE} fill="url(#tabbar-fade)" />
      </Svg>
      <View accessibilityRole="tablist" style={[{ flexDirection: 'row', maxWidth: 560, width: '100%', alignSelf: 'center', // the phone has no blur behind the bar, so there it is nearly solid
        backgroundColor: Platform.OS === 'web' ? C.glass : C.glassSolid, borderColor: C.line, borderWidth: 1, borderRadius: performance ? 12 : 30, padding: 6, gap: 2, boxShadow: C.dark ? '0 10px 30px rgba(0,0,0,0.55)' : '0 10px 30px rgba(15,23,42,0.16)' }, Platform.OS === 'web' && ({ backdropFilter: 'blur(20px) saturate(160%)' } as object)]}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const title = descriptors[route.key].options.title ?? route.name;
          const press = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) { tick(); navigateToTab(route.key); }
          };
          return (
            <Pressable key={route.key} onPress={press} accessibilityRole="tab" aria-selected={focused} accessibilityLabel={title}
              style={({ pressed }) => [{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 58, borderRadius: performance ? 8 : 24, backgroundColor: focused ? selectedBg : 'transparent' }, pressed && { opacity: 0.6 }]}>
              <Icon name={(route.name === 'index' ? 'today' : route.name) as IconName} size={22} color={focused ? selectedText : inactive} weight={focused ? 2.2 : 1.8} />
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontSize: 12, lineHeight: 16, fontWeight: focused ? '700' : '500', color: focused ? selectedText : inactive }}>{title}</Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}
