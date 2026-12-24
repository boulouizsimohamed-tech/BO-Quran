export type RevelationPlace = 'makkah' | 'madinah';

/** A single verse of the Quran (Uthmani script). */
export interface Ayah {
  /** Verse number inside its surah (1-based). */
  numberInSurah: number;
  /** Uthmani Arabic text, without the basmala prefix. */
  text: string;
}

/** A surah with its metadata and all of its verses. */
export interface Surah {
  number: number;
  /** Arabic surah name without the "سورة" prefix (e.g. "البقرة"). */
  name: string;
  /** Latin transliteration (e.g. "Al-Baqarah"). */
  englishName: string;
  revelationPlace: RevelationPlace;
  /** Localised revelation label: "مكية" or "مدنية". */
  revelationLabel: string;
  verseCount: number;
  ayahs: Ayah[];
}

export interface QuranData {
  source: string;
  surahCount: number;
  totalAyahs: number;
  surahs: Surah[];
}

/** Last reading position, persisted locally. */
export interface LastRead {
  surahNumber: number;
  ayahNumber: number;
  /** Epoch milliseconds of the last update. */
  updatedAt: number;
}
