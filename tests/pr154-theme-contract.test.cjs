const { test } = require('node:test');
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const vm = require('node:vm');
const { loadApp, ROOT } = require('./dom-app-harness.cjs');
const plain = x => JSON.parse(JSON.stringify(x));
const svg = color => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}" d="M1 1h20v20H1z"/></svg>`;
const expose = ['effectiveThemeResource', 'globalThemeResource', 'setThemeResourceBinding', 'renderThemeResourceControls', 'validateFontSetProfile', 'showIconSlotDialog', 'applyIconSlotChange', 'bindPreviewFonts', 'setToolbarSurfaceImage', 'themeHasChanges'];
const app = opts => loadApp({ expose, ...opts });

test('PR154 图标和字体整体选择、不逐槽补齐，解除采用最新global且家族同步', () => {
  const { api } = app(); const s = api.state;
  const source = api.addImportedThemeEntry(api.normalizeImportedThemePayload({ name: 'Contract', version: '2.1' }));
  const icon = { id: 'bound-icons', name: 'bound', icons: { 'keys.letter.a': svg('red') }, disabledCategories: ['letters'] };
  const global = { id: 'global-icons', name: 'global', icons: { 'keys.backspace': svg('blue'), 'keys.letter.a': svg('green') } };
  s.iconThemeCatalog.unshift(icon, global); s.globalIconThemeId = global.id;
  const font = { id: 'bound-font', name: 'font', profile: { key_main_font: 'main.otf' }, files: {} };
  s.fontSetCatalog.unshift(font); source.themeArchive = { id: 'family', manifest: { name: 'family' } };
  const dark = { ...source, id: 'dark-contract', isDark: true }; s.themeCatalog.push(dark);
  api.setThemeResourceBinding('icons', icon.id); api.setThemeResourceBinding('fonts', font.id);
  assert.equal(api.effectiveThemeResource('icons'), icon);
  assert.equal(api.effectiveThemeResource('icons').icons['keys.backspace'], undefined);
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'), null);
  assert.deepEqual(Array.from(api.previewFontNames('key_alt_font')), []);
  s.globalIconThemeId = 'builtin-default'; s.globalFontSetId = 'font-default';
  assert.equal(api.effectiveThemeResource('icons'), icon); assert.equal(api.effectiveThemeResource('fonts'), font);
  api.setThemeResourceBinding('icons', null); api.setThemeResourceBinding('fonts', null);
  assert.equal(dark.resourceBindings.icons, null); assert.equal(api.effectiveThemeResource('icons').id, 'builtin-default');
  s.globalIconThemeId = global.id; assert.equal(api.effectiveThemeResource('icons'), global);
  assert.equal(api.effectiveThemeResource('fonts').id, 'font-default');
});

test('PR154 52字母可视目录和真实弹窗基础/深色存储、改基础清旧覆盖', () => {
  const { api, doc } = app(); const s = api.state;
  const theme = { id: 'test-icon', name: 'test', builtin: false, icons: {} }; s.iconThemeCatalog.unshift(theme); s.selectedIconThemeId = theme.id;
  const letters = api.iconThemeSlotsAll.filter(x => x.startsWith('keys.letter.'));
  assert.equal(letters.length, 52); api.renderIconThemeSlots();
  assert.ok(doc.getElementById('icon-theme-slots').innerHTML.includes('keys.letter.lowercase.a'));
  const dialog = doc.getElementById('icon-slot-dialog'); dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; };
  const slot = 'keys.letter.lowercase.a'; api.showIconSlotDialog(slot); assert.equal(dialog.open, true);
  api.applyIconSlotChange(svg('red')); api.showIconSlotDialog(slot, 'dark'); api.applyIconSlotChange(svg('blue'));
  assert.equal(theme.iconThemeExtra.dark_icons[slot], svg('blue'));
  api.showIconSlotDialog(slot); api.applyIconSlotChange(svg('red')); assert.equal(theme.iconThemeExtra.dark_icons[slot], svg('blue'));
  api.showIconSlotDialog(slot); api.applyIconSlotChange(svg('green')); assert.equal(theme.iconThemeExtra.dark_icons[slot], undefined);
  assert.equal(theme.icons[slot], svg('green')); assert.equal(theme.icons['keys.letter.a'], undefined);
});

