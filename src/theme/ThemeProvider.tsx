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
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { darkColors, lightColors, palettes } from './colors';
import type { Palette, ThemeMode } from '../types';
import { getStoredTheme, setStoredTheme } from '../services/storageService';
import { triggerHaptic } from '../utils/haptics';

export interface ThemeContextValue {
  mode: ThemeMode;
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
  duration: 420,
  easing: Easing.inOut(Easing.cubic),
};

function applySystemChrome(mode: ThemeMode): void {
  if (Platform.OS === 'web') return;
  // Keeps the native root view in sync with our JS theme (avoid white flashes).
  void SystemUI.setBackgroundColorAsync(palettes[mode].background).catch(() => undefined);
}

interface ThemeProviderProps {
  /** Called once the persisted theme has been restored and the first paint is ready. */
  onReady?: () => void;
}

export function ThemeProvider({ children, onReady }: PropsWithChildren<ThemeProviderProps>) {
  const systemScheme = useColorScheme();
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useState<ThemeMode | null>(null);
  const [wave, setWave] = useState<{ x: number; y: number; color: string } | null>(null);
  const waveScale = useSharedValue(0);
  const waveStyle = useAnimatedStyle(() => ({ transform: [{ scale: waveScale.value }] }));
  const waveBusyRef = useRef(false);
  const reduceMotionRef = useRef(false);
  const waveTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const modeRef = useRef<ThemeMode | null>(null);
  const progress = useSharedValue(0);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { reduceMotionRef.current = enabled; });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reduceMotionRef.current = enabled;
    });
    return () => {
      subscription.remove();
      waveTimersRef.current.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const saved = await getStoredTheme();
      if (cancelled) return;

      const initial: ThemeMode = saved ?? (systemScheme === 'dark' ? 'dark' : 'light');
      modeRef.current = initial;
      progress.value = initial === 'dark' ? 1 : 0;
      applySystemChrome(initial);
      setMode(initial);
      onReadyRef.current?.();
    })().catch(() => {
      // Storage is already guarded, but never leave the app stuck on the splash.
      if (cancelled) return;
      const initial: ThemeMode = systemScheme === 'dark' ? 'dark' : 'light';
      modeRef.current = initial;
      progress.value = initial === 'dark' ? 1 : 0;
      setMode(initial);
      onReadyRef.current?.();
    });

    return () => {
      cancelled = true;
    };
    // Only run once on mount; later system changes must not override the user's choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setThemeMode = useCallback(
    (next: ThemeMode, origin?: { x: number; y: number }) => {
      if (modeRef.current === next || waveBusyRef.current) return;
      const commit = () => {
        modeRef.current = next;
        setMode(next);
        progress.value = reduceMotionRef.current
          ? (next === 'dark' ? 1 : 0)
          : withTiming(next === 'dark' ? 1 : 0, THEME_TRANSITION);
        applySystemChrome(next);
        void setStoredTheme(next);
      };
      triggerHaptic('selection');
      if (reduceMotionRef.current) {
        commit();
        return;
      }
      waveBusyRef.current = true;
      setWave({
        x: origin?.x ?? width / 2,
        y: origin?.y ?? height / 2,
        color: palettes[next].background,
      });
      waveScale.value = 0;
      waveTimersRef.current.push(setTimeout(() => {
        waveScale.value = withTiming(1, { duration: 310, easing: Easing.out(Easing.cubic) });
      }, 16));
      waveTimersRef.current.push(setTimeout(() => {
        commit();
        waveScale.value = withTiming(0, { duration: 240, easing: Easing.inOut(Easing.cubic) });
      }, 340));
      waveTimersRef.current.push(setTimeout(() => {
        setWave(null);
        waveBusyRef.current = false;
        waveTimersRef.current = [];
      }, 610));
    },
    [height, progress, waveScale, width],
  );

  const toggleTheme = useCallback((origin?: { x: number; y: number }) => {
    setThemeMode(modeRef.current === 'dark' ? 'light' : 'dark', origin);
  }, [setThemeMode]);

  const value = useMemo<ThemeContextValue | null>(() => {
    if (mode === null) return null;
    return {
      mode,
      isDark: mode === 'dark',
      colors: mode === 'dark' ? darkColors : lightColors,
      progress,
      toggleTheme,
      setThemeMode,
    };
  }, [mode, progress, setThemeMode, toggleTheme]);

  if (!value) return null;

  const diameter = wave ? 2 * Math.max(
    Math.hypot(wave.x, wave.y),
    Math.hypot(width - wave.x, wave.y),
    Math.hypot(wave.x, height - wave.y),
    Math.hypot(width - wave.x, height - wave.y),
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
                left: wave.x - diameter / 2,
                top: wave.y - diameter / 2,
                width: diameter,
                height: diameter,
                borderRadius: diameter / 2,
                backgroundColor: wave.color,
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
  wave: { position: 'absolute', zIndex: 1000, elevation: 1000 },
});

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside <ThemeProvider>.');
  }
  return context;
}
