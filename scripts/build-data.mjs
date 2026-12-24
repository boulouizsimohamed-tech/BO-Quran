/**
 * Builds the offline assets used by the app:
 *   - assets/quran.json           (Uthmani Quran text + surah metadata)
 *   - assets/fallback-reciters.json (curated reciters used when the API is unreachable)
 *
 * Usage: node scripts/build-data.mjs
 *
 * Sources:
 *   - https://api.quran.com/api/v4  (Quran text & chapter metadata)
 *   - https://www.mp3quran.net/api/v3 (reciters & audio servers)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FALLBACK_RECITER_IDS = [123, 51, 102, 54, 31, 4, 112, 118, 30, 92, 60, 5, 62, 43];

async function getJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`);
  return response.json();
}

function normalizeServer(server) {
  return server.endsWith('/') ? server : `${server}/`;
}

function toSurahIds(rawList) {
  return String(rawList ?? '')
    .split(',')
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isInteger(value) && value >= 1 && value <= 114)
    .sort((a, b) => a - b);
}

/** Mirrors `pickBestMoshaf` in src/services/mp3QuranApi.ts */
function pickBestMoshaf(moshafs) {
  const candidates = (moshafs ?? [])
    .map((moshaf, index) => ({
      moshaf,
      index,
      surahIds: toSurahIds(moshaf.surah_list),
      serverUrl: normalizeServer(moshaf.server ?? ''),
    }))
    .filter((item) => item.serverUrl.length > 8 && item.surahIds.length > 0);

  const score = (item) => {
    const name = item.moshaf.name ?? '';
    const isComplete = item.surahIds.length >= 114 ? 1 : 0;
    const isMurattal = /مرتل/.test(name) ? 1 : 0;
    const isHafs = /حفص/.test(name) ? 1 : 0;
    return isComplete * 1000 + isMurattal * 100 + isHafs * 10 + item.surahIds.length;
  };

  return candidates.sort((a, b) => score(b) - score(a) || a.index - b.index)[0] ?? null;
}

async function buildQuran() {
  const [versesResponse, chaptersResponse] = await Promise.all([
    getJson('https://api.quran.com/api/v4/quran/verses/uthmani'),
    getJson('https://api.quran.com/api/v4/chapters?language=ar'),
  ]);

  /** @type {Map<string, string>} */
  const verseTexts = new Map();
  for (const verse of versesResponse.verses ?? []) {
    const text = String(verse.text_uthmani ?? '')
      .replace(/^\uFEFF/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (verse.verse_key && text) verseTexts.set(verse.verse_key, text);
  }

  const surahs = [];
  let totalAyahs = 0;

  for (const chapter of chaptersResponse.chapters ?? []) {
    const ayahs = [];
    for (let ayah = 1; ayah <= chapter.verses_count; ayah += 1) {
      const text = verseTexts.get(`${chapter.id}:${ayah}`);
      if (!text) throw new Error(`Missing verse ${chapter.id}:${ayah}`);
      ayahs.push({ numberInSurah: ayah, text });
    }
    totalAyahs += ayahs.length;
    surahs.push({
      number: chapter.id,
      name: chapter.name_arabic,
      englishName: chapter.name_simple,
      revelationPlace: chapter.revelation_place === 'madinah' ? 'madinah' : 'makkah',
      verseCount: chapter.verses_count,
      ayahs,
    });
  }

  if (surahs.length !== 114) throw new Error(`Expected 114 surahs, got ${surahs.length}`);
  if (totalAyahs !== 6236) throw new Error(`Expected 6236 ayahs, got ${totalAyahs}`);

  return {
    source: 'https://api.quran.com/api/v4 (Uthmani text, Kufan numbering)',
    surahCount: surahs.length,
    totalAyahs,
    surahs,
  };
}

async function buildFallbackReciters() {
  const response = await getJson('https://www.mp3quran.net/api/v3/reciters?language=ar');
  const reciters = [];

  for (const id of FALLBACK_RECITER_IDS) {
    const source = (response.reciters ?? []).find((item) => item.id === id);
    if (!source) throw new Error(`Fallback reciter ${id} was not found in the API response`);

    const best = pickBestMoshaf(source.moshaf);
    if (!best) throw new Error(`Reciter ${id} has no usable moshaf`);

    reciters.push({
      id: source.id,
      name: source.name,
      moshafId: best.moshaf.id,
      moshafName: best.moshaf.name,
      serverUrl: best.serverUrl,
      surahCount: best.surahIds.length,
      surahIds: best.surahIds,
    });
  }

  return reciters;
}

async function main() {
  const [quran, reciters] = await Promise.all([buildQuran(), buildFallbackReciters()]);

  await mkdir(resolve(ROOT, 'assets'), { recursive: true });
  await writeFile(resolve(ROOT, 'assets/quran.json'), JSON.stringify(quran), 'utf8');
  await writeFile(
    resolve(ROOT, 'assets/fallback-reciters.json'),
    `${JSON.stringify(reciters, null, 2)}\n`,
    'utf8',
  );

  console.log(`assets/quran.json: ${quran.surahs.length} surahs, ${quran.totalAyahs} ayahs`);
  console.log(`assets/fallback-reciters.json: ${reciters.length} reciters`);
  for (const reciter of reciters) {
    console.log(`  ${reciter.id} — ${reciter.name} (${reciter.moshafName})`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