test('PR154 未保存签名包含两类绑定、global和字体目录；历史可恢复', () => {
  const { api } = app(); const s = api.state; const original = api.currentHistorySnapshot();
  for (const change of [() => api.setThemeResourceBinding('fonts', null), () => { s.globalIconThemeId = 'app-icon-水彩'; }, () => { s.globalFontSetId = 'builtin-font-test'; }, () => { s.fontSetCatalog[0].profile = { sizes: { key_main_font: 20 } }; }]) {
    api.restoreSnapshot(original); const baseline = api.themeCatalogSignature(); change(); assert.notEqual(api.themeCatalogSignature(), baseline);
    const changed = api.currentHistorySnapshot(); api.restoreSnapshot(original); api.restoreSnapshot(changed); assert.notEqual(api.themeCatalogSignature(), baseline);
  }
});

test('PR154 字体角色schema拒绝非有限字号/非字符串引用且保留未知range', () => {
  const { api, doc } = app(); const valid = { fonts: { key_main_font: ['one.otf'] }, sizes: { key_main_font: 8, key_alt_font: '72' }, font_faces: [{ range: 'U+0000-10FFFF', future: { keep: 1 } }], range: { unknown: true } };
  assert.equal(api.validateFontSetProfile(valid), valid);
  for (const bad of [{ fonts: [] }, { fonts: { key: [2] } }, { key_main_font: {} }, { sizes: { key: 7 } }, { key_main_font_size: Infinity }, { sizes: { key: [18] } }, { sizes: { key: null } }]) assert.throws(() => api.validateFontSetProfile(bad));
  api.initThemeTab(); const custom = { id: 'custom-font-contract', name: 'editable', builtin: false, profile: {}, files: {} }; api.state.fontSetCatalog.unshift(custom);
  doc.getElementById('theme-fontset-manage').value = custom.id; doc.getElementById('theme-fontset-json').value = JSON.stringify(valid); doc.getElementById('theme-fontset-apply').click();
  assert.deepEqual(plain(custom.profile), valid); const before = JSON.stringify(custom.profile);
  doc.getElementById('theme-fontset-json').value = '{"sizes":{"key_main_font":1000}}'; doc.getElementById('theme-fontset-apply').click(); assert.equal(JSON.stringify(custom.profile), before);
});

test('PR154 无id包字体异步完成不能覆盖新主题或新有效集合', async () => {
  const { api } = app(); const s = api.state; const theme = s.themeCatalog[0]; delete theme.resourceBindings;
  theme.previewResources = { fontSet: { sizes: { key_main_font: 22 } }, fontFiles: {} }; s.selectedThemeId = theme.id;
  let applied = 0; const root = { isConnected: true, querySelectorAll() { applied++; return []; } };
  const first = api.bindPreviewFonts(root); s.selectedThemeId = s.themeCatalog[1].id; await first; assert.equal(applied, 0);
  s.selectedThemeId = theme.id; const second = api.bindPreviewFonts(root); theme.previewResources.fontSet.sizes.key_main_font = 25; await second; assert.equal(applied, 0);
});

test('PR154 组件三选仅进对应目录不自动切换，导入资源可编辑', () => {
  for (const components of ['both', 'appearance', 'icons']) {
    const { api } = app(); const s = api.state; const selected = s.selectedThemeId, global = s.globalIconThemeId;
    const before = [s.themeCatalog.length, s.iconThemeCatalog.length, s.fontSetCatalog.length];
    const source = api.normalizeImportedThemePayload({ name: 'Components', version: '2.1' });
    source.previewResources = { iconTheme: { name: 'Components', icons: { 'keys.space': svg('red') } }, fontSet: { key_main_font: 'main.otf' }, fontFiles: {} };
    api.addImportedThemeEntry(source, 'test', { components, select: false });
    assert.equal(s.selectedThemeId, selected); assert.equal(s.globalIconThemeId, global);
    assert.equal(s.themeCatalog.length, before[0] + (components === 'icons' ? 0 : 1));
    assert.equal(s.iconThemeCatalog.length, before[1] + (components === 'appearance' ? 0 : 1));
    assert.equal(s.fontSetCatalog.length, before[2] + (components === 'icons' ? 0 : 1));
    if (components !== 'appearance') { s.selectedIconThemeId = s.iconThemeCatalog[0].id; assert.equal(api.isCurrentIconThemeEditable(), true); s.iconThemeCatalog[0].icons['keys.space'] = svg('green'); }
  }
});

