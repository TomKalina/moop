import { type ErrorBoundaryProps, router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { loadTheme, takeReturnTo, useSteadyScheme, useThemeChoice } from '@/src/state/appearance';
import { loadHealth } from '@/src/state/health';
import { listenTaps, loadNotify } from '@/src/state/notify';
import { startWorkoutNotice } from '@/src/state/workoutNotice';
import { init, logNote, notify } from '@/src/state/store';
import { applyTheme, C, resolveTheme } from '@/src/ui/theme';

/** Instead of closing, the app shows what went wrong, so the owner can send it (also an error while loading the background read). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <Problem error={error} retry={retry} />;
}

function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const text = error instanceof Error ? `${error.message}\n\n${error.stack ?? ''}` : String(error);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#05070D' }} contentContainerStyle={{ padding: 24, paddingTop: 64, gap: 12 }}>
      <Text style={{ color: '#F4F6FA', fontSize: 22 }}>MOOP: something went wrong</Text>
      <Text style={{ color: '#A9B3C4' }}>Please send a screenshot of this text to the developer (github.com/TomKalina/moop/issues).</Text>
      <Text selectable style={{ color: '#F4F6FA', fontFamily: 'monospace', fontSize: 11 }}>{text.slice(0, 3000)}</Text>
      {retry ? <View><Text style={{ color: '#36C2B4', fontSize: 16, paddingVertical: 12 }} onPress={retry}>Try again</Text></View> : null}
    </ScrollView>
  );
}

export default function RootLayout() {
  useEffect(() => {
    void loadTheme(); void loadHealth(); void loadNotify(); void init();
    startWorkoutNotice();
    // a tap on a reminder (the calm-down one) opens its screen
    listenTaps((url) => router.push(url as never));
    // the background read failed to load (index.ts): the app runs without it and says why
    const e = (globalThis as { moopStartupError?: unknown }).moopStartupError;
    if (e) notify(`Background reading is off: ${e instanceof Error ? e.message : String(e)}`);
  }, []);
  const name = resolveTheme(useThemeChoice(), useSteadyScheme());
  const first = useRef(true);
  // before the children render, so they read the new colours; the key below remounts them
  applyTheme(name);
  useEffect(() => {
    // every switch rebuilds the whole app: worth a line in the communication log when looking for a freeze
    if (first.current) first.current = false;
    else logNote(`colours switched to ${name}: the app was rebuilt`);
    const back = takeReturnTo();
    if (back) setTimeout(() => router.navigate(back as never), 0);
  }, [name]);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider key={name}>
        <StatusBar style={C.dark ? 'light' : 'dark'} />
        {/* detail screens slide in from the right, like the rest of the phone */}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
