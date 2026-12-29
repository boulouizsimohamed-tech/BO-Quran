import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, useColorScheme, useWindowDimensions } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { darkColors, lightColors, palettes } from './colors';
import type { Palette, ThemeMode, ThemePreference } from '../types';
import { getStoredTheme, setStoredTheme } from '../services/storageService';
import { triggerHaptic } from '../utils/haptics';

export interface ThemeContextValue {
  mode: ThemeMode;
  preference: ThemePreference;
  setThemePreference: (preference: ThemePreference, origin?: { x: number; y: number }) => void;
  isDark: boolean;
  /** Resolved palette for the current mode (for icons, spinners, SVG...). */
  colors: Palette;
  /** 0 = light, 1 = dark. Animates smoothly on toggle. */
  progress: SharedValue<number>;
  toggleTheme: (origin?: { x: number; y: number }) => void;
  setThemeMode: (mode: ThemeMode, origin?: { x: number; y: number }) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const THEME_TRANSITION = {
  duration: 520,
  easing: Easing.inOut(Easing.cubic),
};

function applySystemChrome(mode: ThemeMode): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  // Keeps the native root view in sync with our JS theme (avoid white flashes).
  return SystemUI.setBackgroundColorAsync(palettes[mode].background).catch(() => undefined);
}

interface ThemeProviderProps {
  /** Called once the persisted theme has been restored and the first paint is ready. */
  onReady?: () => void;
}

