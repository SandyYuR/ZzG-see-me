const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { loadApp } = require('./dom-app-harness.cjs');
const svg = color => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}" d="M2 2h20v20H2z"/></svg>`;
function setup() {
  const { api } = loadApp();
  const skin = { id: 'skin', name: 'Skin', isDark: false, previewResources: { iconTheme: { icons: { 'keys.letter.a': svg('red') }, dark_icons: { 'keys.letter.a': svg('blue'), 'keys.space': svg('black') }, key_icon_scale: 1.5 } } };
  const chosen = { id: 'chosen', name: 'Chosen', icons: { 'keys.space': svg('green'), 'keys.letter.b': svg('orange') }, keyIconScale: 0.8 };
  api.state.themeCatalog = [skin]; api.state.selectedThemeId = skin.id;
  api.state.iconThemeCatalog = [chosen]; api.state.selectedIconThemeId = chosen.id; api.state.globalIconThemeId = chosen.id;
  return { api, skin, chosen };
}
test('final theme uses one whole icon resource, never fills missing slots from global', () => {
  const { api } = setup();
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'), svg('red'));
  assert.equal(api.iconThemeValueForSlot('keys.space'), null);
  assert.equal(api.iconThemeValueForSlot('keys.backspace'), null);
  assert.equal(api.iconThemeScaleForSlot('keys.letter.a'), 1.5);
  assert.equal(api.iconThemeScaleForSlot('keys.space'), 1.5);
});
test('dark SVG override requires its base slot and follows actual theme appearance', () => {
  const { api, skin } = setup(); skin.isDark = true;
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'), svg('blue'));
  assert.equal(api.iconThemeValueForSlot('keys.space'), null);
  skin.isDark = false;
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'), svg('red'));
});
test('lowercase resolves own art before legacy uppercase slot including dark mode', () => {
  const { api, skin } = setup(); skin.isDark = true;
  assert.equal(api.iconThemeValueForSlot('keys.letter.lowercase.a'), svg('blue'));
  skin.previewResources.iconTheme.icons['keys.letter.lowercase.a'] = svg('pink');
  assert.equal(api.iconThemeValueForSlot('keys.letter.lowercase.a'), svg('pink'));
});
test('disabled bundled category uses control default and never global art', () => {
  const { api, skin, chosen } = setup();
  chosen.icons['keys.letter.a'] = svg('green');
  skin.previewResources.iconTheme.disabled_categories = ['letters'];
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'), null);
  chosen.disabledCategories = ['letters'];
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'), null);
});
test('independently imported icon metadata retains usable dark overrides', () => {
  const { api, skin, chosen } = setup(); delete skin.previewResources; skin.isDark = true;
  chosen.icons['keys.letter.a'] = svg('green');
  Object.assign(chosen, api.normalizeIconThemeMetadata({ dark_icons: { 'keys.letter.a': svg('purple') } }));
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'), svg('purple'));
});
test('font roles support native nested and flat maps and bounded sizes', () => {
  const { api, skin } = setup();
  skin.previewResources.fontSet = { fonts: { font: ['one.otf', 'two.ttf'] }, key_alt_font: 'three.otf, four.ttf', sizes: { key_alt_font: 12 }, key_main_font_size: 100 };
  assert.deepEqual(Array.from(api.previewFontNames('font')), ['one.otf', 'two.ttf']);
  assert.deepEqual(Array.from(api.previewFontNames('key_alt_font')), ['three.otf', 'four.ttf']);
  assert.equal(api.previewFontSize('key_alt_font', 10), 12);
  assert.equal(api.previewFontSize('key_main_font', 23), 23);
});
test('font assets resolve persistent archive paths after draft URL replacement', () => {
  const { api, skin } = setup();
  skin.previewResources.fontSet = {};
  skin.previewResources.fontFiles = { 'one.otf': 'fonts/files/one.otf', 'two.otf': './data/fonts/two.otf' };
  skin.themeArchive = { assets: { 'fonts/files/one.otf': 'asset1' } };
  api.state.draftAssetById.set('asset1', { url: 'blob:restored' });
  assert.equal(api.previewFontUrl(skin, 'one.otf'), 'blob:restored');
  assert.equal(api.previewFontUrl(skin, 'two.otf'), './data/fonts/two.otf');
  assert.equal(api.previewFontUrl(skin, 'missing.otf'), null);
  const copy = api.copyThemeCompatibilityState(skin);
  assert.equal(JSON.stringify(copy.previewResources), JSON.stringify(skin.previewResources));
  assert.notEqual(copy.previewResources, skin.previewResources);
});
test('letter skin slots and lowercase surfaces independently fall back by state', () => {
  const host = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/theme-surface-preview.js'), 'utf8'), host);
  const api = host.window.F5aThemeSurfacePreview;
  const fields = { keySurfaceImages: { 'keys.letter.lowercase.a': { normal: 'a.png' }, 'text/1/1': { normal: 'address.png' } }, surfaceImages: { LETTER_LOWERCASE: 'lower.png', LETTER: 'letter.png', KEY: 'key.png', LETTER_LOWERCASE_PRESSED: 'down.png' } };
  const spec = api.resolveKeySpec(fields, { type: 'AlphabetKey', visibleLetter: 'a', keyAddress: 'text/1/1' });
  assert.deepEqual(Array.from(spec.normal, image => image.ref), ['a.png', 'lower.png', 'letter.png', 'key.png']);
  assert.equal(api.selectImages(spec, ref => ref !== 'a.png').normal.ref, 'lower.png');
  assert.equal(api.selectImages(spec, ref => !['a.png', 'lower.png'].includes(ref)).normal.ref, 'letter.png');
  const upper = api.resolveKeySpec(fields, { type: 'AlphabetKey', visibleLetter: 'A', keyAddress: 'text/1/1' });
  assert.equal(upper.normal[0].ref, 'address.png');
});

