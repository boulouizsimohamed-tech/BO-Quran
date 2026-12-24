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
import { Platform, useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { Easing, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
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
  toggleTheme: () => void;
  setThemeMode: (mode: ThemeMode) => void;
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
  const [mode, setMode] = useState<ThemeMode | null>(null);
  const modeRef = useRef<ThemeMode | null>(null);
  const progress = useSharedValue(0);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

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
    (next: ThemeMode) => {
      if (modeRef.current === next) return;
      modeRef.current = next;
      setMode(next);
      progress.value = withTiming(next === 'dark' ? 1 : 0, THEME_TRANSITION);
      applySystemChrome(next);
      void setStoredTheme(next);
      triggerHaptic('selection');
    },
    [progress],
  );

  const toggleTheme = useCallback(() => {
    setThemeMode(modeRef.current === 'dark' ? 'light' : 'dark');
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

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside <ThemeProvider>.');
  }
  return context;
}
