import type { TextStyle } from 'react-native';

/** Font families registered in App.tsx through expo-font. */
export const fontFamily = {
  quran: 'AmiriQuran_400Regular',
  regular: 'Cairo_400Regular',
  medium: 'Cairo_500Medium',
  semibold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
  extrabold: 'Cairo_800ExtraBold',
} as const;

export type FontFamilyKey = keyof typeof fontFamily;

/**
 * Named text presets. Colours are applied by the themed text component so
 * these only describe shape and weight.
 */
export const textPresets = {
  /** Large page heading. */
  display: {
    fontFamily: fontFamily.extrabold,
    fontSize: 30,
    lineHeight: 44,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  /** Section / screen heading. */
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    lineHeight: 32,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  /** Card headings, surah names. */
  subtitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 17,
    lineHeight: 28,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  /** Standard UI copy. */
  body: {
    fontFamily: fontFamily.medium,
    fontSize: 15,
    lineHeight: 24,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  /** Secondary copy, metadata. */
  caption: {
    fontFamily: fontFamily.medium,
    fontSize: 12.5,
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  /** Small uppercase-ish labels. */
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
    letterSpacing: 0.2,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  /** Button captions. */
  button: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
} satisfies Record<string, TextStyle>;

export type TextPreset = keyof typeof textPresets;

/** Minimum / maximum Quran font sizes offered in the reader. */
export const QURAN_FONT_SIZE = {
  min: 22,
  max: 40,
  step: 2,
  default: 28,
} as const;

/**
 * Base line-height ratio for Amiri Quran. Android's included font padding and
 * the final glyph descent are checked against native layout in MushafPage;
 * top/bottom clearance protects the first/last line's tashkeel.
 */
export const QURAN_LINE_HEIGHT_RATIO = 1.8;
