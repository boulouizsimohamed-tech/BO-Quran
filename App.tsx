import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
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
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import SakinaIntro from './src/components/SakinaIntro';
import { UpdateModal } from './src/components/UpdateModal';
import { AudioProvider } from './src/context/AudioContext';
import { QuranProvider } from './src/context/QuranContext';
import { SettingsProvider } from './src/context/SettingsContext';
import { ReaderDisplayProvider } from './src/context/ReaderDisplayContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import {
  checkForUpdateOnStartup,
  getCurrentAppVersion,
  type UpdateInfo,
} from './src/services/updateService';
import { ThemeProvider, useTheme } from './src/theme';
import { hideSplashSafely, preventSplashAutoHideSafely } from './src/utils/splash';

// Keep the native splash visible while fonts, theme and settings hydrate.
preventSplashAutoHideSafely();

/** If bundled font loading stalls, keep going with system fonts. */
const FONT_LOAD_TIMEOUT_MS = 5000;
/** Last-resort guard so a stuck provider can never keep the splash forever. */
const SPLASH_READY_TIMEOUT_MS = 4000;
/** Short delay after startup so the silent release check never competes with boot. */
const SILENT_UPDATE_CHECK_DELAY_MS = 1600;

const FONT_MAP = {
  KFGQPCHafs: require('./assets/fonts/kfgqpc-hafs-v3.ttf'),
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
  const [introFinished, setIntroFinished] = useState(false);
  const [startupUpdate, setStartupUpdate] = useState<UpdateInfo | null>(null);

  const handleIntroFirstLayout = useCallback(() => {
    void hideSplashSafely();
  }, []);
  const handleIntroFinish = useCallback(() => setIntroFinished(true), []);

  // Last-resort guard: if the intro layer never reports layout, still reveal
  // the hydrated app instead of leaving the native splash stuck.
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => {
      void hideSplashSafely();
    }, 1500);
    return () => clearTimeout(timer);
  }, [ready]);

  // Silent, 24h-throttled release check. Starts only after the intro finishes
  // so its modal can never interrupt the opening experience.
  useEffect(() => {
    if (!ready || !introFinished) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      void checkForUpdateOnStartup()
        .then((update) => {
          if (!cancelled && update) setStartupUpdate(update);
        })
        .catch(() => {
          // Silent by design: background checks never surface network errors.
        });
    }, SILENT_UPDATE_CHECK_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [introFinished, ready]);

  return (
    <SakinaIntro
      ready={ready}
      onFirstLayout={handleIntroFirstLayout}
      onFinish={handleIntroFinish}
    >
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <AppNavigator />
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <UpdateModal
          visible={introFinished && startupUpdate != null}
          update={startupUpdate}
          currentVersion={getCurrentAppVersion()}
          onClose={() => setStartupUpdate(null)}
        />
      </View>
    </SakinaIntro>
  );
}

/**
 * سَكِينَة — a serene Quran reader and listener.
 *
 * Provider order:
 *   GestureHandlerRootView → SafeAreaProvider → ThemeProvider (palette +
 *   persisted mode) → SettingsProvider (font size, last read, reciter) →
 *   QuranProvider (offline validated text) → AudioProvider (expo-audio streaming)
 *   → AppNavigator.
 *
 * ThemeProvider and SettingsProvider render their children only after local
 * storage has been restored, preventing any light/dark or RTL layout flash.
 */
function AppRoot() {
  const [fontsLoaded, fontError] = useFonts(FONT_MAP);
  const [fontTimedOut, setFontTimedOut] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);

  const handleThemeReady = useCallback(() => setThemeReady(true), []);
  const handleSettingsReady = useCallback(() => setSettingsReady(true), []);

  const fontsReady = fontsLoaded || fontError != null || fontTimedOut;

  useEffect(() => {
    if (fontError) {
      console.warn('[App] Custom fonts failed to load; falling back to system fonts.', fontError);
    }
  }, [fontError]);

  useEffect(() => {
    if (fontsLoaded || fontError != null) return undefined;

    const timer = setTimeout(() => {
      console.warn('[App] Font loading timed out; continuing with system fonts.');
      setFontTimedOut(true);
    }, FONT_LOAD_TIMEOUT_MS);

    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (!fontsReady || (themeReady && settingsReady)) return undefined;

    const timer = setTimeout(() => {
      console.warn('[App] Startup readiness timed out; hiding splash to avoid a stuck launch.');
      void hideSplashSafely();
    }, SPLASH_READY_TIMEOUT_MS);

    return () => clearTimeout(timer);
  }, [fontsReady, themeReady, settingsReady]);

  // Keep the native splash up until the fonts are available (or time out).
  if (!fontsReady) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider onReady={handleThemeReady}>
          <SettingsProvider onReady={handleSettingsReady}>
            <ReaderDisplayProvider>
            <QuranProvider>
              <AudioProvider>
                <AppShell ready={themeReady && settingsReady} />
              </AudioProvider>
            </QuranProvider>
            </ReaderDisplayProvider>
          </SettingsProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Root error boundary lives outside every provider so JavaScript render errors
 * anywhere in the tree show an on-screen fallback instead of a blank/crashed app.
 */
export default function App() {
  return (
    <AppErrorBoundary>
      <AppRoot />
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
