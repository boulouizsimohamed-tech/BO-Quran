import {
  MUSHAF_PAGE_COUNT,
  MUSHAF_PAGE_HIZB,
  MUSHAF_PAGE_JUZ,
  MUSHAF_PAGE_START_KEYS,
  MUSHAF_JUZ_START_KEYS,
  MUSHAF_HIZB_START_KEYS,
} from '../data/mushafMeta';
import { QURAN_LINE_HEIGHT_RATIO } from '../theme';
import type { MushafTextAlign, QuranData, Surah } from '../types';
import { clamp, formatNumber } from './format';
import type { NumeralStyle } from '../types';

export { MUSHAF_PAGE_COUNT };

/* -------------------------------------------------------------------------- */
/*  Page metadata & verse lookup                                              */
/* -------------------------------------------------------------------------- */

export interface MushafPageMeta {
  pageIndex: number;
  pageNumber: number;
  juz: number;
  hizb: number;
}

export interface MushafAyahSlice {
  ayahNumber: number;
  text: string;
  /** Dynamic pagination: true when this ayah began on the previous page. */
  continuedFromPrevious?: boolean;
  /** Dynamic pagination: true when the rest of this ayah continues on the next page. */
  continuesOnNext?: boolean;
  /** Dynamic pagination: full verse text (used for tafsir when an ayah is split). */
  fullText?: string;
}

export type MushafPaginationMode = 'mushaf' | 'dynamic';

export interface MushafSegment {
  surah: Surah;
  /** First ayah of this surah on the page (1 when the surah starts on the page). */
  startAyah: number;
  ayahs: MushafAyahSlice[];
  /** True when the surah header (name, order number, ayah count) is shown. */
  showsBanner: boolean;
  /** True when a separate basmala line belongs under the header. */
  showsBismillah: boolean;
}

export interface MushafPageContent extends MushafPageMeta {
  segments: MushafSegment[];
  /** First verse on the page (used to persist last-read position). */
  firstSurah: Surah;
  firstAyah: number;
  /** Unique surah names present on the page, in reading order. */
  surahNames: string[];
  /** Pagination that produced this page (standard 604-page Mushaf or dynamic reflow). */
  mode?: MushafPaginationMode;
  /** Dynamic pagination: tuned line height (px) that fills this page's frame. */
  lineHeight?: number;
  /** Dynamic page identity, including the first word offset of a split ayah. */
  dynamicStartKey?: string;
  /** Native-measurement correction to this page's estimated height budget. */
  heightAdjustment?: number;
  /** Short dynamic viewport: surah title and basmala share one compact row. */
  compactHeader?: boolean;
  /** Dynamic pagination: balanced extra inset (px) above the text block. */
  contentPadTop?: number;
  /** Dynamic pagination: balanced extra inset (px) below the text block. */
  contentPadBottom?: number;
  /** Standard 604-page Mushaf page (1..604) holding this page's first verse. */
  standardPageNumber?: number;
}

function encodeKey(surahNumber: number, ayahNumber: number): number {
  return surahNumber * 1000 + ayahNumber;
}

function decodeKey(key: number): { surahNumber: number; ayahNumber: number } {
  return { surahNumber: Math.floor(key / 1000), ayahNumber: key % 1000 };
}

/** Zero-based Mushaf page index (0..603) containing the given verse. */
export function getPageIndexForVerse(surahNumber: number, ayahNumber: number): number {
  const target = encodeKey(clamp(Math.round(surahNumber), 1, 114), Math.max(1, Math.round(ayahNumber)));
  let low = 0;
  let high = MUSHAF_PAGE_COUNT - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (MUSHAF_PAGE_START_KEYS[mid] <= target) low = mid;
    else high = mid - 1;
  }
  return clamp(low, 0, MUSHAF_PAGE_COUNT - 1);
}

export function getPageMeta(pageIndex: number): MushafPageMeta {
  const safeIndex = clamp(Math.round(pageIndex), 0, MUSHAF_PAGE_COUNT - 1);
  return {
    pageIndex: safeIndex,
    pageNumber: safeIndex + 1,
    juz: MUSHAF_PAGE_JUZ[safeIndex] ?? 1,
    hizb: MUSHAF_PAGE_HIZB[safeIndex] ?? 1,
  };
}

/** First verse (surah + ayah) printed at the top of a standard Mushaf page. */
export function getMushafPageStartVerse(pageIndex: number): {
  surahNumber: number;
  ayahNumber: number;
} {
  const safeIndex = clamp(Math.round(pageIndex), 0, MUSHAF_PAGE_COUNT - 1);
  return decodeKey(MUSHAF_PAGE_START_KEYS[safeIndex]);
}

