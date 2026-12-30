/* 按键图标槽位：目录、自动推断、预览与颜色字面量。
 * 对照 app 的 IconTheme.ALL_SLOTS（162，含26个独立小写槽）与 ColorLiteral.kt 的解析规则。 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./dom-app-harness.cjs');

test('图标槽位目录覆盖 app 的 162 个槽位及52个独立字母槽', () => {
  const { api } = loadApp();
  const all = api.iconThemeSlotsAll;
  assert.equal(all.length, 162);
  assert.equal(new Set(all).size, 162, '槽位不能重复');
  assert.equal(api.iconThemeSlotSections.reduce((n, s) => n + s.slots.length, 0), 162);
  assert.equal(JSON.stringify(api.iconThemeSlotSections.map((s) => s.slots.length)), JSON.stringify([33, 12, 26, 26, 20, 37, 8]));
  const upper = 'abcdefghijklmnopqrstuvwxyz'.split('').map(c => `keys.letter.${c}`);
  const lower = 'abcdefghijklmnopqrstuvwxyz'.split('').map(c => `keys.letter.lowercase.${c}`);
  for (const slot of [...upper, ...lower]) {
    assert.ok(all.includes(slot), `字母目录缺少 ${slot}`);
    assert.equal(api.isIconThemeSvgOnlySlot(slot), true);
  }
  assert.equal(new Set([...upper, ...lower]).size, 52);
  for (const slot of ['keys.letter.q', 'keys.numpad.add', 'text_editor.layout', 'toolbar.split_keyboard',
      'toolbar.text_processing', 'toolbar.js_app.zdic_lookup', 'toolbar.js_app.baidu_baike', 'toolbar.js_app.today', 'system.clipboard_search']) {
    assert.ok(all.includes(slot), `缺少槽位 ${slot}`);
  }
  assert.equal(api.iconThemeSlotSupportsText('toolbar.undo'), true);
  assert.equal(api.iconThemeSlotSupportsText('keys.letter.q'), false);
  assert.equal(api.isIconThemeSvgOnlySlot('text_editor.cut'), true);
  assert.equal(api.isIconThemeSvgOnlySlot('system.back'), false);
});

test('自动槽位推断与 app 的 letterIconSlotOf 条件一致', () => {
  const { api } = loadApp();
  const auto = api.automaticIconSlotOf;
  assert.equal(auto({ type: 'AlphabetKey', main: 'q' }), 'keys.letter.q');
  assert.equal(auto({ type: 'AlphabetKey', main: 'Q' }), 'keys.letter.q');
  assert.equal(auto({ type: 'AlphabetKey', main: '1' }), null);
  assert.equal(auto({ type: 'CapsKey' }), 'keys.capslock.none');
  assert.equal(auto({ type: 'BackspaceKey' }), 'keys.backspace');
  assert.equal(auto({ type: 'ReturnKey' }), 'keys.return.default');
  assert.equal(auto({ type: 'LanguageKey' }), 'keys.language');
  assert.equal(auto({ type: 'MiniSpaceKey' }), 'keys.space');
  assert.equal(auto({ type: 'CommaKey' }), 'keys.emoji');
  const macro = (label, steps) => ({ type: 'MacroKey', label, tap: { macro: steps } });
  const tap = (keys) => [{ type: 'tap', keys }];
  assert.equal(auto(macro('q', tap([{ fcitx: 'q' }]))), 'keys.letter.q');
  assert.equal(auto({ type: 'MacroKey', displayText: 'Q', label: 'x', tap: { macro: tap([{ fcitx: 'q' }]) } }), 'keys.letter.q');
  assert.equal(auto(macro('q', tap([{ fcitx: 'w' }]))), null);
  assert.equal(auto(macro('q', tap([{ fcitx: 'q' }, { fcitx: 'w' }]))), null);
  assert.equal(auto(macro('q', tap([{ fcitx: 'q' }]).concat([{ type: 'text', text: 'x' }]))), null);
  assert.equal(auto(macro('1', tap([{ fcitx: 'q' }]))), null);
});

test('显式槽位优先于自动推断，未知显式值原样保留', () => {
  const { api } = loadApp();
  const key = { type: 'AlphabetKey', main: 'q', iconSlot: 'toolbar.undo' };
  assert.equal(api.explicitIconSlotOf(key), 'toolbar.undo');
  assert.equal(api.effectiveIconSlotOf(key), 'toolbar.undo');
  assert.equal(api.effectiveIconSlotOf({ type: 'AlphabetKey', main: 'q', iconSlot: ' ' }), 'keys.letter.q');
  assert.equal(api.effectiveIconSlotOf({ type: 'AlphabetKey', main: 'q', iconSlot: 'custom.unknown' }), 'custom.unknown');
});

test('水彩语言键和空格键识别 svg: 包装，不显示前缀也不改主题原文', () => {
  const { api } = loadApp();
  const theme = api.currentIconThemeEntry();
  const wrapped = 'svg:<!-- editor --><svg viewBox="0 0 24 24"><rect width="24" height="24" fill="#ff9933"/></svg>';
  for (const [type, slot] of [['LanguageKey', 'keys.language'], ['MiniSpaceKey', 'keys.space']]) {
    theme.icons[slot] = wrapped;
    const output = api.keyIconPreviewHtml({ type });
    assert.match(output, /<img[^>]+src="data:image\/svg\+xml/);
    assert.doesNotMatch(output, /layout-key-icon-text|svg%3A/);
    assert.equal(theme.icons[slot], wrapped);
  }
});

test('预览按当前图标主题渲染 mask / img / 文本', () => {
  const { api } = loadApp();
  const theme = api.currentIconThemeEntry();
  const key = { type: 'AlphabetKey', main: 'q' };
  assert.equal(api.keyIconPreviewHtml(key), '');
  theme.icons['keys.letter.q'] = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 2h20v20H2z"/></svg>';
  let html = api.keyIconPreviewHtml(key);
  assert.match(html, /layout-key-icon-mask/, '单色 SVG 应走 mask 跟随文字色');
  theme.icons['keys.letter.q'] = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#f5dfe4"/></svg>';
  html = api.keyIconPreviewHtml(key);
  assert.match(html, /<img[^>]+layout-key-icon/, '自带颜色应走 img 保留原色');
  theme.icons['keys.letter.q'] = '🌐';
  html = api.keyIconPreviewHtml(key);
  assert.match(html, /layout-key-icon-text/);
});

test('图标主题面板渲染全部 162 个槽位并支持大小写分别筛选', () => {
  const { api, doc } = loadApp();
  api.renderIconThemeSlots();
  const root = doc.getElementById('icon-theme-slots');
  assert.equal(root.querySelectorAll('.icon-slot-row').length, 162);
  assert.match(doc.getElementById('icon-theme-slot-count-hint').textContent, /162/);
  api.state.iconThemeSlotFilter = 'keys.letter.lowercase.';
  api.renderIconThemeSlots();
  assert.equal(root.querySelectorAll('.icon-slot-row').length, 26);
  api.state.iconThemeSlotFilter = 'letter.lowercase.q';
  api.renderIconThemeSlots();
  assert.equal(root.querySelectorAll('.icon-slot-row').length, 1);
  assert.equal(root.querySelector('.icon-slot-row').dataset.slot, 'keys.letter.lowercase.q');
  api.state.iconThemeSlotFilter = 'letter.q';
  api.renderIconThemeSlots();
  assert.equal(root.querySelectorAll('.icon-slot-row').length, 1);
  assert.equal(root.querySelector('.icon-slot-row').dataset.slot, 'keys.letter.q');
  api.state.iconThemeSlotFilter = 'zzz-no-such-slot';
  api.renderIconThemeSlots();
  assert.equal(root.querySelectorAll('.icon-slot-row').length, 0);
  assert.match(root.innerHTML, /data-icon-slot-filter-reset/);
});

test('颜色字面量支持 #RGB/#ARGB/#RRGGBB/#AARRGGBB', () => {
  const { api } = loadApp();
  const parse = api.parseColorValue;
  assert.equal(parse('#abc'), -5588020);
  assert.equal(parse('#8abc'), -2002076724);
  assert.equal(parse('#112233'), -15654349);
  assert.equal(parse('#88112233'), -2012143053);
  assert.equal(parse('112233'), -15654349);
  assert.equal(parse('0x11223344'), 0x11223344);
  assert.equal(parse('123'), 123);
  assert.equal(parse('  #fff  '), -1);
  assert.throws(() => parse('#12'), /颜色格式无效/);
  assert.throws(() => parse('abc'), /颜色必须是整数/);
});


test('全局图标大小独立于只读主题与文件倍率，重置不改主题和分类', () => {
  const { api, doc, storage } = loadApp();
  const theme = api.currentIconThemeEntry();
  assert.ok(theme.builtin);
  const before = JSON.stringify(theme);
  api.bindIconThemeMetadataUi();
  const size = doc.getElementById('icon-theme-preview-size');
  const readout = doc.getElementById('icon-theme-preview-value');
  const reset = doc.getElementById('icon-theme-preview-reset');
  assert.equal(size.value, '100');
  assert.equal(reset.disabled, true);
  for (const [input, expected] of [[5, 70], [103, 105], [300, 160]]) {
    size.value = String(input);
    size.dispatch('input');
    assert.equal(readout.textContent, `${expected}%`);
    assert.equal(size.value, String(expected));
    assert.equal(storage.get('f5a-editor-preview-icon-percent'), String(expected));
    assert.equal(reset.disabled, false);
  }
  assert.equal(JSON.stringify(theme), before);
  reset.click();
  assert.equal(size.value, '100');
  assert.equal(readout.textContent, '100%');
  assert.equal(reset.disabled, true);
  assert.equal(storage.get('f5a-editor-preview-icon-percent'), '100');
  assert.equal(JSON.stringify(theme), before);
});

test('普通图标按偏移后的可用空间放大，重置不改变主题倍率和分类', () => {
  const { api, doc } = loadApp();
  const theme = api.currentIconThemeEntry();
  Object.assign(theme, { keyIconScale: 0.75, toolbarIconScale: 1.25, spaceIconScale: 1.5, disabledCategories: ['future'] });
  const file = JSON.stringify(api.serializeIconThemeMetadata(theme, true));
  const box = { getBoundingClientRect: () => ({left: 0, top: 0, right: 40, bottom: 40}) };
  const image = {
    style: { transform: 'scale(1.25)' }, closest: () => box,
    getBoundingClientRect() {
      const size = 20 * (Number(this.style.scale) || 1);
      return { left: 12 - size / 2, top: 20 - size / 2, width: size, height: size };
    }
  };
  doc.getElementById('layout-preview').querySelectorAll = () => [image];
  api.bindIconThemeMetadataUi();
  const slider = doc.getElementById('icon-theme-preview-size');
  for (const [percent, expected] of [[160, '1.2'], [150, '1.2'], [70, '0.7']]) {
    slider.value = String(percent);
    slider.dispatch('input');
    assert.equal(image.style.scale, expected);
    assert.equal(image.style.transform, 'scale(1.25)');
  }
  doc.getElementById('icon-theme-preview-reset').click();
  assert.equal(image.style.scale, '');
  assert.equal(api.iconThemeScaleForSlot('keys.space'), 1.5);
  assert.equal(JSON.stringify(api.serializeIconThemeMetadata(theme, true)), file);
});

test('主区字母共享最窄共键的放大上限，独立空格、辅助区和缓存不受牵连', async () => {
  const { api, doc } = loadApp();
  api.bindIconThemeMetadataUi();
  const slider = doc.getElementById('icon-theme-preview-size');
  const source = Object.freeze({ width: 20, height: 20, fittingSize: 20 });
  const entries = [
    { isLetter: true, geometry: {size: 20, available: 24} },
    { isLetter: true, geometry: {size: 20, available: 48} },
    { isLetter: true, auxiliary: true, geometry: {size: 20, available: 48} },
    { geometry: {size: 20, available: 18}, iconScale: 2 },
    { geometry: {size: 20, available: 48, availableHeight: 26} }
  ];
  for (const [percent, expected] of [[160, [1.2, 1.2, 1.6, 1, 1.3]], [70, [0.7, 0.7, 0.7, 0.7, 0.7]]]) {
    slider.value = String(percent);
    slider.dispatch('input');
    const batch = await api.prepareKeyFaceBatch(entries, async () => source);
    assert.deepEqual(Array.from(batch, item => item.face.drawScale), expected);
    assert.ok(batch.every(item => item.face.width === 20 && item.face.height === 20));
    assert.equal(batch[3].iconScale, 2);
    assert.equal(source.drawScale, undefined);
  }
  doc.getElementById('icon-theme-preview-reset').click();
  const original = await api.prepareKeyFaceBatch(entries, async () => source);
  assert.ok(original.every(item => item.face === source));
});

test('新版图标元数据保留三种倍率、禁用分类及未知字段，文件用snake_case', () => {
  const {api} = loadApp();
  const raw = {name:'demo',toolbar_icon_scale:1.5,key_icon_scale:0.75,space_icon_scale:null,disabled_categories:['letters','future'],futureOption:{value:7}};
  const meta = api.normalizeIconThemeMetadata(raw);
  const file = api.serializeIconThemeMetadata(meta,true);
  assert.equal(file.toolbar_icon_scale,1.5);
  assert.equal(file.key_icon_scale,0.75);
  assert.equal(file.space_icon_scale,null);
  assert.deepEqual(JSON.parse(JSON.stringify(file.disabled_categories)),['letters','future']);
  assert.deepEqual(JSON.parse(JSON.stringify(file.futureOption)),{value:7});
  assert.ok(!Object.hasOwn(file,'toolbarIconScale'));
  const bridge = api.serializeIconThemeMetadata(meta);
  assert.equal(bridge.toolbarIconScale,1.5);
  assert.ok(!Object.hasOwn(bridge,'toolbar_icon_scale'));
  const theme = api.currentIconThemeEntry();
  Object.assign(theme,meta);
  theme.icons = {'keys.letter.a':'letter','keys.space':'space','toolbar.undo':'undo','system.back':'back'};
  assert.equal(api.iconThemeValueForSlot('keys.letter.a'),null);
  assert.equal(api.iconThemeValueForSlot('keys.space'),'space');
  assert.equal(api.iconThemeScaleForSlot('keys.space'),0.75);
  assert.equal(api.iconThemeScaleForSlot('text_editor.cut'),0.75);
  assert.equal(api.iconThemeScaleForSlot('toolbar.undo'),1.5);
  theme.spaceIconScale=2;
  assert.equal(api.iconThemeScaleForSlot('keys.space'),2);
  theme.toolbarIconScale=30;
  assert.equal(api.iconThemeScaleForSlot('system.back'),2);
});
