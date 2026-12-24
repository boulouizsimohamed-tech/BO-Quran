import type { Palette } from '../types';

/**
 * Light theme — warm ivory "paper" to keep long reading sessions comfortable.
 */
export const lightColors: Palette = {
  background: '#FAF8F5',
  backgroundElevated: '#FFFEFC',
  surface: '#FFFFFF',
  surfaceAlt: '#F3EFE8',
  surfaceMuted: '#ECE6DC',
  text: '#1A1A1A',
  textSecondary: '#4B4640',
  textMuted: '#6F685E',
  accent: '#0F766E',
  accentPressed: '#0B5F59',
  accentSoft: '#E3F1EE',
  onAccent: '#FFFFFF',
  gold: '#9A742B',
  goldSoft: 'rgba(154, 116, 43, 0.12)',
  border: '#E5E0D8',
  borderStrong: '#D2CABE',
  glass: 'rgba(255, 255, 255, 0.80)',
  scrim: 'rgba(15, 23, 42, 0.45)',
  highlight: 'rgba(154, 116, 43, 0.13)',
  highlightStrong: 'rgba(154, 116, 43, 0.24)',
  error: '#B91C1C',
  errorSoft: 'rgba(185, 28, 28, 0.09)',
  shadow: '#1F1A12',
};

/**
 * Dark theme — deep OLED-friendly slate with a soft emerald accent and
 * muted gold ornaments.
 */
export const darkColors: Palette = {
  background: '#0F172A',
  backgroundElevated: '#111C33',
  surface: '#141F37',
  surfaceAlt: '#1B2942',
  surfaceMuted: '#22314E',
  text: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#96A5BA',
  accent: '#14B8A6',
  accentPressed: '#0D9488',
  accentSoft: 'rgba(20, 184, 166, 0.14)',
  onAccent: '#03201E',
  gold: '#D4AF37',
  goldSoft: 'rgba(212, 175, 55, 0.13)',
  border: '#22304C',
  borderStrong: '#314463',
  glass: 'rgba(17, 28, 51, 0.80)',
  scrim: 'rgba(2, 6, 23, 0.68)',
  highlight: 'rgba(212, 175, 55, 0.11)',
  highlightStrong: 'rgba(212, 175, 55, 0.21)',
  error: '#F87171',
  errorSoft: 'rgba(248, 113, 113, 0.12)',
  shadow: '#000000',
};

export const palettes = {
  light: lightColors,
  dark: darkColors,
} as const;
