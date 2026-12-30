const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./dom-app-harness.cjs');

const plain = (value) => JSON.parse(JSON.stringify(value));
const base = (extra = {}) => ({ name: 'Skin', version: '2.1', isDark: false, keyTextColor: -1, ...extra });
const extended = () => base({
  keyAltTextColor: null, keyIconColor: 0, altKeyIconColor: 0xff123456,
  accentKeyIconColor: -123, spaceKeyTextColor: null, spaceKeyIconColor: 0x88abcdef,
  backspaceKeyTextColor: -345, backspaceKeyIconColor: 0,
  candidateBarUsesNinePatch: false, floatingCandidatesUseNinePatch: true,
  standaloneBarBackground: true, barUsesSurfaceImage: false,
  boundKeyboardLayout: 'layout-name', boundSoundSet: null, boundIconTheme: 'icons-name', boundFontSet: 'fonts-name',
  futureExtension: { nested: [false, null, 0, '保留'] },
});
const surfaces = () => ({
  surfaceImages: { KEY: 'surfaces/key.9.png', BAR: 'surfaces/bar.png' },
  keySurfaceImages: { BackSpace: { normal: 'surfaces/back.9.png', pressed: 'surfaces/pressed.9.png', preserveArt: true, joinLeft: false, joinRight: true, futureImageFlag: { keep: true } } },
});
function harness(entries = [], opts = {}) {
  const saved = opts.saved || new Map();
  const fixtures = new Map(entries);
  class Zip {
    constructor() { this.files = new Map(); }
    file(path, value) { this.files.set(path, value); return this; }
    async generateAsync() { return this.files; }
    static async loadAsync() {
      return { files: Object.fromEntries([...fixtures].map(([name, data]) => [name, {
        name, unsafeOriginalName: name, dir: name.endsWith('/'), _data: { uncompressedSize: Buffer.byteLength(data) },
        async: async () => new Blob([data]),
      }])) };
    }
  }
  const app = loadApp({ JSZip: Zip, fetch, DraftAssets: {
    save: async (id, blob) => { saved.set(id, blob); },
    saveThemeResource: async (id, blob) => { saved.set(id, blob); },
    load: async (ids) => new Map(ids.filter((id) => saved.has(id)).map((id) => [id, saved.get(id)])),
  }, ...opts });
  const load = () => app.api.decodeThemeFromZipFile({ name: 'skin.zip', size: 100, arrayBuffer: async () => new ArrayBuffer(0) });
  return { ...app, saved, fixtures, load };
}
function surfaceEntries(definition = base(surfaces())) {
  return [
    ['Skin.json', JSON.stringify(definition)], ['surfaces/key.9.png', 'nine-patch-key'],
    ['surfaces/bar.png', 'bar-image'], ['surfaces/back.9.png', 'normal-nine-patch'],
    ['surfaces/pressed.9.png', 'pressed-nine-patch'], ['attachments/future.bin', 'unknown-data'],
  ];
}
function bundleEntries() {
  return [
    ['manifest.json', JSON.stringify({ type: 'tigcitr_theme_bundle', version: 1, name: '双模皮肤',
      themeEntry: 'theme/theme.json', darkThemeEntry: 'theme_dark/theme.json',
      iconTheme: { name: '图标', entry: 'icons/theme.json' },
      fontSet: { name: '字体', entry: 'fonts/config.json', filesDir: 'fonts/files' }, futureManifest: [1, 2] })],
    ['theme/theme.json', JSON.stringify(base({ name: 'Light', surfaceImages: { KEY: 'key.9.png' }, ...extended(), isDark: false }))],
    ['theme_dark/theme.json', JSON.stringify(base({ name: 'Dark', isDark: true, surfaceImages: { KEY: 'key.9.png' }, keyIconColor: null }))],
    ['theme/key.9.png', 'light-art'], ['theme_dark/key.9.png', 'dark-art'],
    ['icons/theme.json', JSON.stringify({ name: '图标', version: 1, icons: { space: 'ic_space_bar' }, key_icon_scale: 1.25 })],
    ['fonts/config.json', JSON.stringify({ fonts: { key: ['font.ttf'] }, sizes: { key: 18 } })],
    ['fonts/files/font.ttf', 'original-font-bytes'], ['extras/license.txt', 'keep this too'],
  ];
}

