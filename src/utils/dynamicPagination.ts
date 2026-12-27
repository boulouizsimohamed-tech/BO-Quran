import { QURAN_LINE_HEIGHT_RATIO } from '../theme';
import type { QuranData, Surah } from '../types';
import { clamp } from './format';
import {
  SPACE_WIDTH_EM,
  estimateMarkerWidthEm,
  estimateWordWidthEm,
  getBannerMetrics,
  getBismillahMetrics,
  getPageIndexForVerse,
  getPageMeta,
  getSegmentGap,
  getTextClearance,
  getUsableWidthEm,
  normalizeAyahText,
  type MushafAyahSlice,
  type MushafPageContent,
  type MushafSegment,
} from './mushaf';

/* -------------------------------------------------------------------------- */
/*  Types & caches                                                            */
/* -------------------------------------------------------------------------- */

export interface DynamicPaginationOptions {
  /** Reader font size (px) at which the text is laid out. */
  fontSize: number;
  /** Inner text width available inside the page frame (px). */
  width: number;
  /** Inner text height available inside the page frame (px). */
  height: number;
  /** Native layout overflow corrections, keyed by the first word on a page. */
  heightAdjustments?: Readonly<Record<string, number>>;
}

export function dynamicPageStartKey(surahNumber: number, ayahNumber: number, wordOffset: number): string {
  return `${surahNumber}:${ayahNumber}:${wordOffset}`;
}

interface FlatAyah {
  surah: Surah;
  ayahNumber: number;
  text: string;
  words: string[];
  /** Width (em) of every word as an independent line-breakable chunk. */
  wordWidthsEm: number[];
  /** Width (em) of the last word glued to its ornate ayah marker. */
  lastChunkWidthEm: number;
}

interface MutableSegment {
  surah: Surah;
  startAyah: number;
  ayahs: MushafAyahSlice[];
  showsBanner: boolean;
  showsBismillah: boolean;
}

const flatCache = new WeakMap<QuranData, FlatAyah[]>();
const pageCache = new WeakMap<QuranData, Map<string, MushafPageContent[]>>();

/** Soft target: dynamic pages fill ~99% of the frame after vertical clearance. */
const TARGET_FILL_RATIO = 0.992;
/** Residual line-height tuning so pages close remaining slivers without airy spacing. */
const MAX_LINE_HEIGHT_GROWTH = 0.025;
const MAX_CACHED_PAGINATIONS = 24;

/* -------------------------------------------------------------------------- */
/*  Flat, pre-measured Quran text                                             */
/* -------------------------------------------------------------------------- */

function flattenQuran(data: QuranData): FlatAyah[] {
  const cached = flatCache.get(data);
  if (cached) return cached;

  const flat: FlatAyah[] = [];
  for (const surah of data.surahs) {
    for (let index = 0; index < surah.ayahs.length; index += 1) {
      const ayah = surah.ayahs[index];
      const text = normalizeAyahText(ayah.text);
      const words = text.split(' ').filter(Boolean);
      if (words.length === 0) continue;
      const ayahNumber = ayah.numberInSurah > 0 ? ayah.numberInSurah : index + 1;
      const wordWidthsEm = words.map((word) => estimateWordWidthEm(word));
      const markerWidthEm = estimateMarkerWidthEm(ayahNumber);
      const lastChunkWidthEm =
        wordWidthsEm[wordWidthsEm.length - 1] + SPACE_WIDTH_EM + markerWidthEm;
      flat.push({
        surah,
        ayahNumber,
        text,
        words,
        wordWidthsEm,
        lastChunkWidthEm,
      });
    }
  }
  flatCache.set(data, flat);
  return flat;
}

/* -------------------------------------------------------------------------- */
/*  Dynamic reflow pagination                                                 */
/* -------------------------------------------------------------------------- */

