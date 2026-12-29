const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function evaluate(file, requireMock, globals = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`, { ...globals, console, setTimeout, clearTimeout })(requireMock, module, module.exports);
  return module.exports;
}
const display = evaluate('src/utils/readerDisplay.ts', () => { throw Error('Unexpected runtime dependency'); });
const defaults = display.DEFAULT_READER_DISPLAY;
assert(display.validReaderDisplay(JSON.parse(JSON.stringify(defaults))));
assert.equal(defaults.warmth, 0.5);
assert.equal(defaults.brightness, null);
for (const invalid of [null, {}, { ...defaults, warmth: NaN }, { ...defaults, warmth: 2 }, { ...defaults, brightness: -1 }, { ...defaults, showPageTurn: 'true' }]) {
  assert.equal(display.validReaderDisplay(invalid), false);
}
for (const width of [320, 480, 600, 800, 1000, 1400]) {
  for (const nativeWidth of [400, 700, 1200, 1800]) {
    const font = display.landscapeReaderFont(width, nativeWidth, 32);
    assert(font >= 28 && font <= 40);
  }
}
const before = execFileSync('git', ['show', 'HEAD:src/components/MushafPage.tsx'], { cwd: root, encoding: 'utf8' }).replace(/\r\n/g, '\n');
const after = fs.readFileSync(path.join(root, 'src/components/MushafPage.tsx'), 'utf8').replace(/\r\n/g, '\n');
const fittingFormula = (text) => text.slice(text.indexOf('  const font = useMemo('), text.indexOf('  const fallback =', text.indexOf('  const font = useMemo('))).trim();
assert.equal(fittingFormula(after), fittingFormula(before), 'Portrait font calculation must be unchanged');
for (const style of ['frame', 'meta', 'row', 'quran', 'footer']) {
  const expression = new RegExp(`  ${style}: \\{[^\\n]+`);
  assert.equal(after.match(expression)?.[0], before.match(expression)?.[0], `Portrait ${style} metrics unchanged`);
}
assert(after.includes('!landscape && preferences.showSideElements ? <ReaderOrnaments'));
assert(fs.readFileSync(path.join(root, 'src/components/ReaderOrnaments.tsx'), 'utf8').includes('pointerEvents="none"'));

async function brightnessScenario({ system, available = true }) {
  const effects = [], calls = [], errors = [];
  let listener;
  const api = {
    isAvailableAsync: async () => available,
    getBrightnessAsync: async () => 0.72,
    isUsingSystemBrightnessAsync: async () => system,
    setBrightnessAsync: async (value) => calls.push(['set', value]),
    restoreSystemBrightnessAsync: async () => calls.push(['restoreSystem']),
  };
  const react = { useEffect: (fn) => effects.push(fn), useRef: (value) => ({ current: value }) };
  const module = evaluate('src/hooks/useReaderBrightness.ts', (name) => {
    if (name === 'react') return react;
    if (name === 'react-native') return { Platform: { OS: 'android' }, AppState: { addEventListener: (_, fn) => { listener = fn; return { remove: () => { listener = undefined; } }; } } };
    if (name === 'expo-brightness') return api;
    if (name.includes('ReaderDisplayContext')) return { useReaderDisplay: () => ({ preferences: { brightness: 0.35 }, setHardwareBrightness: () => {}, setBrightnessError: (value) => errors.push(value) }) };
    throw Error(name);
  });
  module.useReaderBrightness();
  const cleanups = effects.map((setup) => setup());
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  await flush();
  if (available) {
    assert.deepEqual(calls.at(-1), ['set', 0.35]);
    listener('background'); await flush();
    assert.deepEqual(calls.at(-1), system ? ['restoreSystem'] : ['set', 0.72]);
    listener('active'); await flush();
    assert.deepEqual(calls.at(-1), ['set', 0.35]);
  } else {
    assert.equal(calls.length, 0);
    assert(errors.some((error) => typeof error === 'string'));
  }
  cleanups.reverse().forEach((cleanup) => cleanup?.());
  await flush();
  if (available) assert.deepEqual(calls.at(-1), system ? ['restoreSystem'] : ['set', 0.72]);
  assert.equal(listener, undefined);
}
(async () => {
  const stored = new Map([['sakinah:v1:bookmark', 'legacy-recovery'], ['sakinah:v2:reading-bookmarks', 'ten-bookmarks'], ['sakinah:v1:last-read', 'reading-position']]);
  const storage = evaluate('src/services/storageService.ts', (name) => {
    if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
      getItem: async (key) => stored.get(key) ?? null,
      setItem: async (key, value) => stored.set(key, value),
    } };
    if (name === '../theme/typography') return { QURAN_FONT_SIZE: { min: 22, max: 40 } };
    throw Error(name);
  });
  for (const preference of ['light', 'dark', 'system']) {
    await storage.setStoredTheme(preference);
    assert.equal(await storage.getStoredTheme(), preference);
  }
  assert.equal(stored.get('sakinah:v1:bookmark'), 'legacy-recovery');
  assert.equal(stored.get('sakinah:v2:reading-bookmarks'), 'ten-bookmarks');
  assert.equal(stored.get('sakinah:v1:last-read'), 'reading-position');
  await brightnessScenario({ system: true });
  await brightnessScenario({ system: false });
  await brightnessScenario({ system: true, available: false });
  console.log('PASS: display preference validation, landscape readable range, unchanged portrait sizing/styles, portrait-only noninteractive ornaments, and temporary brightness lifecycle/restoration/unavailable handling.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