test('扩展颜色、显式null/false和未知字段穿过JSON、历史、复制与导出定义', () => {
  const { api, doc } = harness();
  const input = extended();
  const theme = api.addImportedThemeEntry(api.normalizeImportedThemePayload(input));
  const serialized = plain(api.serializeCurrentTheme());
  assert.equal(serialized.colors.keyAltTextColor, null);
  assert.equal(serialized.colors.keyIconColor, 0);
  assert.equal(serialized.colors.altKeyIconColor, input.altKeyIconColor | 0);
  assert.equal(serialized.barUsesSurfaceImage, false);
  assert.deepEqual(serialized.futureExtension, input.futureExtension);
  const snapshot = api.currentHistorySnapshot();
  doc.getElementById('theme-json').value = JSON.stringify({ ...serialized, candidateBarUsesNinePatch: true, futureExtension: { changed: true }, colors: { ...serialized.colors, backspaceKeyTextColor: -987 } });
  api.applyThemeJsonEditorInput();
  assert.equal(theme.colors.backspaceKeyTextColor, -987);
  assert.deepEqual(plain(theme.themeFields.futureExtension), { changed: true });
  api.restoreSnapshot(snapshot);
  const restored = api.state.themeCatalog.find((item) => item.id === theme.id);
  assert.deepEqual(plain(api.buildAppThemeDefinition(restored)).futureExtension, input.futureExtension);
  assert.equal(api.buildAppThemeDefinition(restored).candidateBarUsesNinePatch, false);
  api.initThemeTab();
  doc.getElementById('theme-create-from-current').click();
  const copied = api.state.themeCatalog.find((item) => item.id === api.state.selectedThemeId);
  assert.notEqual(copied.id, theme.id);
  assert.deepEqual(plain(copied.themeFields), plain(restored.themeFields));
  assert.deepEqual(plain(copied.colors), plain(restored.colors));
  const absent = api.normalizeImportedThemePayload(base());
  assert.equal(Object.hasOwn(absent.colors, 'keyIconColor'), false, '缺失颜色不能改成显式null');
  assert.equal(Object.hasOwn(absent.themeFields, 'barUsesSurfaceImage'), false);
  const collision = api.normalizeImportedThemePayload({ name: 'Actual', colors: { name: 'nested-future-name', version: '1.0' } });
  assert.equal(api.buildAppThemeDefinition(collision).name, 'Actual');
  assert.equal(api.buildAppThemeDefinition(collision).version, '2.1');
  assert.throws(() => api.normalizeImportedThemePayload(base({ barUsesSurfaceImage: 'false' })), /必须是布尔/);
});

test('扩展控件支持继承、透明颜色、false且旧绑定入口退役但JSON保留', () => {
  const { api, doc } = harness();
  const theme = api.addImportedThemeEntry(api.normalizeImportedThemePayload(extended()));
  const root = doc.getElementById('theme-extended-colors');
  assert.equal(root.querySelectorAll('.theme-color-row').length, 8);
  const row = root.querySelectorAll('.theme-color-row').find((node) => node.dataset.optionalColor === 'keyIconColor');
  const input = row.querySelector('.theme-color-input');
  input.value = '#00112233'; input.dispatch('change');
  assert.equal(theme.colors.keyIconColor, 0x00112233);
  const inherit = row.querySelector('.theme-color-inherit');
  inherit.checked = true; inherit.dispatch('change');
  assert.equal(theme.colors.keyIconColor, null);
  const fields = doc.getElementById('theme-extension-fields');
  const flag = fields.querySelectorAll('[data-theme-flag]').find((node) => node.dataset.themeFlag === 'standaloneBarBackground');
  flag.checked = false; flag.dispatch('change');
  assert.equal(theme.themeFields.standaloneBarBackground, false);
  assert.equal(fields.querySelectorAll('[data-theme-binding]').length, 0);
  assert.equal(theme.themeFields.boundKeyboardLayout, extended().boundKeyboardLayout);
});

