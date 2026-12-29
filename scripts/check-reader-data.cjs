// Data integrity check; Android shaping/visual verification still needs a phone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename);
  if (filename.endsWith('.json')) return JSON.parse(fs.readFileSync(filename, 'utf8'));
  const module = { exports: {} };
  cache.set(filename, module.exports);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const requireLocal = (request) => {
    // Only the line-height constant is needed by the data module.
    if (request === '../theme') return { QURAN_LINE_HEIGHT_RATIO: 1.8 };
    const target = path.resolve(path.dirname(filename), request);
    return load(fs.existsSync(target) ? target : `${target}.ts`);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename })(requireLocal, module, module.exports);
  return module.exports;
}
const { parseQuranData } = load(path.join(root, 'src/services/quranService.ts'));
const { buildMushafPage, getPageIndexForVerse, buildSegmentTokens, normalizeAyahText } = load(path.join(root, 'src/utils/mushaf.ts'));
const data = parseQuranData(JSON.parse(fs.readFileSync(path.join(root, 'assets/quran.json'), 'utf8')));
const actual = [];
const samples = new Set([1, 2, 3, 5, 8, 16, 48, 100, 200, 302, 400, 500, 603, 604]);
let longest = { words: 0 };
let shortest = { words: Infinity };
for (let index = 0; index < 604; index += 1) {
  const page = buildMushafPage(data, index);
  assert(page && page.pageNumber === index + 1);
  for (const segment of page.segments) {
    const tokens = buildSegmentTokens(segment);
    for (const ayah of segment.ayahs) {
      const key = `${segment.surah.number}:${ayah.ayahNumber}`;
      actual.push(key);
      assert.equal(getPageIndexForVerse(segment.surah.number, ayah.ayahNumber), index, key);
      const words = tokens.filter((t) => t.ayahNumber === ayah.ayahNumber && t.kind === 'word').map((t) => t.text);
      assert.equal(words.join(' '), normalizeAyahText(ayah.text), key);
      assert.equal(tokens.filter((t) => t.ayahNumber === ayah.ayahNumber && t.kind === 'marker').length, 1, key);
      if (words.length > longest.words) longest = { key, words: words.length, page: index + 1 };
      if (words.length < shortest.words) shortest = { key, words: words.length, page: index + 1 };
    }
  }
  if (samples.has(index + 1)) console.log(`Page ${index + 1}: ${page.firstSurah.number}:${page.firstAyah}, ${page.segments.length} segment(s)`);
}
const expected = data.surahs.flatMap((surah) => surah.ayahs.map((ayah) => `${surah.number}:${ayah.numberInSurah}`));
assert.deepEqual(actual, expected);
assert.equal(actual.length, 6236);
assert.equal(new Set(actual).size, 6236);
console.log('PASS: all 604 pages, 6,236 verses in order, exact normalized token text, one marker per verse, all verse/page mappings.');
console.log('Shortest verse:', shortest, 'Longest verse:', longest);

const layout = JSON.parse(fs.readFileSync(path.join(root, 'src/data/mushafLines.json'), 'utf8'));
const { getMushafRows } = load(path.join(root, 'src/utils/mushafLines.ts'));
const { resolveMushafPageIndex } = load(path.join(root, 'src/utils/mushaf.ts'));
assert.equal(layout.edition, 'KFGQPC-Hafs-3.0');
assert.equal(layout.pages.length, 604);
assert.equal(layout.verseBounds.length, 6236);
const font = fs.readFileSync(path.join(root, 'assets/fonts/kfgqpc-hafs-v3.ttf'));
assert.equal(crypto.createHash('sha256').update(font).digest('hex'), layout.fontSha256);
let cursor = 0;
let headings = 0;
let basmalas = 0;
const observed = new Map();
const orderedTokens = [];
for (let index = 0; index < 604; index += 1) {
  const rows = getMushafRows(data, index);
  assert.equal(rows.length, index < 2 ? 8 : 15);
  rows.forEach((row, lineIndex) => {
    const source = layout.pages[index][lineIndex];
    if (row.kind === 'surah') {
      headings++;
      assert.equal(source[1], headings);
    } else if (row.kind === 'bismillah') {
      basmalas++;
      assert(![1, 9].includes(source[1]));
    } else {
      assert.equal(source[1], cursor, `Contiguous token range at ${index+1}:${lineIndex+1}`);
      assert.equal(source[2] - source[1], row.tokens.length);
      assert(!row.tokens[0].marker, `Orphan verse marker at ${index+1}:${lineIndex+1}`);
      row.tokens.forEach((token) => {
        orderedTokens.push(token.text);
        const record = observed.get(token.verseKey) ?? [index+1, lineIndex+1, lineIndex+1];
        assert.equal(record[0], index+1, 'A verse must not move to another canonical page');
        record[2] = lineIndex+1;
        observed.set(token.verseKey, record);
        cursor++;
      });
    }
  });
}
const sourceTokens = data.surahs.flatMap((surah) => surah.ayahs.flatMap((ayah) => [
  ...ayah.text.split(/\s+/u), `\u06dd${String(ayah.numberInSurah).replace(/[0-9]/g, (n) => '٠١٢٣٤٥٦٧٨٩'[Number(n)])}`,
]));
assert.deepEqual(orderedTokens, sourceTokens);
assert.equal(cursor, layout.tokenCount);
assert.equal(headings, 114);
assert.equal(basmalas, 112);
const hashJson = (value) => crypto.createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
assert.equal(hashJson(Array.from({ length: 604 }, (_, index) => getMushafRows(data, index).map((row) => row.text))), layout.lineTextSha256, 'Exact official DOCX line strings');
assert.equal(hashJson(data.surahs.flatMap((surah) => surah.ayahs.map((ayah) =>
  `${ayah.text} \u06dd${String(ayah.numberInSurah).replace(/[0-9]/g, (n) => '٠١٢٣٤٥٦٧٨٩'[Number(n)])}`))), layout.verseTextSha256, 'Exact official JSON verse strings');
expected.forEach((key, index) => {
  const [surah, ayah] = key.split(':').map(Number);
  const bounds = layout.verseBounds[index];
  assert.deepEqual(observed.get(key), bounds.slice(0, 3), `Official page/line metadata for ${key}`);
  assert.equal(getPageIndexForVerse(surah, ayah), bounds[0]-1);
  // Stale saved page hints must resolve by verse after an edition correction.
  assert.equal(resolveMushafPageIndex(surah, ayah, (bounds[0]+29)%604), bounds[0]-1);
});
const { getJuzStartPageIndex, getHizbStartPageIndex } = load(path.join(root, 'src/utils/mushaf.ts'));
for (let juz = 1; juz <= 30; juz++) {
  assert.equal(getJuzStartPageIndex(juz), layout.verseBounds.find((bounds) => bounds[3] === juz)[0] - 1);
}
layout.hizbStartKeys.forEach((key, index) => assert.equal(getHizbStartPageIndex(index+1), getPageIndexForVerse(Math.floor(key/1000), key%1000)));
console.log(`PASS: ${cursor} tokens in exact official line order, 114 headings, 112 basmalas; all 6,236 official verse page/line bounds and saved-position mappings; bundled font SHA-256.`);
