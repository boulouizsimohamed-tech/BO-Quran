const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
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
const model = load(path.join(root, 'src/utils/readingBookmarks.ts'));
const { createBookmarkRepository, BOOKMARKS_KEY } = load(path.join(root, 'src/services/bookmarkRepository.ts'));
const page = { kind: 'page', surahNumber: 2, pageNumber: 8 };
const legacyKey = 'sakinah:v1:bookmark';
const legacy = { surahNumber: 81, ayahNumber: 1, pageIndex: 585, pageNumber: 586, updatedAt: 123456 };
function memory(seed = []) {
  const values = new Map(seed);
  let failRead = false, failWrite = false;
  return {
    values,
    set failRead(v) { failRead = v; }, set failWrite(v) { failWrite = v; },
    async getItem(key) { if (failRead) throw Error('Storage unavailable'); return values.get(key) ?? null; },
    async setItem(key, value) { if (failWrite) throw Error('Disk full'); values.set(key, value); },
  };
}
async function main() {
  let items = [];
  for (let slot = 1; slot <= 10; slot++) {
    items = model.createReadingBookmark(items, page, '', slot);
    assert.equal(items.length, slot);
    assert.equal(items[slot-1].name, `علامة ${slot}`);
    assert.equal(items[slot-1].slot, slot);
    assert(!('ayahNumber' in items[slot-1]), 'A page bookmark must not invent an ayah');
  }
  const snapshot = JSON.stringify(items);
  assert.throws(() => model.createReadingBookmark(items, page, 'Eleventh'), /١٠/);
  assert.equal(JSON.stringify(items), snapshot);
  assert.equal(new Set(items.map((item) => item.id)).size, 10);
  const originalId = items[0].id;
  const createdAt = items[0].createdAt;
  items = model.renameReadingBookmark(items, originalId, 'ورد الصباح', 200);
  assert.equal(items[0].name, 'ورد الصباح');
  items = model.moveReadingBookmark(items, originalId, { kind: 'verse', surahNumber: 81, ayahNumber: 1, pageNumber: 1 }, 300);
  assert.equal(items[0].id, originalId);
  assert.equal(items[0].createdAt, createdAt);
  assert.equal(items[0].updatedAt, 300);
  assert.equal(model.bookmarkPageIndex(items[0]), 585, 'Verse reference overrides stale contextual page');
  items = model.moveReadingBookmark(items, originalId, page, 400);
  assert(!('ayahNumber' in items[0]), 'Moving to a page clears an obsolete exact verse');
  const deleted = items[4];
  items = model.deleteReadingBookmark(items, deleted.id);
  items = model.createReadingBookmark(items, page);
  assert.equal(items.at(-1).slot, 5);
  assert.equal(items.at(-1).name, 'علامة 5');
  assert.throws(() => model.renameReadingBookmark(items, originalId, 'علامة 5'));
  assert.throws(() => model.renameReadingBookmark(items, originalId, 'س'.repeat(61)));
  assert.equal(model.validBookmarkEntries([null]), false);
  assert.equal(model.validBookmarkEntries([...items, items[0]]), false);
  assert.equal(model.validBookmarkLocation({ ...page, ayahNumber: 1 }), false);
  assert.equal(model.validBookmarkLocation({ kind: 'verse', surahNumber: 1, ayahNumber: 8, pageNumber: 1 }), false);
  const store = memory();
  await createBookmarkRepository(store).save(items);
  assert.deepEqual(await createBookmarkRepository(store).load(), items, 'Names/locations/IDs survive repository recreation');
  store.failWrite = true;
  await assert.rejects(() => createBookmarkRepository(store).save([]));
  store.failWrite = false;
  assert.deepEqual(await createBookmarkRepository(store).load(), items, 'Failed save preserves previous collection');
  const oldText = JSON.stringify(legacy);
  const oldStore = memory([[legacyKey, oldText]]);
  const oldRepository = createBookmarkRepository(oldStore);
  const firstHydration = oldRepository.load();
  const duplicateHydration = oldRepository.load();
  assert.equal(firstHydration, duplicateHydration, 'Concurrent hydration shares one migration');
  const migrated = await firstHydration;
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].ayahNumber, legacy.ayahNumber);
  assert.equal(migrated[0].surahNumber, legacy.surahNumber);
  assert.equal(migrated[0].createdAt, legacy.updatedAt);
  assert.equal(oldStore.values.get(legacyKey), oldText, 'Legacy recovery copy retained');
  assert.deepEqual(await createBookmarkRepository(oldStore).load(), migrated, 'Migration does not duplicate');
  await createBookmarkRepository(oldStore).save([]);
  assert.deepEqual(await createBookmarkRepository(oldStore).load(), [], 'Deleted migrated bookmark cannot resurrect');
  const fullStore = memory([[legacyKey, oldText]]);
  fullStore.failWrite = true;
  await assert.rejects(() => createBookmarkRepository(fullStore).load());
  assert.equal(fullStore.values.get(legacyKey), oldText);
  assert(!fullStore.values.has(BOOKMARKS_KEY));
  fullStore.failWrite = false;
  assert.equal((await createBookmarkRepository(fullStore).load()).length, 1);
  fullStore.values.set(BOOKMARKS_KEY, '{bad-json');
  await assert.rejects(() => createBookmarkRepository(fullStore).load());
  assert.equal(fullStore.values.get(BOOKMARKS_KEY), '{bad-json', 'Corrupt storage is never silently replaced');
  fullStore.failRead = true;
  await assert.rejects(() => createBookmarkRepository(fullStore).load());
  console.log('PASS: ten slots, limit/no overwrite, naming, ID/timestamps, rename/move/delete, verse/page distinction, stale-page navigation, migration/restart simulation, read/write failures and recovery.');

  const artworks = JSON.parse(fs.readFileSync(path.join(root, 'src/data/surahCalligraphy.json'), 'utf8'));
  assert.equal(Object.keys(artworks).length, 114);
  for (let id = 1; id <= 114; id++) {
    const glyph = artworks[id];
    assert(glyph && glyph.path.length > 100 && glyph.path.startsWith('M'));
    const box = glyph.viewBox.split(' ').map(Number);
    assert.equal(box.length, 4);
    assert(box.every(Number.isFinite) && box[2] > 0 && box[3] > 0);
  }
  assert.equal(new Set(Object.values(artworks).map((glyph) => glyph.path)).size, 114);
  const hashes = JSON.parse(fs.readFileSync(path.join(root, 'src/data/surahUiAssets.json'), 'utf8'));
  for (const [filename, expected] of Object.entries(hashes)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, filename))).digest('hex'), expected);
  }
  const quran = JSON.parse(fs.readFileSync(path.join(root, 'assets/quran.json'), 'utf8'));
  quran.surahs.forEach((surah) => assert(['makkah', 'madinah'].includes(surah.revelationPlace)));
  [2,3,4].forEach((id) => assert.equal(quran.surahs[id-1].revelationPlace, 'madinah'));
  [1,6].forEach((id) => assert.equal(quran.surahs[id-1].revelationPlace, 'makkah'));
  console.log('PASS: all 114 unique local calligraphy IDs/viewBoxes, exact artwork hashes, and Makki/Madani metadata. Android visual/touch tests still require a device.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