test('仅贴图主题ZIP保留点九原始字节、逐键状态和未知附件', async () => {
  const h = harness(surfaceEntries(base({ ...extended(), ...surfaces() })));
  const theme = h.api.addImportedThemeEntry(await h.load());
  theme.colors.keyIconColor = -678;
  const files = await h.api.buildThemeZipBlob(theme);
  const definition = JSON.parse(files.get('Skin.json'));
  assert.equal(definition.keyIconColor, -678);
  assert.deepEqual(definition.keySurfaceImages, surfaces().keySurfaceImages);
  assert.equal(await files.get('surfaces/key.9.png').text(), 'nine-patch-key');
  assert.equal(await files.get('surfaces/pressed.9.png').text(), 'pressed-nine-patch');
  assert.equal(await files.get('attachments/future.bin').text(), 'unknown-data');
  h.api.state.draftAssetById.delete(theme.themeArchive.assets['surfaces/key.9.png']);
  await assert.rejects(h.api.buildThemeZipBlob(theme), /资源缺失/);
});

test('旧式包装目录ZIP导出把贴图与背景引用规范为实际ZIP根路径，不移动资源', async () => {
  const definition = base({ ...surfaces(), backgroundImage: {
    srcFilePath: 'background/source.png', croppedFilePath: 'background/crop.png', cropRect: null, cropRotation: 0,
  } });
  const entries = [...surfaceEntries(definition), ['background/source.png', 'source bytes'], ['background/crop.png', 'cropped bytes']]
    .map(([path, data]) => ['wrapper/' + path, data]);
  const h = harness(entries);
  const theme = h.api.addImportedThemeEntry(await h.load());
  const originalFields = plain(theme.themeFields);
  const files = await h.api.buildThemeZipBlob(theme);
  const output = JSON.parse(files.get('wrapper/Skin.json'));
  assert.equal(output.surfaceImages.KEY, 'wrapper/surfaces/key.9.png');
  assert.equal(output.surfaceImages.BAR, 'wrapper/surfaces/bar.png');
  assert.equal(output.keySurfaceImages.BackSpace.normal, 'wrapper/surfaces/back.9.png');
  assert.equal(output.keySurfaceImages.BackSpace.pressed, 'wrapper/surfaces/pressed.9.png');
  assert.equal(output.backgroundImage.srcFilePath, 'wrapper/background/source.png');
  assert.equal(output.backgroundImage.croppedFilePath, 'wrapper/background/crop.png');
  for (const ref of [...Object.values(output.surfaceImages), ...Object.values(output.keySurfaceImages).flatMap((images) => [images.normal, images.pressed].filter(Boolean)), output.backgroundImage.srcFilePath, output.backgroundImage.croppedFilePath]) {
    assert.ok(files.has(ref), 'Android resolves single-theme resources from ZIP root: ' + ref);
  }
  for (const [path, data] of entries.filter(([path]) => !path.endsWith('.json'))) {
    assert.equal(await files.get(path).text(), data, '资源原路径与字节应保留');
  }
  assert.deepEqual(plain(theme.themeFields), originalFields, '导出规范化不能修改正在编辑的文档');
  h.fixtures.set('wrapper/Skin.json', files.get('wrapper/Skin.json'));
  const second = h.api.addImportedThemeEntry(await h.load());
  const twice = JSON.parse((await h.api.buildThemeZipBlob(second)).get('wrapper/Skin.json'));
  assert.deepEqual(twice.surfaceImages, output.surfaceImages, '再次导入导出不能重复添加wrapper');
  assert.deepEqual(twice.backgroundImage, output.backgroundImage);
});

