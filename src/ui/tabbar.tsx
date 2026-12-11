// The bottom menu: a floating, rounded bar; the open tab sits on a tinted pill.
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, Text, View } from 'react-native';

import { Icon, type IconName } from './icons.tsx';
import { C } from './theme.ts';

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={{ backgroundColor: C.bg, paddingHorizontal: 14, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 10) }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', maxWidth: 560, width: '100%', alignSelf: 'center', backgroundColor: C.bar, borderColor: C.line, borderWidth: 1, borderRadius: 32, padding: 6, gap: 4 }}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const title = descriptors[route.key].options.title ?? route.name;
          const press = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) navigateToTab(route.key);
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