function computeDynamicPages(
  data: QuranData,
  fontSize: number,
  width: number,
  height: number,
  heightAdjustments: Readonly<Record<string, number>>,
): MushafPageContent[] {
  const flat = flattenQuran(data);
  if (flat.length === 0) return [];

  const baseLineHeight = fontSize * QURAN_LINE_HEIGHT_RATIO;
  const fullBanner = getBannerMetrics(fontSize);
  const fullBismillah = getBismillahMetrics(fontSize);
  const segmentGap = getSegmentGap(fontSize);
  const usableWidthEm = getUsableWidthEm(width, fontSize);
  // Reserve asymmetric top/bottom clearance for tashkeel on the first/last line.
  const clearance = getTextClearance(fontSize);
  const baseHeightBudget = Math.max(
    baseLineHeight,
    height - clearance.top - clearance.bottom,
  );
  const compactHeader = baseHeightBudget <
    fullBanner.height + fullBanner.gap + fullBismillah.height + fullBismillah.gap + baseLineHeight + 4;
  const bannerMetrics = getBannerMetrics(fontSize, compactHeader);
  const bismillahMetrics = getBismillahMetrics(fontSize, compactHeader);

  const pages: MushafPageContent[] = [];
  let flatIndex = 0;
  let wordOffset = 0;
  let continued = false;
  let guard = 0;

  while (flatIndex < flat.length && guard < 100_000) {
    guard += 1;
    const start = flat[flatIndex];
    const startKey = dynamicPageStartKey(start.surah.number, start.ayahNumber, wordOffset);
    const heightAdjustment = Math.max(0, heightAdjustments[startKey] ?? 0);
    const heightBudget = Math.max(baseLineHeight, baseHeightBudget - heightAdjustment);

    let builtPage: MushafPageContent | null = null;

    {
      const segments: MutableSegment[] = [];
      let usedHeight = 0;
      let lineCount = 0;
      let lineWidthEm = 0;
      let hasOpenLine = false;
      let placedAnyWord = false;

      const placeChunk = (chunkWidthEm: number): boolean => {
        if (chunkWidthEm > usableWidthEm) {
          // A single word wider than the line (only at extreme sizes): count the
          // extra wrapped lines it would occupy.
          const extraLines = Math.ceil(chunkWidthEm / usableWidthEm);
          if (usedHeight + extraLines * baseLineHeight > heightBudget + 0.01) return false;
          usedHeight += extraLines * baseLineHeight;
          lineCount += extraLines;
          hasOpenLine = true;
          lineWidthEm = chunkWidthEm % usableWidthEm || usableWidthEm;
          return true;
        }
        if (hasOpenLine && lineWidthEm + SPACE_WIDTH_EM + chunkWidthEm <= usableWidthEm) {
          lineWidthEm += SPACE_WIDTH_EM + chunkWidthEm;
          return true;
        }
        if (usedHeight + baseLineHeight > heightBudget + 0.01) return false;
        usedHeight += baseLineHeight;
        lineCount += 1;
        hasOpenLine = true;
        lineWidthEm = chunkWidthEm;
        return true;
      };

      while (flatIndex < flat.length) {
        const ayah = flat[flatIndex];
        const totalWords = ayah.words.length;
        const isSurahStart = ayah.ayahNumber === 1 && wordOffset === 0 && !continued;
        const lastSegment = segments.length > 0 ? segments[segments.length - 1] : null;
        let segment: MutableSegment;
        let startsNewSegment = false;
        const heightBeforeSegment = usedHeight;

        if (lastSegment && lastSegment.surah.number === ayah.surah.number) {
          segment = lastSegment;
        } else if (isSurahStart) {
          // Inline Surah banner + basmala (except Al-Fatiha and At-Tawbah).
          const showBismillah = ayah.surah.number !== 1 && ayah.surah.number !== 9;
          const gap = segments.length > 0 ? segmentGap : 0;
          const headerHeight =
            gap +
            bannerMetrics.height +
            bannerMetrics.gap +
            (showBismillah ? bismillahMetrics.height + bismillahMetrics.gap : 0);
          const firstChunkWidth = ayah.wordWidthsEm[0];
          const firstChunkLines = Math.max(1, Math.ceil(firstChunkWidth / usableWidthEm));
          if (
            segments.length > 0 &&
            usedHeight + headerHeight + firstChunkLines * baseLineHeight >
              heightBudget + 0.01
          ) {
            // Not enough room for the header plus a line of text: move the whole
            // surah opening to the next page (never leave a dangling banner).
            break;
          }
          usedHeight += gap + bannerMetrics.height + bannerMetrics.gap;
          if (showBismillah) usedHeight += bismillahMetrics.height + bismillahMetrics.gap;
          segment = {
            surah: ayah.surah,
            startAyah: ayah.ayahNumber,
            ayahs: [],
            showsBanner: true,
            showsBismillah: showBismillah,
          };
          segments.push(segment);
          startsNewSegment = true;
        } else {
          segment = {
            surah: ayah.surah,
            startAyah: ayah.ayahNumber,
            ayahs: [],
            showsBanner: false,
            showsBismillah: false,
          };
          segments.push(segment);
          startsNewSegment = true;
        }

        if (startsNewSegment) {
          // Every segment renders as its own block, so its first word always
          // starts a fresh line.
          hasOpenLine = false;
          lineWidthEm = 0;
        }

        const startWord = wordOffset;
        let endWord = startWord;
        let hitPageEnd = false;
        for (let w = startWord; w < totalWords; w += 1) {
          const chunkWidth =
            w === totalWords - 1 ? ayah.lastChunkWidthEm : ayah.wordWidthsEm[w];
          if (!placeChunk(chunkWidth)) {
            hitPageEnd = true;
            break;
          }
          endWord = w + 1;
        }

        if (endWord > startWord) {
          const isComplete = endWord >= totalWords;
          const slice: MushafAyahSlice = {
            ayahNumber: ayah.ayahNumber,
            text: ayah.words.slice(startWord, endWord).join(' '),
          };
          if (startWord > 0) slice.continuedFromPrevious = true;
          if (!isComplete) slice.continuesOnNext = true;
          if (startWord > 0 || !isComplete) slice.fullText = ayah.text;
          segment.ayahs.push(slice);
          placedAnyWord = true;

          if (isComplete) {
            flatIndex += 1;
            wordOffset = 0;
            continued = false;
            if (hitPageEnd) break;
          } else {
            wordOffset = endWord;
            continued = true;
            break;
          }
        } else {
          // Do not leave a duplicate, empty surah banner at the bottom when
          // its first word must move to the next page.
          if (segment.ayahs.length === 0 && placedAnyWord && startsNewSegment) {
            segments.pop();
            usedHeight = heightBeforeSegment;
          }
          // The ayah placed no words at all: the page is full. Defensive fallback
          // for extremely tiny frames: force one word so pagination advances.
          if (!placedAnyWord && segment.ayahs.length === 0) {
            usedHeight += baseLineHeight;
            lineCount += 1;
            hasOpenLine = true;
            lineWidthEm = ayah.wordWidthsEm[startWord];
            endWord = startWord + 1;
            const isComplete = endWord >= totalWords;
            const slice: MushafAyahSlice = {
              ayahNumber: ayah.ayahNumber,
              text: ayah.words[startWord],
            };
            if (startWord > 0) slice.continuedFromPrevious = true;
            if (!isComplete) slice.continuesOnNext = true;
            if (startWord > 0 || !isComplete) slice.fullText = ayah.text;
            segment.ayahs.push(slice);
            placedAnyWord = true;
            if (isComplete) {
              flatIndex += 1;
              wordOffset = 0;
              continued = false;
            } else {
              wordOffset = endWord;
              continued = true;
            }
          }
          break;
        }
      }

      const firstSegment = segments[0];
      const firstSlice = firstSegment?.ayahs[0];
      if (!firstSegment || !firstSlice) {
        break;
      }

      const firstSurah = firstSegment.surah;
      const firstAyah = firstSlice.ayahNumber;
      // Juz / Hizb are derived from the first ayah on this dynamic page.
      const mushafIndex = getPageIndexForVerse(firstSurah.number, firstAyah);
      const meta = getPageMeta(mushafIndex);

      // Distribute only a small part of residual slack across text lines.
      const targetHeight = heightBudget * TARGET_FILL_RATIO;
      const desiredExtra = Math.max(0, targetHeight - usedHeight);
      const maxLineGrowth = baseLineHeight * MAX_LINE_HEIGHT_GROWTH;
      const lineDelta =
        lineCount > 0 ? Math.min(desiredExtra / lineCount, maxLineGrowth) : 0;

      const surahNames: string[] = [];
      const finalSegments: MushafSegment[] = segments.map((item) => {
        if (!surahNames.includes(item.surah.name)) surahNames.push(item.surah.name);
        return {
          surah: item.surah,
          startAyah: item.startAyah,
          ayahs: item.ayahs,
          showsBanner: item.showsBanner,
          showsBismillah: item.showsBismillah,
        };
      });

      builtPage = {
        pageIndex: pages.length,
        pageNumber: pages.length + 1,
        juz: meta.juz,
        hizb: meta.hizb,
        segments: finalSegments,
        firstSurah,
        firstAyah,
        surahNames,
        mode: 'dynamic',
        lineHeight: baseLineHeight + lineDelta,
        dynamicStartKey: startKey,
        heightAdjustment,
        compactHeader,
        standardPageNumber: mushafIndex + 1,
      };
    }

    if (!builtPage) break;
    pages.push(builtPage);
  }

  return pages;
}