/** Zero-based page index where a surah opens (page containing its first verse). */
export function getSurahStartPageIndex(surahNumber: number): number {
  return getPageIndexForVerse(clamp(Math.round(surahNumber), 1, 114), 1);
}

/** Zero-based page index where a juz (1..30) starts. */
export function getJuzStartPageIndex(juz: number): number {
  const target = clamp(Math.round(juz), 1, 30);
  const start = decodeKey(MUSHAF_JUZ_START_KEYS[target - 1]);
  return getPageIndexForVerse(start.surahNumber, start.ayahNumber);
}

/** Zero-based page index where a hizb (1..60) starts. */
export function getHizbStartPageIndex(hizb: number): number {
  const target = clamp(Math.round(hizb), 1, 60);
  const start = decodeKey(MUSHAF_HIZB_START_KEYS[target - 1]);
  return getPageIndexForVerse(start.surahNumber, start.ayahNumber);
}

/**
 * Resolves the Mushaf page to open for a route request. A saved page hint is
 * honored only when it still matches the verse, so older bookmarks saved with
 * the previous per-surah pagination gracefully open at the verse's page.
 */
export function resolveMushafPageIndex(
  surahNumber: number,
  startAyah: number,
  preferredPageIndex?: number,
): number {
  const derived = getPageIndexForVerse(surahNumber, startAyah);
  if (
    preferredPageIndex != null &&
    Number.isInteger(preferredPageIndex) &&
    preferredPageIndex >= 0 &&
    preferredPageIndex < MUSHAF_PAGE_COUNT &&
    preferredPageIndex === derived
  ) {
    return preferredPageIndex;
  }
  return derived;
}

/**
 * Builds the content of a standard 604-page Madani Mushaf page: one or more
 * surah segments, with an inline header + basmala whenever a surah starts on
 * the page. Purely derived from the offline `quran.json` text.
 */
export function buildMushafPage(data: QuranData, pageIndex: number): MushafPageContent | null {
  if (pageIndex < 0 || pageIndex >= MUSHAF_PAGE_COUNT) return null;
  const start = decodeKey(MUSHAF_PAGE_START_KEYS[pageIndex]);
  const nextKey =
    pageIndex + 1 < MUSHAF_PAGE_COUNT
      ? MUSHAF_PAGE_START_KEYS[pageIndex + 1]
      : encodeKey(115, 1);
  const end = decodeKey(nextKey);

  const lastSurahNumber = 114;
  let endSurahNumber: number;
  let endAyahNumber: number;
  if (end.surahNumber > lastSurahNumber) {
    endSurahNumber = lastSurahNumber;
    endAyahNumber = data.surahs[lastSurahNumber - 1]?.verseCount ?? 6;
  } else if (end.ayahNumber === 1) {
    endSurahNumber = end.surahNumber - 1;
    endAyahNumber =
      endSurahNumber >= 1 ? (data.surahs[endSurahNumber - 1]?.verseCount ?? 1) : 1;
  } else {
    endSurahNumber = end.surahNumber;
    endAyahNumber = end.ayahNumber - 1;
  }

  const segments: MushafSegment[] = [];
  const surahNames: string[] = [];

  for (
    let surahNumber = start.surahNumber;
    surahNumber <= endSurahNumber && surahNumber <= lastSurahNumber;
    surahNumber += 1
  ) {
    const surah = data.surahs[surahNumber - 1];
    if (!surah) continue;
    const fromAyah = surahNumber === start.surahNumber ? start.ayahNumber : 1;
    const toAyah = surahNumber === endSurahNumber ? endAyahNumber : surah.verseCount;
    if (fromAyah > toAyah) continue;
    const ayahs: MushafAyahSlice[] = [];
    for (let ayahNumber = fromAyah; ayahNumber <= toAyah; ayahNumber += 1) {
      const ayah = surah.ayahs[ayahNumber - 1];
      if (ayah) ayahs.push({ ayahNumber, text: normalizeAyahText(ayah.text) });
    }
    if (ayahs.length === 0) continue;
    const startsSurah = fromAyah === 1;
    segments.push({
      surah,
      startAyah: fromAyah,
      ayahs,
      showsBanner: startsSurah,
      // Al-Fatiha's first verse is itself the basmala; At-Tawbah has none.
      showsBismillah: startsSurah && surahNumber !== 1 && surahNumber !== 9,
    });
    if (!surahNames.includes(surah.name)) surahNames.push(surah.name);
  }

  if (segments.length === 0) return null;
  const meta = getPageMeta(pageIndex);
  return {
    ...meta,
    segments,
    firstSurah: segments[0].surah,
    firstAyah: segments[0].startAyah,
    surahNames,
    mode: 'mushaf',
    standardPageNumber: meta.pageNumber,
  };
}