test('重做裁剪避让同名贴图、附件与其他配色，集合包仍写定义目录相对引用', async () => {
  class Image { constructor() { this.naturalWidth = 4; this.naturalHeight = 3; } set src(_) { this.onload(); } }
  const background = { srcFilePath: 'source.jpg', croppedFilePath: 'art.jpg', cropRect: null, cropRotation: 0 };
  const single = [
    ['Skin.json', JSON.stringify(base({ surfaceImages: { KEY: 'art.png' }, backgroundImage: background }))],
    ['source.jpg', 'source'], ['art.jpg', 'old crop'], ['art.png', 'surface'],
    ['art.generated-1.png', 'attachment'], ['other/art.generated-2.png', 'other resource'],
  ];
  const bundle = bundleEntries().map(([path, data]) => path === 'theme/theme.json' || path === 'theme_dark/theme.json'
    ? [path, JSON.stringify({ ...JSON.parse(data), backgroundImage: background })] : [path, data]);
  for (const directory of ['theme', 'theme_dark']) for (const [path, data] of single.slice(1)) bundle.push([directory + '/' + path, directory + ':' + data]);
  for (const entries of [single, bundle]) {
    const h = harness(entries, { Image });
    const decoded = await h.load();
    const variants = decoded.bundleThemes || [decoded];
    for (const variant of variants) variant.backgroundImageObject.cropRotation = 90;
    h.doc.createElement = () => ({ getContext: () => ({ translate() {}, rotate() {}, drawImage() {} }),
      toBlob: (done, type) => done(new Blob(['new-crop'], { type })) });
    const files = await h.api.buildThemeZipBlob(decoded);
    for (const [path, data] of entries.filter(([path]) => !path.endsWith('.json'))) {
      assert.equal(await files.get(path).text(), data, 'generated crop overwrote retained resource: ' + path);
    }
    const generated = new Set();
    for (const variant of variants) {
      const definitionPath = variant.themeArchive.definitionPath;
      const output = JSON.parse(files.get(definitionPath));
      const prefix = variant.themeArchive.manifest ? definitionPath.slice(0, definitionPath.lastIndexOf('/') + 1) : '';
      const cropPath = prefix + output.backgroundImage.croppedFilePath;
      assert.equal(await files.get(cropPath).text(), 'new-crop');
      assert.ok(!new Map(entries).has(cropPath));
      assert.ok(!generated.has(output.backgroundImage.croppedFilePath), 'native basename background resolver must stay unambiguous');
      generated.add(output.backgroundImage.croppedFilePath);
      assert.equal(output.backgroundImage.srcFilePath, 'source.jpg');
      assert.deepEqual(output.surfaceImages, plain(variant.themeFields.surfaceImages));
      assert.equal(variant.backgroundImageObject.croppedFilePath, 'art.jpg');
    }
  }
});

test('无剪裁变更的背景ZIP原图与裁剪图都原样保留', async () => {
  const h = harness([
    ['Skin.json', JSON.stringify(base({ backgroundImage: { srcFilePath: 'source.png', croppedFilePath: 'crop.png', cropRect: null, cropRotation: 0, customBackground: { original: true } } }))],
    ['source.png', 'source bytes'], ['crop.png', 'different cropped bytes'],
  ]);
  const theme = h.api.addImportedThemeEntry(await h.load());
  theme.backgroundImageObject.brightness = 27;
  const files = await h.api.buildThemeZipBlob(theme);
  assert.equal(await files.get('crop.png').text(), 'different cropped bytes');
  assert.equal(await files.get('source.png').text(), 'source bytes');
  assert.deepEqual(JSON.parse(files.get('Skin.json')).backgroundImage.customBackground, { original: true });
});

