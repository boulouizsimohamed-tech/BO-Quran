import type { NumeralStyle } from '../types';

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

const ARABIC_DIACRITICS =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\uFEFF]/g;

/** Converts every Western digit in the input to an Arabic-Indic digit. */
export function toArabicDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_INDIC_DIGITS[Number(digit)] ?? digit);
}

/** Converts Arabic-Indic (and extended) digits to Western digits. */
export function toWesternDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/**
 * Central number formatter. Every user-facing number in the app goes through
 * this helper so the "شكل الأرقام" setting (Arabic-Indic vs Western digits)
 * applies consistently everywhere.
 */
export function formatNumber(value: string | number, style: NumeralStyle = 'eastern'): string {
  const text = String(value);
  return style === 'western' ? toWesternDigits(text) : toArabicDigits(text);
}

/**
 * Normalises Arabic text for forgiving search:
 * removes tashkeel/tatweel, unifies alef/ya/ta-marbuta/hamza forms.
 */
export function normalizeArabic(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(ARABIC_DIACRITICS, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627') // أ إ آ ٱ -> ا
    .replace(/\u0649/g, '\u064A') // ى -> ي
    .replace(/\u0626/g, '\u064A') // ئ -> ي
    .replace(/\u0624/g, '\u0648') // ؤ -> و
    .replace(/\u0629/g, '\u0647') // ة -> ه
    .replace(/\s+/g, ' ');
}

/** "٧ آيات" / "٢٨٦ آية" / "آية واحدة" / "آيتان" */
export function formatVerseCount(count: number, style: NumeralStyle = 'eastern'): string {
  if (count === 1) return 'آية واحدة';
  if (count === 2) return 'آيتان';
  if (count >= 3 && count <= 10) return `${formatNumber(count, style)} آيات`;
  return `${formatNumber(count, style)} آية`;
}

/** Formats milliseconds as mm:ss (or h:mm:ss for long surahs). */
export function formatTime(millis: number, style: NumeralStyle = 'eastern'): string {
  const safe = Number.isFinite(millis) && millis > 0 ? millis : 0;
  const totalSeconds = Math.floor(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  const formatted =
    hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
  return formatNumber(formatted, style);
}

export function padSurahNumber(surahNumber: number): string {
  return String(surahNumber).padStart(3, '0');
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