/* -------------------------------------------------------------------------- */
/*  Word tokenization & font fitting                                          */
/* -------------------------------------------------------------------------- */

export interface MushafToken {
  text: string;
  kind: 'word' | 'marker';
  ayahNumber: number;
  /** Al-Fatiha's basmala verse is tinted gold. */
  ornate: boolean;
}

/** Minimal space between tokens, in em (measured from Amiri Quran's space glyph). */
export const SPACE_WIDTH_EM = 0.29;
/** Tiny width safety so calibrated shapes never overflow vertically. */
const WIDTH_SAFETY = 1;
/** Horizontal safety on the measured container width (after padding). */
export const CONTAINER_SAFETY = 0.96;
/** Extra edge clearance for the first and last lines' diacritics. */
export const TEXT_TOP_CLEARANCE_EM = 0.33;
export const TEXT_BOTTOM_CLEARANCE_EM = 0.42;

/** Usable line width in em after a small wrapping safety margin. */
export function getUsableWidthEm(width: number, fontSize: number): number {
  const safeFont = Math.max(1, fontSize);
  return Math.max(
    3,
    (Math.max(1, width) * CONTAINER_SAFETY) / safeFont,
  );
}

/** Zero-width combining tashkeel/Quranic marks and invisible controls. */
const DIACRITIC_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200B-\u200F\u202A-\u202E\uFEFF]/;

const NARROW_LETTERS = new Set([
  'ا', 'أ', 'إ', 'آ', 'ٱ', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ى', 'ء',
]);
const MEDIUM_LETTERS = new Set([
  'ب', 'ت', 'ث', 'ن', 'ي', 'ئ', 'ة', 'ج', 'ح', 'خ', 'ف', 'ق', 'ك', 'ل', 'م', 'ه',
]);
const WIDE_LETTERS = new Set(['س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ']);

/**
 * Collapses repeated whitespace (including NBSP), trims an ayah, and attaches
 * Quranic waqf/pause marks to the word they follow so Android never stretches
 * a space before them or leaves a mark orphaned at a line start.
 */
export function normalizeAyahText(text: string): string {
  return text
    .replace(/[\s\u00A0]+/g, ' ')
    .replace(/ +(?=[\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u08D3-\u08FF])/g, '')
    .trim();
}

/** Extra top/bottom padding (px) that keeps tashkeel clear of the frame. */
export function getTextClearance(fontSize: number): { top: number; bottom: number } {
  const safeFont = Math.max(1, fontSize);
  return {
    top: Math.max(1.5, safeFont * TEXT_TOP_CLEARANCE_EM),
    bottom: Math.max(1.5, safeFont * TEXT_BOTTOM_CLEARANCE_EM),
  };
}

function charWidthEm(char: string): number {
  // Rub-el-hizb, end-of-ayah and sajdah symbols occupy real glyph width even
  // though they live in the Quranic-marks Unicode block.
  if (char === '\u06DD' || char === '\u06DE' || char === '\u06E9') return 0.55;
  if (DIACRITIC_RE.test(char)) return 0;
  if (char === ' ' || char === '\u00A0') return SPACE_WIDTH_EM;
  if (char === '،' || char === '؛' || char === '؟' || char === '.' || char === ':' || char === '!') {
    return 0.24;
  }
  // Tatweel connects letters but adds only a small visual advance.
  if (char === 'ـ') return 0.18;
  if (NARROW_LETTERS.has(char)) return 0.29;
  if (MEDIUM_LETTERS.has(char)) return 0.38;
  if (WIDE_LETTERS.has(char)) return 0.47;
  return 0.4;
}

export function estimateWordWidthEm(word: string): number {
  let width = 0;
  let previousJoining = false;
  for (const char of word) {
    width += charWidthEm(char);
    if (DIACRITIC_RE.test(char)) continue;
    // Arabic joining shares horizontal advances; summing isolated letter
    // widths overestimates every connected word, especially at A-.
    if (previousJoining && !NARROW_LETTERS.has(char)) width -= 0.075;
    previousJoining = !NARROW_LETTERS.has(char);
  }
  return width * WIDTH_SAFETY;
}

export function estimateMarkerWidthEm(ayahNumber: number): number {
  const digits = String(Math.max(1, ayahNumber)).length;
  // Measured in Amiri Quran at the rendered 84% marker size: ornate brackets
  // plus Arabic-Indic/Western digits (each extra digit adds ~0.5em).
  return (1.73 + (digits - 1) * 0.5) * WIDTH_SAFETY;
}