test('IndexedDB资源ID随历史与浏览器草稿保留并恢复完整ZIP', async () => {
  const h = harness(surfaceEntries());
  const theme = h.api.addImportedThemeEntry(await h.load());
  h.api.commitHistorySnapshot();
  const ids = Object.values(theme.themeArchive.assets);
  assert.ok(ids.every((id) => h.api.collectRetainedDraftAssetIds().includes(id)));
  h.api.saveDraftNow();
  const snapshot = h.api.currentHistorySnapshot();
  assert.ok(!snapshot.includes('blob:'), '快照不能依赖失效的blob URL');
  const fresh = harness([], { saved: h.saved });
  for (const [key, value] of h.storage) fresh.storage.set(key, value);
  assert.equal(await fresh.api.restoreDraftFromStorage(), true);
  const restored = fresh.api.state.themeCatalog.find((item) => item.id === theme.id);
  const files = await fresh.api.buildThemeZipBlob(restored);
  assert.equal(await files.get('surfaces/key.9.png').text(), 'nine-patch-key');
  h.api.state.themeCatalog = h.api.state.themeCatalog.filter((item) => item.id !== theme.id);
  h.api.commitHistorySnapshot();
  assert.ok(ids.every((id) => h.api.collectRetainedDraftAssetIds().includes(id)), '撤销历史仍引用资源');
});

test('双模集合包两种配色分别编辑后保留manifest、字体、图标和附件字节', async () => {
  const entries = bundleEntries();
  const h = harness(entries);
  const decoded = await h.load();
  assert.equal(decoded.bundleThemes.length, 2);
  h.api.addImportedThemeEntry(decoded);
  const familyId = decoded.bundleThemes[0].themeArchive.id;
  const themes = h.api.state.themeCatalog.filter((item) => item.themeArchive?.id === familyId);
  assert.equal(themes.length, 2, '只计算此次导入的家族；新内置包也合法携带manifest');
  themes.find((item) => !item.isDark).colors.keyIconColor = -200;
  themes.find((item) => item.isDark).colors.keyIconColor = -300;
  const files = await h.api.buildThemeZipBlob(themes[1]);
  assert.equal(JSON.parse(files.get('theme/theme.json')).keyIconColor, -200);
  assert.equal(JSON.parse(files.get('theme_dark/theme.json')).keyIconColor, -300);
  const manifest = JSON.parse(files.get('manifest.json'));
  const originalManifest = JSON.parse(new Map(entries).get('manifest.json'));
  assert.deepEqual(manifest.futureManifest, originalManifest.futureManifest);
  assert.equal(manifest.themeEntry, originalManifest.themeEntry);
  assert.equal(manifest.darkThemeEntry, originalManifest.darkThemeEntry);
  assert.equal(manifest.iconTheme.entry, 'web_resources/icons/theme.json');
  assert.equal(manifest.fontSet.entry, 'web_resources/fonts/fontset.json');
  assert.deepEqual(JSON.parse(files.get(manifest.iconTheme.entry)).icons, { space: 'ic_space_bar' });
  assert.deepEqual(JSON.parse(files.get(manifest.fontSet.entry)), { fonts: { key: ['font.ttf'] }, sizes: { key: 18 } });
  assert.equal(await files.get(manifest.fontSet.filesDir + '/font.ttf').text(), 'original-font-bytes');
  for (const path of ['icons/theme.json', 'fonts/config.json', 'fonts/files/font.ttf', 'extras/license.txt', 'theme/key.9.png', 'theme_dark/key.9.png']) {
    assert.equal(await files.get(path).text(), new Map(entries).get(path), '原组件及未知附件字节不得被有效组件覆盖：' + path);
  }
  const beforeCopy = new Set(h.api.state.themeCatalog.map(item => item.id));
  h.api.initThemeTab();
  h.doc.getElementById('theme-create-from-current').click();
  const copies = h.api.state.themeCatalog.filter((item) => !beforeCopy.has(item.id));
  assert.equal(copies.length, 2, '复制集合包必须复制两种当前配色');
  assert.equal(copies.find((item) => item.isDark).colors.keyIconColor, -300);
});

