export type ThemeMode = 'light' | 'dark';
export type ThemePreference = ThemeMode | 'system';

/** Semantic colour tokens shared by both themes. */
export interface Palette {
  background: string;
  backgroundElevated: string;
  surface: string;
  surfaceAlt: string;
  surfaceMuted: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentPressed: string;
  accentSoft: string;
  onAccent: string;
  gold: string;
  goldSoft: string;
  border: string;
  borderStrong: string;
  /** Translucent surface laid over a BlurView. */
  glass: string;
  /** Modal backdrop. */
  scrim: string;
  /** Soft highlight for a selected verse. */
  highlight: string;
  highlightStrong: string;
  error: string;
  errorSoft: string;
  shadow: string;
}

export type ColorKey = keyof Palette;