export function ThemeProvider({ children, onReady }: PropsWithChildren<ThemeProviderProps>) {
  const systemScheme = useColorScheme();
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useState<ThemeMode | null>(null);
  const [preference, setPreference] = useState<ThemePreference>('system');
  const preferenceRef = useRef<ThemePreference>('system');
  const [wave, setWave] = useState<{ fx: number; fy: number; color: string; edge: string } | null>(null);
  const waveScale = useSharedValue(0);
  const waveOpacity = useSharedValue(0);
  const waveStyle = useAnimatedStyle(() => ({
    opacity: waveOpacity.value,
    transform: [{ scale: waveScale.value }],
  }));
  const reduceMotionRef = useRef(false);
  const waveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waveStartRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modeRef = useRef<ThemeMode | null>(null);
  const storageWriteRef = useRef<Promise<unknown>>(Promise.resolve());
  const chromeWriteRef = useRef<Promise<void>>(Promise.resolve());
  const chromeRequestRef = useRef(0);
  const progress = useSharedValue(0);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      reduceMotionRef.current = enabled;
      if (enabled) {
        cancelAnimation(progress);
        progress.value = modeRef.current === 'dark' ? 1 : 0;
        if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
        if (waveStartRef.current) clearTimeout(waveStartRef.current);
        cancelAnimation(waveScale);
        cancelAnimation(waveOpacity);
        setWave(null);
      }
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reduceMotionRef.current = enabled;
      if (enabled) {
        cancelAnimation(progress);
        progress.value = modeRef.current === 'dark' ? 1 : 0;
        if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
        if (waveStartRef.current) clearTimeout(waveStartRef.current);
        cancelAnimation(waveScale);
        cancelAnimation(waveOpacity);
        setWave(null);
      }
    });
    return () => {
      subscription.remove();
      if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
      if (waveStartRef.current) clearTimeout(waveStartRef.current);
      cancelAnimation(waveScale);
      cancelAnimation(waveOpacity);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const saved = await getStoredTheme();
      if (cancelled) return;

      preferenceRef.current = saved ?? 'system';
      setPreference(preferenceRef.current);
      const initial: ThemeMode = saved && saved !== 'system' ? saved : (systemScheme === 'dark' ? 'dark' : 'light');
      modeRef.current = initial;
      progress.value = initial === 'dark' ? 1 : 0;
      chromeWriteRef.current = applySystemChrome(initial);
      setMode(initial);
      onReadyRef.current?.();
    })().catch(() => {
      // Storage is already guarded, but never leave the app stuck on the splash.
      if (cancelled) return;
      const initial: ThemeMode = systemScheme === 'dark' ? 'dark' : 'light';
      modeRef.current = initial;
      progress.value = initial === 'dark' ? 1 : 0;
      chromeWriteRef.current = applySystemChrome(initial);
      setMode(initial);
      onReadyRef.current?.();
    });

    return () => {
      cancelled = true;
    };
    // Only run once on mount; later system changes must not override the user's choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyMode = useCallback(
    (next: ThemeMode, origin?: { x: number; y: number }) => {
      if (modeRef.current === next) return;
      modeRef.current = next;
      setMode(next);
      progress.value = reduceMotionRef.current
        ? (next === 'dark' ? 1 : 0)
        : withTiming(next === 'dark' ? 1 : 0, THEME_TRANSITION);
      const chromeRequest = ++chromeRequestRef.current;
      chromeWriteRef.current = chromeWriteRef.current.then(() =>
        chromeRequest === chromeRequestRef.current ? applySystemChrome(next) : undefined,
      );
      triggerHaptic('selection');
      if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
      if (waveStartRef.current) clearTimeout(waveStartRef.current);
      cancelAnimation(waveScale);
      cancelAnimation(waveOpacity);
      if (reduceMotionRef.current) {
        setWave(null);
        return;
      }
      // A low-opacity accent ring travels over the live interface; no opaque
      // theme-coloured layer ever replaces the text or controls.
      setWave({
        fx: Math.max(0, Math.min(1, (origin?.x ?? width / 2) / Math.max(1, width))),
        fy: Math.max(0, Math.min(1, (origin?.y ?? height / 2) / Math.max(1, height))),
        color: palettes[next].accent,
        edge: palettes[next].gold,
      });
      waveScale.value = 0;
      waveOpacity.value = 0;
      waveStartRef.current = setTimeout(() => {
        waveStartRef.current = null;
        waveScale.value = withTiming(1, { duration: 540, easing: Easing.out(Easing.cubic) });
        waveOpacity.value = withSequence(
          withTiming(0.11, { duration: 100, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 440, easing: Easing.inOut(Easing.quad) }),
        );
      }, 16);
      waveTimerRef.current = setTimeout(() => {
        setWave(null);
        waveTimerRef.current = null;
      }, 580);
    },
    [height, progress, waveOpacity, waveScale, width],
  );

  const setThemePreference = useCallback((next: ThemePreference, origin?: { x: number; y: number }) => {
    preferenceRef.current = next;
    setPreference(next);
    storageWriteRef.current = storageWriteRef.current.then(() => setStoredTheme(next), () => setStoredTheme(next));
    applyMode(next === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : next, origin);
  }, [applyMode, systemScheme]);
  const setThemeMode = useCallback((next: ThemeMode, origin?: { x: number; y: number }) => {
    setThemePreference(next, origin);
  }, [setThemePreference]);
  useEffect(() => {
    if (modeRef.current && preferenceRef.current === 'system') applyMode(systemScheme === 'dark' ? 'dark' : 'light');
  }, [systemScheme, applyMode]);

  const toggleTheme = useCallback((origin?: { x: number; y: number }) => {
    setThemeMode(modeRef.current === 'dark' ? 'light' : 'dark', origin);
  }, [setThemeMode]);

  const value = useMemo<ThemeContextValue | null>(() => {
    if (mode === null) return null;
    return {
      mode, preference, setThemePreference,
      isDark: mode === 'dark',
      colors: mode === 'dark' ? darkColors : lightColors,
      progress,
      toggleTheme,
      setThemeMode,
    };
  }, [mode, preference, setThemePreference, progress, setThemeMode, toggleTheme]);

  if (!value) return null;

  const waveX = wave ? wave.fx * width : 0;
  const waveY = wave ? wave.fy * height : 0;
  const diameter = wave ? 2 * Math.max(
    Math.hypot(waveX, waveY),
    Math.hypot(width - waveX, waveY),
    Math.hypot(waveX, height - waveY),
    Math.hypot(width - waveX, height - waveY),
  ) + 8 : 0;

  return (
    <ThemeContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        {wave ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.wave,
              {
                left: waveX - diameter / 2,
                top: waveY - diameter / 2,
                width: diameter,
                height: diameter,
                borderRadius: diameter / 2,
                backgroundColor: wave.color,
                borderColor: wave.edge,
              },
              waveStyle,
            ]}
          />
        ) : null}
      </View>
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  wave: { position: 'absolute', zIndex: 1000, elevation: 1000, borderWidth: 2 },
});

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside <ThemeProvider>.');
  }
  return context;
}
