import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  LastRead,
  MushafTextAlign,
  NumeralStyle,
  ReadingBookmark,
  Reciter,
  ReciterCache,
  ThemeMode,
  ThemePreference,
} from '../types';
import { QURAN_FONT_SIZE } from '../theme/typography';

const PREFIX = 'sakinah:v1:';

export const STORAGE_KEYS = {
  theme: `${PREFIX}theme`,
  fontSize: `${PREFIX}font-size`,
  numeralStyle: `${PREFIX}numeral-style`,
  mushafTextAlign: `${PREFIX}mushaf-text-align`,
  lastRead: `${PREFIX}last-read`,
  bookmark: `${PREFIX}bookmark`,
  readingBookmarks: 'sakinah:v2:reading-bookmarks',
  readerDisplay: 'sakinah:v1:reader-display',
  selectedReciter: `${PREFIX}selected-reciter`,
  recitersCache: `${PREFIX}reciters-cache`,
} as const;

/* -------------------------------------------------------------------------- */
/*  Validators                                                                */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function isNumeralStyle(value: unknown): value is NumeralStyle {
  return value === 'eastern' || value === 'western';
}

export function isMushafTextAlign(value: unknown): value is MushafTextAlign {
  return value === 'justify' || value === 'center' || value === 'right';
}

export function isValidFontSize(value: unknown): value is number {
  return (
    isFiniteNumber(value) &&
    value >= QURAN_FONT_SIZE.min &&
    value <= QURAN_FONT_SIZE.max
  );
}

export function isLastRead(value: unknown): value is LastRead {
  if (!isRecord(value)) return false;
  return (
    Number.isInteger(value.surahNumber) &&
    (value.surahNumber as number) >= 1 &&
    (value.surahNumber as number) <= 114 &&
    Number.isInteger(value.ayahNumber) &&
    (value.ayahNumber as number) >= 1 &&
    isFiniteNumber(value.updatedAt)
  );
}

export function isReadingBookmark(value: unknown): value is ReadingBookmark {
  if (!isRecord(value)) return false;
  return (
    Number.isInteger(value.surahNumber) &&
    (value.surahNumber as number) >= 1 &&
    (value.surahNumber as number) <= 114 &&
    Number.isInteger(value.ayahNumber) &&
    (value.ayahNumber as number) >= 1 &&
    Number.isInteger(value.pageIndex) &&
    (value.pageIndex as number) >= 0 &&
    Number.isInteger(value.pageNumber) &&
    (value.pageNumber as number) >= 1 &&
    isFiniteNumber(value.updatedAt)
  );
}

export function isReciter(value: unknown): value is Reciter {
  if (!isRecord(value)) return false;
  const { id, name, moshafId, moshafName, serverUrl, surahCount, surahIds } = value;
  return (
    Number.isInteger(id) &&
    typeof name === 'string' &&
    name.trim().length > 0 &&
    Number.isInteger(moshafId) &&
    typeof moshafName === 'string' &&
    typeof serverUrl === 'string' &&
    /^https?:\/\//.test(serverUrl) &&
    isFiniteNumber(surahCount) &&
    Array.isArray(surahIds) &&
    surahIds.length > 0 &&
    surahIds.every((item) => Number.isInteger(item) && item >= 1 && item <= 114)
  );
}

export function isReciterCache(value: unknown): value is ReciterCache {
  if (!isRecord(value)) return false;
  return (
    isFiniteNumber(value.savedAt) &&
    Array.isArray(value.reciters) &&
    value.reciters.length > 0 &&
    value.reciters.every(isReciter)
  );
}

/* -------------------------------------------------------------------------- */
/*  Low-level safe JSON storage                                               */
/* -------------------------------------------------------------------------- */

async function readJson<T>(key: string, validate: (value: unknown) => value is T): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw == null) return null;
    const parsed: unknown = JSON.parse(raw);
    return validate(parsed) ? parsed : null;
  } catch (error) {
    console.warn(`[storageService] Failed to read "${key}"`, error);
    return null;
  }
}

async function writeJson(key: string, value: unknown): Promise<boolean> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`[storageService] Failed to write "${key}"`, error);
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Public, strongly typed helpers                                            */
/* -------------------------------------------------------------------------- */

export function getStoredTheme(): Promise<ThemePreference | null> {
  return readJson(STORAGE_KEYS.theme, (value): value is ThemePreference => value === 'system' || isThemeMode(value));
}

export function setStoredTheme(mode: ThemePreference): Promise<boolean> {
  return writeJson(STORAGE_KEYS.theme, mode);
}

export function getStoredFontSize(): Promise<number | null> {
  return readJson(STORAGE_KEYS.fontSize, isValidFontSize);
}

export function setStoredFontSize(size: number): Promise<boolean> {
  return writeJson(STORAGE_KEYS.fontSize, size);
}

export function getStoredNumeralStyle(): Promise<NumeralStyle | null> {
  return readJson(STORAGE_KEYS.numeralStyle, isNumeralStyle);
}

export function setStoredNumeralStyle(style: NumeralStyle): Promise<boolean> {
  return writeJson(STORAGE_KEYS.numeralStyle, style);
}

export function getStoredMushafTextAlign(): Promise<MushafTextAlign | null> {
  return readJson(STORAGE_KEYS.mushafTextAlign, isMushafTextAlign);
}

export function setStoredMushafTextAlign(align: MushafTextAlign): Promise<boolean> {
  return writeJson(STORAGE_KEYS.mushafTextAlign, align);
}

export function getStoredLastRead(): Promise<LastRead | null> {
  return readJson(STORAGE_KEYS.lastRead, isLastRead);
}

export function setStoredLastRead(lastRead: LastRead): Promise<boolean> {
  return writeJson(STORAGE_KEYS.lastRead, lastRead);
}

export function getStoredBookmark(): Promise<ReadingBookmark | null> {
  return readJson(STORAGE_KEYS.bookmark, isReadingBookmark);
}

export function setStoredBookmark(bookmark: ReadingBookmark): Promise<boolean> {
  return writeJson(STORAGE_KEYS.bookmark, bookmark);
}

export async function removeStoredBookmark(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEYS.bookmark);
  } catch (error) {
    console.warn('[storageService] Failed to remove bookmark', error);
  }
}

export function getStoredSelectedReciter(): Promise<Reciter | null> {
  return readJson(STORAGE_KEYS.selectedReciter, isReciter);
}

export function setStoredSelectedReciter(reciter: Reciter): Promise<boolean> {
  return writeJson(STORAGE_KEYS.selectedReciter, reciter);
}

export function getStoredRecitersCache(): Promise<ReciterCache | null> {
  return readJson(STORAGE_KEYS.recitersCache, isReciterCache);
}

export function setStoredRecitersCache(cache: ReciterCache): Promise<boolean> {
  return writeJson(STORAGE_KEYS.recitersCache, cache);
}

/** Removes every value owned by the app (useful for debugging / reset flows). */
export async function clearStoredData(): Promise<void> {
  try {
    await AsyncStorage.multiRemove(Object.values(STORAGE_KEYS));
  } catch (error) {
    console.warn('[storageService] Failed to clear storage', error);
  }
}

/** Discard reader typography preferences that no longer apply to the automatically fitted reader. */
export async function removeLegacyReaderPreferences(): Promise<void> {
  await AsyncStorage.multiRemove([STORAGE_KEYS.fontSize, STORAGE_KEYS.mushafTextAlign]);
}