function tokenWidthEm(token: MushafToken): number {
  return token.kind === 'marker'
    ? estimateMarkerWidthEm(token.ayahNumber)
    : estimateWordWidthEm(token.text);
}

export function buildSegmentTokens(segment: MushafSegment): MushafToken[] {
  const tokens: MushafToken[] = [];
  const surahNumber = segment.surah.number;
  for (const ayah of segment.ayahs) {
    const ornate = surahNumber === 1 && ayah.ayahNumber === 1;
    const words = normalizeAyahText(ayah.text).split(' ').filter(Boolean);
    for (const word of words) {
      tokens.push({ text: word, kind: 'word', ayahNumber: ayah.ayahNumber, ornate });
    }
    // A split ayah only shows its ornate marker on the page where it ends.
    if (!ayah.continuesOnNext) {
      tokens.push({
        text: '',
        kind: 'marker',
        ayahNumber: ayah.ayahNumber,
        ornate: false,
      });
    }
  }
  return tokens;
}

export function formatAyahMarker(ayahNumber: number, numeralStyle: NumeralStyle): string {
  return `﴿${formatNumber(ayahNumber, numeralStyle)}﴾`;
}

export function getTextMetrics(fontSize: number): { lineHeight: number } {
  return { lineHeight: fontSize * QURAN_LINE_HEIGHT_RATIO };
}

export interface BannerMetrics {
  titleSize: number;
  metaSize: number;
  titleLineHeight: number;
  metaLineHeight: number;
  padV: number;
  height: number;
  gap: number;
}

export function getBannerMetrics(fontSize: number, compact = false): BannerMetrics {
  if (compact) {
    const titleSize = clamp(Math.round(fontSize * 0.55), 13, 22);
    const metaSize = 10;
    const titleLineHeight = Math.round(titleSize * 1.4);
    const metaLineHeight = 15;
    const basmalaLineHeight = Math.round(clamp(Math.round(fontSize * 0.58), 16, 24) * 1.45);
    const padV = 3;
    return {
      titleSize,
      metaSize,
      titleLineHeight,
      metaLineHeight,
      padV,
      height: Math.max(titleLineHeight, basmalaLineHeight) + padV * 2 + 3,
      gap: 3,
    };
  }
  const titleSize = clamp(Math.round(fontSize * 0.72), 13, 26);
  const metaSize = clamp(Math.round(fontSize * 0.48), 10, 15);
  const titleLineHeight = Math.round(titleSize * 1.5);
  const metaLineHeight = Math.round(metaSize * 1.5);
  const padV = clamp(Math.round(fontSize * 0.22), 4, 8);
  const height = Math.max(titleLineHeight, metaLineHeight) + padV * 2;
  const gap = clamp(Math.round(fontSize * 0.22), 3, 8);
  return { titleSize, metaSize, titleLineHeight, metaLineHeight, padV, height, gap };
}

export interface BismillahMetrics {
  size: number;
  lineHeight: number;
  paddingVertical: number;
  height: number;
  gap: number;
}

export function getBismillahMetrics(fontSize: number, compact = false): BismillahMetrics {
  if (compact) {
    const size = clamp(Math.round(fontSize * 0.58), 16, 24);
    return { size, lineHeight: Math.round(size * 1.45), paddingVertical: 0, height: 0, gap: 0 };
  }
  const size = clamp(Math.round(fontSize * 0.9), 16, 34);
  // Generous line box + vertical padding + includeFontPadding on the Text
  // keep Amiri Quran's tall basmala marks (and Android font padding) fully
  // visible instead of clipping or fading at the row edge.
  const lineHeight = Math.round(size * 2.2);
  const paddingVertical = clamp(Math.round(size * 0.3), 6, 10);
  const gap = clamp(Math.round(fontSize * 0.16), 2, 6);
  return {
    size,
    lineHeight,
    paddingVertical,
    height: lineHeight + paddingVertical * 2,
    gap,
  };
}

export function getSegmentGap(fontSize: number): number {
  return clamp(Math.round(fontSize * 0.12), 2, 5);
}