test('双模任一资源缺失或不支持的组件会整包失败且不新增草稿资源', async () => {
  const cases = [
    (entries) => entries.filter(([path]) => path !== 'theme_dark/key.9.png'),
    (entries) => entries.map(([path, value]) => path === 'manifest.json' ? [path, JSON.stringify({ ...JSON.parse(value), layout: { name: 'x', entry: 'x.json' } })] : [path, value]),
    (entries) => entries.map(([path, value]) => path === 'icons/theme.json' ? [path, JSON.stringify({ icons: { space: 'file:icon.png' } })] : [path, value]),
    (entries) => entries.map(([path, value]) => path === 'fonts/config.json' ? [path, JSON.stringify({ faces: [{}] })] : [path, value]),
    (entries) => entries.filter(([path]) => path !== 'fonts/files/font.ttf'),
    (entries) => entries.map(([path, value]) => path === 'fonts/config.json' ? [path, JSON.stringify({ sizes: { key: [18] } })] : [path, value]),
    (entries) => entries.map(([path, value]) => path === 'manifest.json' ? [path, JSON.stringify({ ...JSON.parse(value), iconTheme: { entry: 'icons/theme.json' } })] : [path, value]),
  ];
  for (const mutate of cases) {
    const h = harness(mutate(bundleEntries()));
    const before = h.api.currentHistorySnapshot();
    await assert.rejects(h.load(), /缺少|不支持|格式无效|声明无效/);
    assert.equal(h.api.currentHistorySnapshot(), before);
    assert.equal(h.api.state.draftAssetById.size, 0);
  }
});

test('资源路径穿越、歧义、JSON假图片以及恶意目录载荷全部拒绝', async () => {
  for (const entries of [
    [...surfaceEntries(), ['../escape.bin', 'x']],
    [['Skin.json', JSON.stringify(base({ surfaceImages: { KEY: '../outside.png' } }))]],
    [['Skin.json', JSON.stringify(base({ surfaceImages: { KEY: 'Skin.json' } }))]],
    [...surfaceEntries(), ['bad/../folder/', 'directory payload']],
    [['wrapper/Skin.json', JSON.stringify(base({ surfaceImages: { KEY: 'image.png' } }))], ['image.png', 'root'], ['wrapper/image.png', 'local']],
  ]) await assert.rejects(harness(entries).load(), /无效路径|不能引用 JSON|歧义/);
  await assert.rejects(harness([...surfaceEntries(), ...Array.from({ length: 513 }, (_, index) => ['dir' + index + '/', ''])]).load(), /数量超限/);
});

test('手机纯色保存携带扩展字段，集合包不发送到只支持单主题的接口', async () => {
  const requests = [];
  const h = harness([], { imeApiBase: 'http://ime.test', fetch: async (url, request) => {
    requests.push({ url, request });
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ ok: true }) };
  } });
  h.api.addImportedThemeEntry(h.api.normalizeImportedThemePayload(extended()));
  await h.api.saveThemeToIme();
  const payload = JSON.parse(requests[0].request.body).theme;
  assert.equal(payload.barUsesSurfaceImage, false);
  assert.deepEqual(payload.futureExtension, extended().futureExtension);
  const bundle = harness(bundleEntries());
  h.api.addImportedThemeEntry(await bundle.load());
  const before = requests.length;
  await assert.rejects(h.api.saveThemeToIme(), /仅支持单主题 ZIP/);
  assert.equal(requests.length, before);
});

