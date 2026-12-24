import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  AmiriQuran_400Regular,
} from '@expo-google-fonts/amiri-quran';
import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_800ExtraBold,
} from '@expo-google-fonts/cairo';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AudioProvider } from './src/context/AudioContext';
import { QuranProvider } from './src/context/QuranContext';
import { SettingsProvider } from './src/context/SettingsContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { ThemeProvider, useTheme } from './src/theme';

// Keep the native splash visible while fonts, theme and settings hydrate.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

const FONT_MAP = {
  AmiriQuran_400Regular,
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_800ExtraBold,
} as const;

interface AppShellProps {
  /** True once fonts, persisted theme and persisted settings are all ready. */
  ready: boolean;
}

/**
 * Themed root once hydrated. Owns the status bar style and hides the native
 * splash screen as soon as the first real frame is committed.
 */
function AppShell({ ready }: AppShellProps) {
  const { colors, isDark } = useTheme();

  useEffect(() => {
    if (!ready) return undefined;
    const frame = requestAnimationFrame(() => {
      SplashScreen.hideAsync().catch(() => undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [ready]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AppNavigator />
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </View>
  );
}

/**
 * سَكِينَة — a serene Quran reader and listener.
 *
 * Provider order:
 *   GestureHandlerRootView → SafeAreaProvider → ThemeProvider (palette +
 *   persisted mode) → SettingsProvider (font size, last read, reciter) →
 *   QuranProvider (offline validated text) → AudioProvider (expo-av streaming)
 *   → AppNavigator.
 *
 * ThemeProvider and SettingsProvider render their children only after local
 * storage has been restored, preventing any light/dark or RTL layout flash.
 */
export default function App() {
  const [fontsLoaded, fontError] = useFonts(FONT_MAP);
  const [themeReady, setThemeReady] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);

  const handleThemeReady = useCallback(() => setThemeReady(true), []);
  const handleSettingsReady = useCallback(() => setSettingsReady(true), []);

  const fontsReady = fontsLoaded || fontError != null;

  useEffect(() => {
    if (fontError) {
      console.warn('[App] Custom fonts failed to load; falling back to system fonts.', fontError);
    }
  }, [fontError]);

  // Keep the native splash up until the fonts are available.
  if (!fontsReady) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider onReady={handleThemeReady}>
          <SettingsProvider onReady={handleSettingsReady}>
            <QuranProvider>
              <AudioProvider>
                <AppShell ready={themeReady && settingsReady} />
              </AudioProvider>
            </QuranProvider>
          </SettingsProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
