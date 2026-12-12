import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { loadTheme, takeReturnTo, useThemeChoice } from '@/src/state/appearance';
import { loadHealth } from '@/src/state/health';
import { init } from '@/src/state/store';
import { applyTheme, C, resolveTheme } from '@/src/ui/theme';

export default function RootLayout() {
  useEffect(() => { void loadTheme(); void loadHealth(); void init(); }, []);
  const name = resolveTheme(useThemeChoice(), useColorScheme());
  // before the children render, so they read the new colours; the key below remounts them
  applyTheme(name);
  useEffect(() => {
    const back = takeReturnTo();
    if (back) setTimeout(() => router.navigate(back as never), 0);
  }, [name]);
  return (
    <SafeAreaProvider key={name}>
      <StatusBar style={C.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'fade' }} />
    </SafeAreaProvider>
  );
}