test('手机简略列表遗漏新字段时仍加载完整包，保留独立候选色和全部贴图再保存', async () => {
  const definition = base({ ...extended(), ...surfaces(), candidateTextColor: -112233, popupTextColor: -332211 });
  const requests = [];
  const metadata = { name: 'Skin', builtin: false, isDark: false, keyTextColor: -1, altKeyTextColor: -2,
    barColor: -3, accentKeyBackgroundColor: -4, accentKeyTextColor: -5, candidateTextColor: -112233 };
  const h = harness(surfaceEntries(definition), { imeApiBase: 'http://ime.test', fetch: async (url, request) => {
    if (String(url).startsWith('blob:')) return fetch(url);
    requests.push({ url, request });
    if (String(url).includes('/package') && (!request.method || request.method === 'GET')) return { ok: true, blob: async () => new Blob(['ZIP']) };
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ themes: [metadata], activeThemeName: 'Skin' }) };
  } });
  await h.api.loadThemeFromIme();
  const loaded = h.api.state.themeCatalog.find((item) => item.name === 'Skin');
  assert.equal(loaded.colors.keyIconColor, 0);
  assert.equal(loaded.colors.candidateTextColor, -112233, '列表无version不能让旧版迁移结果覆盖完整包');
  assert.equal(loaded.colors.popupTextColor, -332211);
  assert.deepEqual(plain(loaded.themeFields.surfaceImages), surfaces().surfaceImages);
  await h.api.saveThemeToIme();
  const put = requests.find((entry) => entry.request.method === 'PUT');
  assert.ok(put.url.includes('/theme/package'));
  assert.equal(await put.request.body.get('surfaces/key.9.png').text(), 'nine-patch-key');
  assert.equal(JSON.parse(put.request.body.get('Skin.json')).keyIconColor, 0);
});

for (const kind of ['JSON', 'ZIP']) {
  for (const failure of ['network', 'http']) {
    test('手机' + kind + ' PUT ' + failure + '失败保留编辑内容、选中主题和已修改状态并显示错误', async () => {
      const requests = [];
      const detail = failure === 'network' ? 'NetworkError: connection interrupted' : '503 Service Unavailable：手机暂时无法保存';
      const h = harness(kind === 'ZIP' ? surfaceEntries(base({ ...extended(), ...surfaces() })) : [], {
        imeApiBase: 'http://ime.test',
        fetch: async (url, request) => {
          if (String(url).startsWith('blob:')) return fetch(url);
          requests.push({ url, request });
          if (failure === 'network') throw new TypeError(detail);
          return { ok: false, status: 503, statusText: 'Service Unavailable',
            text: async () => JSON.stringify({ error: '手机暂时无法保存' }) };
        },
      });
      const theme = h.api.addImportedThemeEntry(kind === 'ZIP' ? await h.load() : h.api.normalizeImportedThemePayload(extended()));
      theme.imeOriginalName = theme.name;
      h.api.state.initialThemeCatalogSignature = h.api.themeCatalogSignature();
      const baseline = h.api.state.initialThemeCatalogSignature;
      h.api.commitHistorySnapshot();
      const editor = h.doc.getElementById('theme-json');
      const serialized = plain(h.api.serializeCurrentTheme());
      editor.value = JSON.stringify({ ...serialized, name: 'Edited Skin', candidateBarUsesNinePatch: true,
        colors: { ...serialized.colors, keyIconColor: -987654 }, futureExtension: { edited: true, retain: [0, false, null] } });
      h.api.applyThemeJsonEditorInput();
      h.api.commitHistorySnapshot();
      h.api.saveDraftNow();
      h.api.setupImeBridgeActions();
      assert.notEqual(h.api.themeCatalogSignature(), baseline, '前置条件：真实编辑应标记为已修改');
      const before = {
        snapshot: h.api.currentHistorySnapshot(), catalog: plain(h.api.state.themeCatalog),
        signature: h.api.themeCatalogSignature(), selected: h.api.state.selectedThemeId, text: editor.value,
        draft: h.storage.get('f5a-editor-draft-v1'),
        undoDisabled: h.doc.getElementById('top-undo').disabled, redoDisabled: h.doc.getElementById('top-redo').disabled,
      };
      const save = h.doc.getElementById('theme-ime-save');
      assert.equal(save.disabled, false);
      assert.equal(save.handlers.click.length, 1);
      // Invoke the actual button listener: it owns user-visible failure reporting.
      await save.handlers.click[0]({ target: save });
      assert.equal(requests.length, 1, '失败后不得继续删除旧名或保存其他设置');
      const put = requests[0];
      assert.equal(put.request.method, 'PUT');
      assert.equal(new URL(put.url).pathname, kind === 'ZIP' ? '/api/v1/theme/package' : '/api/v1/theme');
      const sent = kind === 'ZIP' ? JSON.parse(put.request.body.get('Skin.json')) : JSON.parse(put.request.body).theme;
      assert.equal(sent.name, 'Edited Skin');
      assert.equal(sent.keyIconColor, -987654, '必须实际尝试保存最新编辑');
      if (kind === 'ZIP') assert.equal(await put.request.body.get('surfaces/key.9.png').text(), 'nine-patch-key');
      assert.equal(h.api.currentHistorySnapshot(), before.snapshot);
      assert.deepEqual(plain(h.api.state.themeCatalog), before.catalog);
      assert.equal(h.api.state.selectedThemeId, before.selected);
      assert.equal(editor.value, before.text);
      assert.equal(h.api.themeCatalogSignature(), before.signature);
      assert.equal(h.api.state.initialThemeCatalogSignature, baseline, '失败不能重置修改基线');
      assert.notEqual(h.api.themeCatalogSignature(), h.api.state.initialThemeCatalogSignature, '失败后仍为已修改');
      assert.equal(theme.imeOriginalName, 'Skin', '重命名保存失败不能假定新名称已写入手机');
      assert.equal(h.storage.get('f5a-editor-draft-v1'), before.draft);
      assert.equal(h.doc.getElementById('top-undo').disabled, before.undoDisabled);
      assert.equal(h.doc.getElementById('top-redo').disabled, before.redoDisabled);
      for (const id of ['theme-editor-status', 'theme-qr-meta']) {
        const status = h.doc.getElementById(id);
        assert.equal(status.textContent, '保存失败：' + detail);
        assert.equal(status.classList.contains('err'), true);
        assert.equal(status.classList.contains('ok'), false);
      }
    });
  }
}

