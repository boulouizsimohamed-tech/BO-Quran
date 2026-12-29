// Data integrity check; Android shaping/visual verification still needs a phone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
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
const samples = new Set([1, 2, 8, 16, 151, 302, 303, 450, 603, 604]);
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
