import rawLayout from '../data/mushafLines.json';
import type { QuranData } from '../types';
import { toArabicDigits } from './format';

/** Rows copied from the explicit breaks in the matching official Hafs DOCX. */
export type MushafRow = {
  kind: 'text' | 'surah' | 'bismillah';
  text: string;
  tokens?: readonly { text: string; marker: boolean; verseKey: string }[];
};
export const MUSHAF_EDITION = rawLayout.edition;
const cache = new WeakMap<QuranData, readonly (readonly MushafRow[])[]>();

export function getMushafRows(data: QuranData, pageIndex: number): readonly MushafRow[] {
  let pages = cache.get(data);
  if (!pages) {
    const tokens = data.surahs.flatMap((surah) => surah.ayahs.flatMap((ayah) => {
      const verseKey = `${surah.number}:${ayah.numberInSurah}`;
      return [
        ...ayah.text.split(/\s+/u).map((text) => ({ text, marker: false, verseKey })),
        { text: `\u06dd${toArabicDigits(ayah.numberInSurah)}`, marker: true, verseKey },
      ];
    }));
    if (tokens.length !== rawLayout.tokenCount) throw new Error('Bundled Mushaf text/layout mismatch');
    pages = rawLayout.pages.map((rows) => rows.map((row): MushafRow => {
      if (row[0] !== 0 && typeof row[2] === 'string') {
        return { kind: row[0] === 1 ? 'surah' : 'bismillah', text: row[2] };
      }
      if (typeof row[1] !== 'number' || typeof row[2] !== 'number') throw new Error('Invalid Mushaf row');
      const words = tokens.slice(row[1], row[2]);
      return { kind: 'text', tokens: words, text: words.map((word) => word.text).join(' ') };
    }));
    cache.set(data, pages);
  }
  return pages[pageIndex] ?? [];
}