test('手机完整包读取失败保持旧主题库，草稿资源写入失败不能显示保存成功', async () => {
  const h = harness([], { imeApiBase: 'http://ime.test', fetch: async (url) => {
    if (String(url).includes('/package')) throw new Error('package unavailable');
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ themes: [base()] }) };
  } });
  const before = h.api.currentHistorySnapshot();
  await assert.rejects(h.api.loadThemeFromIme(), /读取主题.*资源失败/);
  assert.equal(h.api.currentHistorySnapshot(), before);
  const failing = harness(surfaceEntries(), { DraftAssets: { saveThemeResource: async () => { throw new Error('QuotaExceededError'); } } });
  failing.api.addImportedThemeEntry(await failing.load());
  await new Promise(setImmediate);
  failing.api.saveDraftNow();
  assert.match(failing.doc.getElementById('draft-save-status').textContent, /草稿未保存.*QuotaExceededError/);
});

test('批量主题导入逐包报告失败，不能只读取所选文件中的第一个', async () => {
  const h = harness(surfaceEntries());
  h.api.initThemeTab();
  const input = h.doc.getElementById('theme-import-file');
  input.files = [
    { name: 'first.zip', size: 100, arrayBuffer: async () => new ArrayBuffer(0) },
    { name: 'bad.zip', size: 100, arrayBuffer: async () => { throw new Error('broken archive'); } },
    { name: 'second.tgskin', size: 100, arrayBuffer: async () => new ArrayBuffer(0) },
  ];
  await input.handlers.change[0]({ target: input });
  assert.equal(h.api.state.themeCatalog.filter((item) => !item.builtin).length, 2);
  assert.match(h.doc.getElementById('theme-qr-meta').textContent, /已导入 2 个文件.*失败 1 个.*broken archive/);
});
