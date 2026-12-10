import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { t } from '@/src/ui/i18n';
import { C } from '@/src/ui/theme';

const icon = (glyph: string) => ({ focused }: { focused: boolean }) => <Text style={{ color: focused ? C.text : C.faint, fontSize: 18 }} accessibilityElementsHidden importantForAccessibility="no">{glyph}</Text>;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false, sceneStyle: { backgroundColor: C.bg },
      tabBarStyle: { backgroundColor: '#0A0E16', borderTopColor: C.line }, tabBarActiveTintColor: C.text, tabBarInactiveTintColor: C.faint,
    }}>
      <Tabs.Screen name="index" options={{ title: t('Today'), tabBarIcon: icon('◎') }} />
      <Tabs.Screen name="workouts" options={{ title: t('Workouts'), tabBarIcon: icon('⚡') }} />
      <Tabs.Screen name="band" options={{ title: t('Band'), tabBarIcon: icon('⌚') }} />
      <Tabs.Screen name="me" options={{ title: t('Me'), tabBarIcon: icon('☺') }} />
    </Tabs>
  );
}
