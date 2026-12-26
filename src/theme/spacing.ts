import { Platform } from 'react-native';

/** 4-based spacing scale. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
} as const;

export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  '2xl': 30,
  '3xl': 36,
  pill: 999,
} as const;

export const layout = {
  screenPadding: 20,
  miniPlayerHeight: 104,
  miniPlayerCompactHeight: 58,
  miniPlayerOffset: 12,
  readingHeaderHeight: 58,
  sheetMaxWidth: 640,
} as const;

/** Cross-platform elevation helper. */
export function cardShadow(isDark: boolean): object {
  return Platform.select({
    ios: {
      shadowColor: isDark ? '#000000' : '#3B2F1E',
      shadowOpacity: isDark ? 0.35 : 0.08,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
    },
    android: {
      elevation: isDark ? 3 : 2,
      shadowColor: isDark ? '#000000' : '#3B2F1E',
    },
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.08,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
    },
  }) as object;
}