function bundleLoader(darkIcons = { 'keys.space': svg('blue') }) {
  const entries = new Map([
    ['manifest.json', JSON.stringify({ type: 'tigcitr_theme_bundle', version: 1, name: 'Final', themeEntry: 'theme/theme.json', iconTheme: { name: 'Icons', entry: 'icons/theme.json' }, fontSet: { name: 'Fonts', entry: 'fonts/fontset.json' } })],
    ['theme/theme.json', JSON.stringify({ name: 'Final', version: '2.1', isDark: false })],
    ['icons/theme.json', JSON.stringify({ name: 'Icons', icons: { 'keys.space': svg('red') }, dark_icons: darkIcons })],
    ['fonts/fontset.json', JSON.stringify({ key_main_font: 'main.otf', key_alt_font: 'alt.otf' })],
    ['fonts/files/main.otf', 'main-font'], ['fonts/files/alt.otf', 'alt-font']
  ]);
  class Zip {
    static async loadAsync() {
      return { files: Object.fromEntries([...entries].map(([name, value]) => [name, { name, unsafeOriginalName: name, dir: false,
        _data: { uncompressedSize: Buffer.byteLength(value) }, async: async () => new Blob([value]) }])) };
    }
  }
  const { api } = loadApp({ JSZip: Zip, DraftAssets: { saveThemeResource: async () => {}, save: async () => {} } });
  return { api, load: () => api.decodeThemeFromZipFile({ size: 200, arrayBuffer: async () => new ArrayBuffer(0) }) };
}
test('tgskin importer retains actual icons and exact font roles as preview resources', async () => {
  const { load, api } = bundleLoader();
  const skin = await load();
  assert.equal(skin.previewResources.iconTheme.dark_icons['keys.space'], svg('blue'));
  assert.equal(skin.previewResources.fontSet.key_main_font, 'main.otf');
  assert.equal(skin.previewResources.fontSet.cand_font, undefined);
  assert.equal(skin.previewResources.fontFiles['main.otf'], 'fonts/files/main.otf');
  assert.match(api.previewFontUrl(skin, 'main.otf'), /^blob:/);
});
test('tgskin invalid dark override is rejected before any asset mutation', async () => {
  const { load, api } = bundleLoader({ 'keys.space': 'file:dark.svg' });
  await assert.rejects(load, /深色图标必须是内联 SVG/);
  assert.equal(api.state.draftAssetById.size, 0);
});
