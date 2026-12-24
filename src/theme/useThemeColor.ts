import { interpolateColor, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { darkColors, lightColors } from './colors';
import { useTheme } from './ThemeProvider';
import type { ColorKey } from '../types';

/**
 * Returns a shared colour value that smoothly interpolates between the light
 * and dark palettes. Use it inside `useAnimatedStyle` for theme transitions:
 *
 * ```ts
 * const background = useThemeColor('background');
 * const style = useAnimatedStyle(() => ({ backgroundColor: background.value }));
 * ```
 */
export function useThemeColor(key: ColorKey): SharedValue<string> {
  const { progress } = useTheme();
  return useDerivedValue(() =>
    interpolateColor(progress.value, [0, 1], [lightColors[key], darkColors[key]]),
  );
}
