import { QURAN_LINE_HEIGHT_RATIO } from '../theme';
import type { Ayah } from '../types';
import { toArabicDigits } from './format';

/* -------------------------------------------------------------------------- */
/*  Mushaf pagination                                                         */
/* -------------------------------------------------------------------------- */

export type MushafTokenKind = 'word' | 'marker';

export interface MushafToken {
  text: string;
  kind: MushafTokenKind;
  /** Verse this token belongs to (pieces of a split verse keep the same number). */
  ayahNumber: number;
  /** Al-Fatiha's first verse is the basmala; render it in gold like the old row. */
  ornate: boolean;
}

export interface MushafPage {
  /** Zero-based page index. */
  index: number;
  /** One-based human page number within the surah. */
  number: number;
  /** Anchor verse: first verse appearing on the page. */
  firstAyah: number;
  /** Last verse appearing on the page (inclusive). */
  lastAyah: number;
  /** Inline tokens in reading order (RTL). */
  tokens: MushafToken[];
  /** Number of wrapped lines used by the page. */
  lineCount: number;
}

export interface PaginateMushafOptions {
  surahNumber: number;
  ayahs: Ayah[];
  /** Current reader font size in px. */
  fontSize: number;
  /** Available text width in px. */
  width: number;
  /** Available text height in px for regular pages. */
  height: number;
  /** Vertical space consumed by the surah opener/bismillah on page one. */
  firstPageInsetHeight: number;
}

/** Minimal space between tokens, in em (already includes safety margin). */
const SPACE_WIDTH_EM = 0.28;
/** Extra width safety so conservative estimates never overflow vertically. */
const WIDTH_SAFETY = 1.08;
/** Horizontal safety on the measured container width. */
const CONTAINER_SAFETY = 0.965;

const DIACRITIC_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\uFEFF]/;

const NARROW_LETTERS = new Set([
  'ا',
  'أ',
  'إ',
  'آ',
  'ٱ',
  'د',
  'ذ',
  'ر',
  'ز',
  'و',
  'ؤ',
  'ى',
  'ء',
]);

const MEDIUM_LETTERS = new Set([
  'ب',
  'ت',
  'ث',
  'ن',
  'ي',
  'ئ',
  'ة',
  'ج',
  'ح',
  'خ',
  'ف',
  'ق',
  'ك',
  'ل',
  'م',
  'ه',
]);

const WIDE_LETTERS = new Set(['س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ']);

function charWidthEm(char: string): number {
  if (DIACRITIC_RE.test(char)) return 0;
  if (char === ' ') return SPACE_WIDTH_EM;
  if (char === '،' || char === '؛' || char === '؟' || char === '.' || char === ':' || char === '!') {
    return 0.26;
  }
  if (char === 'ـ' || char === '') return 0.2;
  if (NARROW_LETTERS.has(char)) return 0.32;
  if (MEDIUM_LETTERS.has(char)) return 0.42;
  if (WIDE_LETTERS.has(char)) return 0.52;
  return 0.44;
}

function estimateTextWidthEm(text: string): number {
  let width = 0;
  for (const char of text) {
    width += charWidthEm(char);
  }
  return width * WIDTH_SAFETY;
}

function buildMarkerText(ayahNumber: number): string {
  return `﴿${toArabicDigits(ayahNumber)}﴾`;
}

function estimateMarkerWidthEm(ayahNumber: number): number {
  const digits = String(ayahNumber).length;
  // Ornate brackets plus digits in the Amiri Quran face, deliberately generous.
  return (1.25 + digits * 0.45) * WIDTH_SAFETY;
}

function buildTokens(surahNumber: number, ayahs: Ayah[]): MushafToken[] {
  const tokens: MushafToken[] = [];
  for (const ayah of ayahs) {
    const ornate = surahNumber === 1 && ayah.numberInSurah === 1;
    const words = ayah.text.trim().split(/\s+/).filter(Boolean);
    for (const word of words) {
      tokens.push({
        text: word,
        kind: 'word',
        ayahNumber: ayah.numberInSurah,
        ornate,
      });
    }
    tokens.push({
      text: buildMarkerText(ayah.numberInSurah),
      kind: 'marker',
      ayahNumber: ayah.numberInSurah,
      ornate: false,
    });
  }
  return tokens;
}

function tokenWidthEm(token: MushafToken): number {
  return token.kind === 'marker'
    ? estimateMarkerWidthEm(token.ayahNumber)
    : estimateTextWidthEm(token.text);
}

