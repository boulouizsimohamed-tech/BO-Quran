// Pure navigation/native-frame simulations; this is not Android gesture testing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const modules = new Map();
function load(filename) {
  if (modules.has(filename)) return modules.get(filename);
  if (filename.endsWith('.json')) return JSON.parse(fs.readFileSync(filename, 'utf8'));
  const module = { exports: {} };
  modules.set(filename, module.exports);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const local = (request) => {
    if (request === '../theme') return { QURAN_LINE_HEIGHT_RATIO: 1.8 };
    const target = path.resolve(path.dirname(filename), request);
    return load(fs.existsSync(target) ? target : `${target}.ts`);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename })(local, module, module.exports);
  return module.exports;
}
const source = (name) => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const { parseQuranData } = load(path.join(root, 'src/services/quranService.ts'));
const data = parseQuranData(JSON.parse(source('assets/quran.json')));
const { getMushafRows } = load(path.join(root, 'src/utils/mushafLines.ts'));
const { getPageIndexForVerse } = load(path.join(root, 'src/utils/mushaf.ts'));
const { MUSHAF_JUZ_START_KEYS, MUSHAF_HIZB_START_KEYS } = load(path.join(root, 'src/data/mushafMeta.ts'));
const { landscapeVerseRow, landscapeAnchorAtOffset, landscapeAnchorOffset, previousLandscapeStart } = load(path.join(root, 'src/utils/landscapeNavigation.ts'));
let verses = 0;
for (const surah of data.surahs) for (const ayah of surah.ayahs) {
  const page = getPageIndexForVerse(surah.number, ayah.numberInSurah);
  const rows = getMushafRows(data, page);
  const row = landscapeVerseRow(rows, surah.number, ayah.numberInSurah);
  const first = rows.findIndex((line) => line.tokens?.some((token) => token.verseKey === `${surah.number}:${ayah.numberInSurah}`));
  assert(first >= 0);
  if (ayah.numberInSurah !== 1) assert.equal(row, first);
  else {
    assert(row <= first);
    assert(rows.slice(row, first).every((line) => line.kind !== 'text'));
    assert.equal(rows[row].kind, 'surah', `Include surah heading ${surah.number}`);
  }
  verses++;
}
assert.equal(verses, 6236);
for (const key of [...MUSHAF_JUZ_START_KEYS, ...MUSHAF_HIZB_START_KEYS]) {
  const surah = Math.floor(key / 1000), ayah = key % 1000;
  assert(landscapeVerseRow(getMushafRows(data, getPageIndexForVerse(surah, ayah)), surah, ayah) >= 0);
}
// Variable native heights include wrapped lines and short first/last pages.
const cells = new Map(), rows = new Map();
let y = 0;
for (let page = 0; page < 604; page++) {
  const frame = new Map();
  let local = 24;
  getMushafRows(data, page).forEach((_, row) => {
    frame.set(row, local);
    local += 56 + ((page + row) % 5) * 13;
  });
  rows.set(page, frame);
  cells.set(page, { y, height: local + 12 });
  for (const [rowIndex, rowY] of frame) {
    const anchor = { pageIndex: page, rowIndex };
    const offset = landscapeAnchorOffset(anchor, cells, rows);
    assert.deepEqual(landscapeAnchorAtOffset(cells, rows, offset), anchor);
    assert.deepEqual(landscapeAnchorAtOffset(cells, rows, y + rowY + 2), anchor);
  }
  assert.deepEqual(landscapeAnchorAtOffset(cells, rows, y + local + 11), { pageIndex: page, rowIndex: frame.size - 1 });
  y += local + 12;
}
assert.equal(landscapeAnchorAtOffset(cells, rows, y), null);
assert.equal(landscapeAnchorOffset({ pageIndex: 999, rowIndex: 0 }, cells, rows), null);
// A far jump starts at a real cell, not an average-height guess. Repeated
// prepends yield the same canonical sequence without duplicating a page.
const all = Array.from({ length: 604 }, (_, i) => i);
for (let target = 0; target < 604; target++) {
  let start = target, suffix = all.slice(start);
  while (start > 0) {
    const next = previousLandscapeStart(start);
    assert(next >= 0 && next < start);
    suffix = [...all.slice(next, start), ...suffix];
    start = next;
  }
  assert.deepEqual(suffix, all);
}
// Lock the existing portrait renderer and horizontal list to v1.0.4.
const baseline = (file) => execFileSync('git', ['show', `8a6adb6:${file}`], { cwd: root, encoding: 'utf8' }).replace(/\r\n/g, '\n');
assert.equal(source('src/components/MushafPage.tsx').replace('// Reuse the identical glyph renderer without altering portrait composition.\nexport { RowText as MushafRowText };\n\n', ''), baseline('src/components/MushafPage.tsx'));
const portraitList = (s) => s.slice(s.indexOf('      <FlatList key={`text:'), s.indexOf('removeClippedSubviews={false} />') + 'removeClippedSubviews={false} />'.length);
assert.equal(portraitList(source('src/screens/ReadingScreen.tsx')), portraitList(baseline('src/screens/ReadingScreen.tsx')));
const landscape = source('src/components/LandscapeReadingList.tsx');
assert(!/\bScrollView\b|PanResponder|ActivityIndicator|onTextLayout|fetch\(/.test(landscape));
assert(landscape.includes('horizontal={false} pagingEnabled={false} inverted={false}'));
assert(!landscape.includes('numberOfLines'));
console.log('PASS: 6,236 source-row targets, 114 heading anchors, 30 juz/60 hizb, variable native-frame restoration across all 604 pages, all prepend ranges, unchanged v1.0.4 portrait renderer/list. Android gestures remain untested.');