/**
 * Deterministically paginates the whole Quran at the requested font size and
 * inner frame dimensions, filling every page from top to bottom.
 *
 * Smaller fonts pull following ayahs (even across surahs) onto each page so
 * the total is fewer than 604 pages; larger fonts split overflowing ayahs
 * onto following pages so the total is greater than 604. Results are cached
 * by `(fontSize, rounded width, rounded height)`.
 */
export function buildDynamicMushafPages(
  data: QuranData,
  options: DynamicPaginationOptions,
): MushafPageContent[] {
  const fontSize = clamp(Math.round(options.fontSize * 2) / 2, 9, 60);
  const width = Math.max(80, Math.round(options.width));
  const height = Math.max(60, Math.round(options.height));
  const heightAdjustments = options.heightAdjustments ?? {};
  const hasCorrections = Object.keys(heightAdjustments).length > 0;

  let cacheForData = pageCache.get(data);
  if (!cacheForData) {
    cacheForData = new Map<string, MushafPageContent[]>();
    pageCache.set(data, cacheForData);
  }
  const cacheKey = `${fontSize}|${width}|${height}`;
  const cached = hasCorrections ? undefined : cacheForData.get(cacheKey);
  if (cached) return cached;

  const pages = computeDynamicPages(data, fontSize, width, height, heightAdjustments);
  if (hasCorrections) return pages;
  if (cacheForData.size >= MAX_CACHED_PAGINATIONS) {
    const oldestKey = cacheForData.keys().next().value;
    if (oldestKey !== undefined) cacheForData.delete(oldestKey);
  }
  cacheForData.set(cacheKey, pages);
  return pages;
}

