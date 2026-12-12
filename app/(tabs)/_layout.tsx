import { Tabs } from 'expo-router';

import { t } from '@/src/ui/i18n';
import { TabBar } from '@/src/ui/tabbar';
import { C } from '@/src/ui/theme';

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg }, animation: 'shift' }}>
      <Tabs.Screen name="index" options={{ title: t('Today') }} />
      <Tabs.Screen name="workouts" options={{ title: t('Workouts') }} />
      <Tabs.Screen name="band" options={{ title: t('Band') }} />
      <Tabs.Screen name="me" options={{ title: t('Me') }} />
    </Tabs>
  );
}