function estimateLineCount(tokens: MushafToken[], fontSize: number, width: number): number {
  if (tokens.length === 0) return 0;
  const usableWidthEm = getUsableWidthEm(width, fontSize);

  // An ayah marker is glued to its preceding word with a non-breaking space,
  // so merge it into that word's chunk before measuring line breaks.
  const chunks: number[] = [];
  for (const token of tokens) {
    const tokenWidth = tokenWidthEm(token);
    if (token.kind === 'marker' && chunks.length > 0) {
      chunks[chunks.length - 1] += SPACE_WIDTH_EM + tokenWidth;
    } else {
      chunks.push(tokenWidth);
    }
  }

  let lines = 1;
  let lineWidth = 0;
  for (const chunkWidth of chunks) {
    if (lineWidth === 0) {
      lineWidth = chunkWidth;
      continue;
    }
    const candidate = lineWidth + SPACE_WIDTH_EM + chunkWidth;
    if (candidate <= usableWidthEm) {
      lineWidth = candidate;
    } else {
      lines += 1;
      lineWidth = chunkWidth;
    }
  }
  return lines;
}

/** Below this average, justification stretches sparse lines too much. */
export const JUSTIFY_MIN_AVERAGE_WORDS_PER_LINE = 8;
/** If the font is large relative to the line width, justify gaps become huge. */
export const JUSTIFY_MAX_FONT_TO_WIDTH_RATIO = 0.115;

/**
 * Resolves the user's alignment choice for one page. Justification is kept
 * for dense pages, and gracefully falls back to natural right alignment when
 * a page has sparse lines or the font is too large for the available width.
 */
export function resolveMushafTextAlign(
  page: MushafPageContent,
  requestedAlign: MushafTextAlign,
  fontSize: number,
  width: number,
): MushafTextAlign {
  if (requestedAlign !== 'justify') return requestedAlign;
  const safeWidth = Math.max(1, width);
  const safeFont = Math.max(1, fontSize);
  if (safeFont / safeWidth > JUSTIFY_MAX_FONT_TO_WIDTH_RATIO) return 'right';

  let words = 0;
  let lines = 0;
  for (const segment of page.segments) {
    const tokens = buildSegmentTokens(segment);
    if (tokens.length === 0) continue;
    for (const token of tokens) {
      if (token.kind === 'word') words += 1;
    }
    lines += estimateLineCount(tokens, safeFont, safeWidth);
  }
  if (lines === 0) return 'right';
  return words / lines >= JUSTIFY_MIN_AVERAGE_WORDS_PER_LINE ? 'justify' : 'right';
}

export interface MushafPageLayout {
  fontSize: number;
  lineHeight: number;
  estimatedHeight: number;
  lineCount: number;
}

interface PreparedSegment {
  segment: MushafSegment;
  tokens: MushafToken[];
}

function estimatePageHeight(
  prepared: PreparedSegment[],
  fontSize: number,
  width: number,
): { height: number; lines: number; textHeight: number } {
  const { lineHeight } = getTextMetrics(fontSize);
  const banner = getBannerMetrics(fontSize);
  const bismillah = getBismillahMetrics(fontSize);
  const segmentGap = getSegmentGap(fontSize);
  const clearance = getTextClearance(fontSize);
  let height = clearance.top + clearance.bottom;
  let lines = 0;
  prepared.forEach((item, index) => {
    if (item.segment.showsBanner) height += banner.height + banner.gap;
    if (item.segment.showsBismillah) height += bismillah.height + bismillah.gap;
    const segmentLines = estimateLineCount(item.tokens, fontSize, width);
    lines += segmentLines;
    height += segmentLines * lineHeight;
    if (index < prepared.length - 1) height += segmentGap;
  });
  return { height, lines, textHeight: height };
}

/**
 * Finds the largest font size at which the whole page fits the available
 * box, using conservative width estimates. This is what makes every page fill
 * the viewport without clipping, in portrait and landscape alike.
 */
export function fitMushafPage(
  page: MushafPageContent,
  width: number,
  height: number,
): MushafPageLayout {
  const prepared: PreparedSegment[] = page.segments.map((segment) => ({
    segment,
    tokens: buildSegmentTokens(segment),
  }));

  const safeWidth = Math.max(80, width);
  const safeHeight = Math.max(80, height);
  let low = 9;
  let high = 52;
  let bestFont = low;
  let best = estimatePageHeight(prepared, low, safeWidth);

  if (best.height <= safeHeight) {
    for (let i = 0; i < 26; i += 1) {
      const mid = (low + high) / 2;
      const measured = estimatePageHeight(prepared, mid, safeWidth);
      if (measured.height <= safeHeight) {
        bestFont = mid;
        best = measured;
        low = mid;
      } else {
        high = mid;
      }
    }
  }

  const fontSize = Math.max(9, Math.floor(bestFont * 2) / 2);
  const finalEstimate = estimatePageHeight(prepared, fontSize, safeWidth);
  const { lineHeight } = getTextMetrics(fontSize);
  return {
    fontSize,
    lineHeight,
    estimatedHeight: finalEstimate.height,
    lineCount: finalEstimate.lines,
  };
}