test('PR154 真实45e六主题旧草稿保留custom和已修改builtin，补新builtin', async () => {
  const host = {}; host.globalThis = host;
  vm.runInNewContext(cp.execFileSync('git', ['-C', ROOT, 'show', '45e790be:js/builtin-presets.js'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }), host);
  const old = host.F5A_BUILTIN_PRESETS.themes; assert.equal(old.length, 6);
  const { api, storage } = app({ DraftAssets: { load: async () => new Map() } });
  const snap = plain(JSON.parse(api.currentHistorySnapshot()));
  snap.themes = old.map(t => ({ id: 'app-' + t.name, name: t.name, builtin: true, colors: t.colors, isDark: !!t.isDark, themeFields: {} }));
  snap.themes[0].colors.keyTextColor = -123456; snap.themes.push({ ...plain(snap.themes[0]), id: 'old-custom', builtin: false, name: 'old-custom', themeFields: { future: { keep: true } } });
  snap.layout = { text: { default: [[{ type: 'AlphabetKey', main: 'q' }]] } }; snap.selectedThemeId = 'old-custom';
  storage.set('f5a-editor-draft-v1', JSON.stringify(snap)); assert.equal(await api.restoreDraftFromStorage(), true);
  assert.equal(api.state.themeCatalog.find(t => t.id === snap.themes[0].id).colors.keyTextColor, -123456);
  assert.deepEqual(plain(api.state.themeCatalog.find(t => t.id === 'old-custom').themeFields.future), { keep: true });
  assert.ok(api.state.themeCatalog.find(t => t.id === 'app-水彩')?.themeArchive?.manifest);
  assert.ok(api.state.themeCatalog.find(t => t.id === 'app-普蓝·深色'));
  assert.equal(api.state.selectedThemeId, 'old-custom');
});

test('PR154 工具栏PNG边界和写入BAR；失败不修改文档', async () => {
  class Image { constructor() { this.naturalWidth = 1; this.naturalHeight = 1; } set src(_) { this.onload(); } }
  const { api, doc } = app({ Image, DraftAssets: { saveThemeResource: async () => {}, save: async () => {} } }); const theme = api.addImportedThemeEntry(api.normalizeImportedThemePayload({ name: 'BAR', version: '2.1' }));
  const png = (width, height, size = 24, name = 'bar.9.png') => { const bytes = new Uint8Array(size); bytes.set([137,80,78,71,13,10,26,10]); const view = new DataView(bytes.buffer); view.setUint32(16, width); view.setUint32(20, height); return new File([bytes], name, { type: 'image/png' }); };
  for (const file of [png(2049, 1), png(1, 0), png(1, 1, 16 * 1024 * 1024 + 1), new File(['bad'], 'x.png'), png(1,1,24,'x.jpg')]) {
    const before = api.currentHistorySnapshot(); await assert.rejects(api.setToolbarSurfaceImage(file, theme)); assert.equal(api.currentHistorySnapshot(), before);
  }
  await api.setToolbarSurfaceImage(png(2048, 2048), theme); assert.equal(theme.themeFields.barUsesSurfaceImage, true); assert.match(theme.themeFields.surfaceImages.BAR, /\.9\.png$/);
  api.initThemeTab(); doc.getElementById('theme-clear-bar-image').click();
  assert.equal(theme.themeFields.surfaceImages.BAR, undefined); assert.equal(theme.themeFields.barUsesSurfaceImage, false);
});