/* -------------------------------------------------------------------------- */
/*  Verse -> dynamic page lookup (binary search, pages are in reading order)   */
/* -------------------------------------------------------------------------- */

function getPageVerseRange(page: MushafPageContent): { firstKey: number; lastKey: number } {
  const firstKey = page.firstSurah.number * 1000 + page.firstAyah;
  const lastSegment = page.segments[page.segments.length - 1];
  const lastSlice = lastSegment?.ayahs[lastSegment.ayahs.length - 1];
  const lastKey =
    lastSegment && lastSlice
      ? lastSegment.surah.number * 1000 + lastSlice.ayahNumber
      : firstKey;
  return { firstKey, lastKey };
}

/**
 * Zero-based page index (in the active dynamic pagination) containing the
 * given verse. If the verse is split across two pages, the page where it
 * begins is returned.
 */
export function findDynamicPageIndexForVerse(
  pages: readonly MushafPageContent[],
  surahNumber: number,
  ayahNumber: number,
): number {
  if (pages.length === 0) return 0;
  const target =
    clamp(Math.round(surahNumber), 1, 114) * 1000 + Math.max(1, Math.round(ayahNumber));
  let low = 0;
  let high = pages.length - 1;
  let answer = pages.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const { lastKey } = getPageVerseRange(pages[mid]);
    if (lastKey >= target) {
      answer = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return clamp(answer, 0, pages.length - 1);
}

/** Keep the first word of a visible reflow page in view after repagination. */
export function findDynamicPageIndexForStartKey(
  pages: readonly MushafPageContent[],
  startKey: string,
): number {
  const [surah, ayah, word] = startKey.split(':').map(Number);
  if (!Number.isFinite(surah) || !Number.isFinite(ayah) || !Number.isFinite(word)) return 0;
  const target = surah * 1_000_000 + ayah * 1_000 + word;
  let low = 0;
  let high = pages.length - 1;
  let answer = 0;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const [s, a, w] = (pages[mid].dynamicStartKey ?? '0:0:0').split(':').map(Number);
    const key = s * 1_000_000 + a * 1_000 + w;
    if (key <= target) {
      answer = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return answer;
}