/**
 * Greedy word-by-word mushaf pagination.
 *
 * A verse may continue on the next page at a word boundary; its ornate marker
 * only appears once, on the page where the verse ends. Every page is written so
 * that its conservative line count is at most the lines that fit in its height.
 */
export function paginateMushaf({
  surahNumber,
  ayahs,
  fontSize,
  width,
  height,
  firstPageInsetHeight,
}: PaginateMushafOptions): MushafPage[] {
  const safeFontSize = Math.max(10, fontSize);
  const lineHeight = safeFontSize * QURAN_LINE_HEIGHT_RATIO;
  const usableWidthEm = Math.max(
    3,
    (Math.max(1, width) * CONTAINER_SAFETY) / safeFontSize,
  );
  const regularHeight = Math.max(1, height);
  const firstHeight = Math.max(1, height - Math.max(0, firstPageInsetHeight));

  const regularLines = Math.max(1, Math.floor(regularHeight / lineHeight));
  const firstLines = Math.max(1, Math.floor(firstHeight / lineHeight));

  const tokens = buildTokens(surahNumber, ayahs);
  if (tokens.length === 0) {
    return [
      {
        index: 0,
        number: 1,
        firstAyah: 1,
        lastAyah: 1,
        tokens: [],
        lineCount: 0,
      },
    ];
  }

  const pages: MushafPage[] = [];
  let pageTokens: MushafToken[] = [];
  let pageLinesUsed = 1;
  let pageLineWidth = 0;
  let pageCapacity = firstLines;

  const finalizePage = () => {
    if (pageTokens.length === 0) return;
    const firstAyah = pageTokens[0].ayahNumber;
    const lastAyah = pageTokens[pageTokens.length - 1].ayahNumber;
    const index = pages.length;
    pages.push({
      index,
      number: index + 1,
      firstAyah,
      lastAyah,
      tokens: pageTokens,
      lineCount: pageLinesUsed,
    });
    pageTokens = [];
    pageLinesUsed = 1;
    pageLineWidth = 0;
    pageCapacity = regularLines;
  };

  for (const token of tokens) {
    const tokenWidth = tokenWidthEm(token);
    if (pageTokens.length === 0) {
      pageTokens.push(token);
      pageLineWidth = tokenWidth;
      pageLinesUsed = 1;
      continue;
    }

    const candidateWidth = pageLineWidth + SPACE_WIDTH_EM + tokenWidth;
    if (candidateWidth <= usableWidthEm) {
      pageTokens.push(token);
      pageLineWidth = candidateWidth;
      continue;
    }

    if (pageLinesUsed < pageCapacity) {
      pageLinesUsed += 1;
      pageLineWidth = tokenWidth;
      pageTokens.push(token);
      continue;
    }

    finalizePage();
    pageTokens.push(token);
    pageLineWidth = tokenWidth;
    pageLinesUsed = 1;
  }

  finalizePage();
  return pages;
}

/** True when the verse appears on the page (including a split continuation). */
export function isAyahOnPage(page: MushafPage, ayahNumber: number): boolean {
  return ayahNumber >= page.firstAyah && ayahNumber <= page.lastAyah;
}

/**
 * Finds the page containing the verse. When a long verse is split across
 * pages, the earlier page (where the verse starts) wins.
 */
export function findPageIndexForAyah(pages: MushafPage[], ayahNumber: number): number {
  if (pages.length === 0) return 0;
  const firstMatch = pages.findIndex((page) => isAyahOnPage(page, ayahNumber));
  if (firstMatch >= 0) return firstMatch;
  const nextPage = pages.findIndex((page) => page.firstAyah > ayahNumber);
  if (nextPage >= 0) return nextPage;
  return pages.length - 1;
}

/** Resolves the page for an anchor verse, preferring a saved page when valid. */
export function resolvePageIndex(
  pages: MushafPage[],
  anchorAyah: number,
  preferredPageIndex?: number,
): number {
  if (
    preferredPageIndex != null &&
    Number.isInteger(preferredPageIndex) &&
    preferredPageIndex >= 0 &&
    preferredPageIndex < pages.length &&
    isAyahOnPage(pages[preferredPageIndex], anchorAyah)
  ) {
    return preferredPageIndex;
  }
  return findPageIndexForAyah(pages, anchorAyah);
}
