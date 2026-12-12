// The bottom menu: a rounded, see-through bar floating over the screen (blurred behind in the browser); the open tab sits on a
// tinted pill. Screens keep room for it at the bottom (`S.content`).
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Platform, Pressable, Text, View } from 'react-native';

import { Icon, type IconName } from './icons.tsx';
import { tick } from './haptics.ts';
import { C } from './theme.ts';

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingBottom: Math.max(insets.bottom, 12) }}>
      <View accessibilityRole="tablist" style={[{ flexDirection: 'row', maxWidth: 560, width: '100%', alignSelf: 'center', // the phone has no blur behind the bar, so there it is nearly solid
        backgroundColor: Platform.OS === 'web' ? C.glass : C.glassSolid, borderColor: C.line, borderWidth: 1, borderRadius: 32, padding: 6, gap: 4, boxShadow: C.dark ? '0 10px 30px rgba(0,0,0,0.55)' : '0 10px 30px rgba(15,23,42,0.16)' }, Platform.OS === 'web' && ({ backdropFilter: 'blur(20px) saturate(160%)' } as object)]}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const title = descriptors[route.key].options.title ?? route.name;
          const press = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) { tick(); navigateToTab(route.key); }
          };
          return (
            <Pressable key={route.key} onPress={press} accessibilityRole="tab" aria-selected={focused} accessibilityLabel={title}
              style={({ pressed }) => [{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 54, borderRadius: 26, backgroundColor: focused ? C.pill : 'transparent' }, pressed && { opacity: 0.6 }]}>
              <Icon name={(route.name === 'index' ? 'today' : route.name) as IconName} size={22} color={focused ? C.pillText : C.faint} weight={focused ? 2.2 : 1.8} />
              <Text numberOfLines={1} style={{ fontSize: 11, lineHeight: 15, fontWeight: focused ? '700' : '500', color: focused ? C.pillText : C.faint }}>{title}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
