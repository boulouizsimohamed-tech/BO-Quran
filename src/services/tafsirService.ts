import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MushafPageContent } from '../utils/mushaf';

const TAFSIR_PAGE_KEY_PREFIX = 'sakinah:v1:tafsir-page:';
const TAFSIR_API_BASE = 'https://quranenc.com/api/v1/translation';
const TAFSIR_SOURCE_KEY = 'arabic_moyassar';
const FETCH_TIMEOUT_MS = 15_000;

export const TAFSIR_SOURCE_LABEL = 'التفسير الميسّر';

export interface TafsirEntry {
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  ayahText: string;
  tafsir: string;
}

export interface PageTafsirResult {
  entries: TafsirEntry[];
  fromCache: boolean;
}

interface CachedPageTafsir {
  entries: TafsirEntry[];
  savedAt: number;
}

export class TafsirError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TafsirError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isTafsirEntry(value: unknown): value is TafsirEntry {
  if (!isRecord(value)) return false;
  return (
    Number.isInteger(value.surahNumber) &&
    typeof value.surahName === 'string' &&
    Number.isInteger(value.ayahNumber) &&
    typeof value.ayahText === 'string' &&
    typeof value.tafsir === 'string'
  );
}

function isCachedPageTafsir(value: unknown): value is CachedPageTafsir {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value.entries) &&
    value.entries.length > 0 &&
    value.entries.every(isTafsirEntry)
  );
}

/* -------------------------------------------------------------------------- */
/*  Local cache (visited pages only)                                          */
/* -------------------------------------------------------------------------- */

async function readCachedPage(cacheKey: string): Promise<TafsirEntry[] | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (raw == null) return null;
    const parsed: unknown = JSON.parse(raw);
    return isCachedPageTafsir(parsed) ? parsed.entries : null;
  } catch (error) {
    console.warn('[tafsirService] Failed to read cached tafsir', error);
    return null;
  }
}

async function writeCachedPage(cacheKey: string, entries: TafsirEntry[]): Promise<void> {
  const payload: CachedPageTafsir = { entries, savedAt: Date.now() };
  try {
    await AsyncStorage.setItem(cacheKey, JSON.stringify(payload));
  } catch (error) {
    console.warn('[tafsirService] Failed to cache tafsir page', error);
  }
}

/**
 * Standard 604-page Mushaf pages keep their historical cache key; dynamic
 * reflow pages are keyed by the exact range of ayahs they display so two
 * different font sizes never share cached tafsir by page number.
 */
function getTafsirCacheKey(page: MushafPageContent): string {
  if (page.mode !== 'dynamic') return `${TAFSIR_PAGE_KEY_PREFIX}${page.pageNumber}`;
  const lastSegment = page.segments[page.segments.length - 1];
  const lastSlice = lastSegment?.ayahs[lastSegment.ayahs.length - 1];
  const lastSurahNumber = lastSegment?.surah.number ?? page.firstSurah.number;
  const lastAyahNumber = lastSlice?.ayahNumber ?? page.firstAyah;
  const ayahCount = page.segments.reduce((total, segment) => total + segment.ayahs.length, 0);
  return `${TAFSIR_PAGE_KEY_PREFIX}dyn:${page.firstSurah.number}:${page.firstAyah}:${lastSurahNumber}:${lastAyahNumber}:${ayahCount}`;
}

/* -------------------------------------------------------------------------- */
/*  Network                                                                   */
/* -------------------------------------------------------------------------- */

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSurahTafsir(surahNumber: number): Promise<Map<number, string>> {
  const url = `${TAFSIR_API_BASE}/sura/${TAFSIR_SOURCE_KEY}/${surahNumber}`;
  const payload = await fetchJson(url);
  if (!isRecord(payload) || !Array.isArray(payload.result)) {
    throw new Error('Unexpected tafsir response');
  }
  const byAyah = new Map<number, string>();
  for (const item of payload.result) {
    if (!isRecord(item)) continue;
    const aya = typeof item.aya === 'string' ? Number(item.aya) : item.aya;
    const rawText = typeof item.translation === 'string' ? item.translation : '';
    const text = rawText.trim();
    if (typeof aya === 'number' && Number.isFinite(aya) && text.length > 0) {
      byAyah.set(aya, text);
    }
  }
  return byAyah;
}

/* -------------------------------------------------------------------------- */
/*  Public API                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Loads the Arabic Tafsir Al-Muyassar for every ayah on a Mushaf page.
 * Results are cached per visited page in AsyncStorage so offline reading
 * keeps working after the first successful fetch.
 */
export async function getPageTafsir(page: MushafPageContent): Promise<PageTafsirResult> {
  const cacheKey = getTafsirCacheKey(page);
  const cached = await readCachedPage(cacheKey);
  if (cached && cached.length > 0) {
    return { entries: cached, fromCache: true };
  }

  try {
    const surahNumbers = Array.from(
      new Set(page.segments.map((segment) => segment.surah.number)),
    );
    const maps = new Map<number, Map<number, string>>();
    await Promise.all(
      surahNumbers.map(async (surahNumber) => {
        maps.set(surahNumber, await fetchSurahTafsir(surahNumber));
      }),
    );

    const entries: TafsirEntry[] = [];
    for (const segment of page.segments) {
      const byAyah = maps.get(segment.surah.number);
      for (const ayah of segment.ayahs) {
        entries.push({
          surahNumber: segment.surah.number,
          surahName: segment.surah.name,
          ayahNumber: ayah.ayahNumber,
          ayahText: ayah.fullText ?? ayah.text,
          tafsir: byAyah?.get(ayah.ayahNumber) ?? 'لم يرد نصٌّ للتفسير لهذه الآية.',
        });
      }
    }

    if (entries.length === 0) throw new Error('Empty tafsir result');
    void writeCachedPage(cacheKey, entries);
    return { entries, fromCache: false };
  } catch (error) {
    console.warn('[tafsirService] Failed to load tafsir', error);
    throw new TafsirError(
      'تعذّر تحميل التفسير. تأكد من اتصالك بالإنترنت ثم أعد المحاولة.',
    );
  }
}
