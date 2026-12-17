import { Tabs } from 'expo-router';

import { t } from '@/src/ui/i18n';
import { useQuickActions } from '@/src/ui/quick';
import { TabBar } from '@/src/ui/tabbar';
import { useTheme } from '@/src/ui/theme';

export default function TabsLayout() {
  const { C } = useTheme();
  // here and not in the root layout: a quick action navigates, and the root layout must be mounted first
  useQuickActions();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg }, animation: 'shift' }}>
      <Tabs.Screen name="index" options={{ title: t('Today') }} />
      <Tabs.Screen name="workouts" options={{ title: t('Workouts') }} />
      <Tabs.Screen name="ai" options={{ title: t('AI') }} />
      <Tabs.Screen name="band" options={{ title: t('Band') }} />
      <Tabs.Screen name="me" options={{ title: t('Me') }} />
    </Tabs>
  );
}
