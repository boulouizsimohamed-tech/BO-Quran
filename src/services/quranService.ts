import rawQuran from '../../assets/quran.json';
import type { Ayah, QuranData, RevelationPlace, Surah } from '../types';

/** Fallback basmala text; the reader prefers the text stored in quran.json. */
export const BISMILLAH_TEXT = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';

export const REVELATION_LABELS: Record<RevelationPlace, string> = {
  makkah: 'مكية',
  madinah: 'مدنية',
};

export class QuranDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuranDataError';
  }
}

/** Minimum time the skeleton stays visible so the cold start feels calm, not flashy. */
const MIN_SKELETON_MS = 550;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseAyah(raw: unknown, surahNumber: number, expectedNumber: number): Ayah {
  if (!isRecord(raw)) {
    throw new QuranDataError(`Invalid ayah in surah ${surahNumber}.`);
  }
  const { numberInSurah, text } = raw;
  if (numberInSurah !== expectedNumber) {
    throw new QuranDataError(`Unexpected ayah order in surah ${surahNumber}.`);
  }
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new QuranDataError(`Missing ayah text at ${surahNumber}:${expectedNumber}.`);
  }
  return { numberInSurah: expectedNumber, text: text.trim() };
}

function parseSurah(raw: unknown, expectedNumber: number): Surah {
  if (!isRecord(raw)) {
    throw new QuranDataError(`Invalid surah entry #${expectedNumber}.`);
  }
  const { number, name, englishName, revelationPlace, verseCount, ayahs } = raw;

  if (number !== expectedNumber) {
    throw new QuranDataError(`Unexpected surah order (expected ${expectedNumber}).`);
  }
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new QuranDataError(`Missing Arabic name for surah ${expectedNumber}.`);
  }
  if (typeof englishName !== 'string') {
    throw new QuranDataError(`Missing transliteration for surah ${expectedNumber}.`);
  }
  if (revelationPlace !== 'makkah' && revelationPlace !== 'madinah') {
    throw new QuranDataError(`Invalid revelation place for surah ${expectedNumber}.`);
  }
  if (!Number.isInteger(verseCount) || (verseCount as number) <= 0) {
    throw new QuranDataError(`Invalid verse count for surah ${expectedNumber}.`);
  }
  if (!Array.isArray(ayahs) || ayahs.length !== verseCount) {
    throw new QuranDataError(`Ayah count mismatch in surah ${expectedNumber}.`);
  }

  const parsedAyahs = ayahs.map((ayah, index) => parseAyah(ayah, expectedNumber, index + 1));
  if (parsedAyahs.length === 0) {
    throw new QuranDataError(`Surah ${expectedNumber} has no ayahs.`);
  }

  return {
    number: expectedNumber,
    name: name.trim(),
    englishName: englishName.trim(),
    revelationPlace,
    revelationLabel: REVELATION_LABELS[revelationPlace],
    verseCount: parsedAyahs.length,
    ayahs: parsedAyahs,
  };
}

/** Validates the bundled JSON and converts it into the strongly typed model. */
export function parseQuranData(raw: unknown): QuranData {
  if (!isRecord(raw) || !Array.isArray(raw.surahs)) {
    throw new QuranDataError('quran.json has an unexpected shape.');
  }
  if (raw.surahs.length !== 114) {
    throw new QuranDataError(`Expected 114 surahs, found ${raw.surahs.length}.`);
  }

  const surahs = raw.surahs.map((surah, index) => parseSurah(surah, index + 1));
  const totalAyahs = surahs.reduce((sum, surah) => sum + surah.ayahs.length, 0);
  if (totalAyahs !== 6236) {
    throw new QuranDataError(`Expected 6236 ayahs, found ${totalAyahs}.`);
  }

  return {
    source: typeof raw.source === 'string' ? raw.source : 'bundled assets/quran.json',
    surahCount: surahs.length,
    totalAyahs,
    surahs,
  };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

let cachedData: QuranData | null = null;
let inflight: Promise<QuranData> | null = null;

/**
 * Loads and validates the offline Quran text from `assets/quran.json`.
 * The first call keeps a short skeleton delay; later calls resolve instantly.
 */
export function loadQuranData(): Promise<QuranData> {
  if (cachedData) return Promise.resolve(cachedData);
  if (inflight) return inflight;

  inflight = (async () => {
    const [parsed] = await Promise.all([
      Promise.resolve().then(() => parseQuranData(rawQuran as unknown)),
      delay(MIN_SKELETON_MS),
    ]);
    cachedData = parsed;
    return parsed;
  })().finally(() => {
    inflight = null;
  });

  return inflight;
}

/** Synchronous access once loaded (used by non-critical helpers). */
export function getCachedQuranData(): QuranData | null {
  return cachedData;
}

export function findSurah(data: QuranData | null, surahNumber: number): Surah | undefined {
  return data?.surahs[surahNumber - 1];
}
