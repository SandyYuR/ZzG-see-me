const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./layout-objects-harness.cjs');
const plain = v => JSON.parse(JSON.stringify(v));
const rows = label => [[{ type: 'MacroKey', label, tap: { macro: [{ type: 'text', text: label }] } }]];
const layer = target => ({ type: 'MacroKey', label: target, tap: { macro: [{ type: 'layer', mode: 'to', target }] } });
const layerRows = target => [[layer(target)]];

test('候选缺字段继承基础；显式 null/未知为拼音；仅元数据子布局继承排列', () => {
  const { api } = loadApp();
  api.state.layout = { rime: { default: rows('base'), __meta__: { candidate_filter_mode: 'stroke' }, schema: { __meta__: { future: true } }, '__variant__:split': rows('split') } };
  api.state.editingSplit = true;
  assert.equal(api.getCandidateFilterMode('rime', 'schema'), 'stroke');
  assert.equal(api.getCandidateFilterMode('rime', 'default'), 'stroke');
  assert.deepEqual(plain(api.getRowsDockedRows('rime', 'schema')), rows('base'));
  for (const value of [null, 'unknown', 'pinyin']) {
    api.state.layout.rime.schema.__meta__.candidate_filter_mode = value;
    assert.equal(api.getCandidateFilterMode('rime', 'schema'), 'pinyin');
    assert.equal(api.state.layout.rime.schema.__meta__.candidate_filter_mode, value);
  }
  api.setCandidateFilterMode('rime', 'schema', '');
  assert.equal(api.getCandidateFilterMode('rime', 'schema'), 'stroke');
});

test('辅助栏缺字段继承；null/none 停用且写子布局不污染父级', () => {
  const { api } = loadApp();
  api.state.layout = { rime: { default: rows('base'), __meta__: { candidate_filter_mode: 'stroke', aux_bar: { position: 'left', size_percent: 15, keys: rows('key')[0], future: { a: 1 } } }, schema: { __meta__: {} } } };
  assert.equal(api.getAuxBarConfig('rime', 'schema').position, 'left');
  assert.equal(api.getAuxBarConfig('rime', 'schema').filterMode, 'stroke');
  const parent = JSON.stringify(api.state.layout.rime.__meta__);
  api.state.layout.rime.schema.__meta__.aux_bar = null;
  assert.equal(api.getAuxBarConfig('rime', 'schema'), null);
  api.state.layout.rime.schema.__meta__.aux_bar = { position: 'none', future: 3 };
  assert.equal(api.getAuxBarConfig('rime', 'schema'), null);
  api.normalizeLayoutObject(api.state.layout);
  delete api.state.layout.rime.schema.__meta__.aux_bar;
  api.setAuxBarConfig('rime', 'schema', null);
  assert.equal(api.getAuxBarConfig('rime', 'schema'), null);
  assert.equal(JSON.stringify(api.state.layout.rime.__meta__), parent);
  api.setAuxBarConfig('rime', 'schema', { position: 'right', sizePercent: 20 });
  assert.equal(api.getAuxBarConfig('rime', 'schema').position, 'right');
  assert.equal(JSON.stringify(api.state.layout.rime.__meta__), parent);
  assert.deepEqual(plain(api.state.layout.rime.schema.__meta__.aux_bar.future), { a: 1 });
});

test('复制子布局冻结基础高度筛选辅助栏与分体排列并保留全部未知元数据', () => {
  const { api } = loadApp();
  api.state.layout = { rime: { default: rows('base'), __meta__: { candidate_filter_mode: 'stroke', keyboard_height_percent: 37, keyboard_height_percent_landscape: 55, aux_bar: { position: 'left', size_percent: 18, future: ['kept'] } }, '__variant__:split': rows('split'), schema: { __meta__: { vendor: { keep: true } } } }, dest: { default: rows('dest'), __meta__: { candidate_filter_mode: 'pinyin', keyboard_height_percent: 80 } } };
  const snapshot = api.captureLayoutObject('rime:schema');
  const before = plain(snapshot.value);
  api.pasteLayoutObject(snapshot, 'dest:copy');
  assert.deepEqual(plain(api.state.layout.dest.copy), before);
  assert.equal(api.state.layout.dest.copy.__meta__.candidate_filter_mode, 'stroke');
  assert.equal(api.state.layout.dest.copy.__meta__.keyboard_height_percent, 37);
  assert.equal(api.state.layout.dest.copy.__meta__.keyboard_height_percent_landscape, 55);
  assert.deepEqual(plain(api.state.layout.dest.copy['__variant__:split']), rows('split'));
  api.state.layout.rime.__meta__.aux_bar.future.push('changed');
  assert.deepEqual(plain(api.state.layout.dest.copy.__meta__.aux_bar.future), ['kept']);
});

test('无辅助栏默认排列复制为子布局时冻结禁用而非继承目标基础', () => {
  const { api } = loadApp();
  api.state.layout = { src: rows('s'), dest: { default: rows('d'), __meta__: { candidate_filter_mode: 'stroke', aux_bar: { position: 'top', size_percent: 15 } } } };
  api.state.selectedBase = 'dest';
  api.state.selectedSubmode = 'default';
  assert.equal(api.addSubmodeWithName('copy', 'src'), true);
  // addSubmode uses the selected base: cover direct clipboard transfer independently.
  api.pasteLayoutObject(api.captureLayoutObject('src', true), 'dest:frozen');
  assert.equal(api.getAuxBarConfig('dest', 'frozen'), null);
  assert.equal(api.getCandidateFilterMode('dest', 'frozen'), 'pinyin');
});

test('完整布局重命名重写外部/本地层引用；子布局映射改名冲突原子拒绝', () => {
  const { api } = loadApp();
  api.state.layout = { src: { default: layerRows('__layer__:num'), '__layer__:num': rows('num'), __meta__: { aux_bar: { position: 'left', size_percent: 15, t9: { keys: [layer('src:__layer__:num')] } } } }, caller: layerRows('src') };
  api.renameLayoutObject('src', 'renamed');
  assert.equal(api.state.layout.caller[0][0].tap.macro[0].target, 'renamed');
  assert.equal(api.state.layout.renamed.default[0][0].tap.macro[0].target, '__layer__:num');
  api.state.layout.renamed.default[0][0].displayText = { '__layer__:num': '数字', keep: '保留' };
  api.renameLayoutObject('renamed:__layer__:num', 'digits');
  assert.equal(api.state.layout.renamed.default[0][0].tap.macro[0].target, '__layer__:digits');
  assert.deepEqual(plain(api.state.layout.renamed.default[0][0].displayText), { '__layer__:digits': '数字', keep: '保留' });
  api.state.layout.renamed.default[0][0].displayText['__layer__:new'] = 'different';
  const before = JSON.stringify(api.state.layout);
  assert.throws(() => api.renameLayoutObject('renamed:__layer__:digits', 'new'), /映射冲突/);
  assert.equal(JSON.stringify(api.state.layout), before);
});

test('完整复制保留所有子布局元数据和内部引用；不按正在编辑的 split 截断', () => {
  const { api } = loadApp();
  api.state.layout = { src: { default: layerRows('__layer__:num'), schema: rows('schema'), '__layer__:num': rows('num'), '__variant__:split': rows('split'), __meta__: { vendor: 3 } } };
  api.state.editingSplit = true;
  assert.equal(api.addLayout('copy', 'src'), true);
  assert.deepEqual(plain(api.state.layout.copy), plain(api.state.layout.src));
  assert.equal(api.state.editingSplit, false);
});

test('依赖闭包复制多跳对象，缺失/循环/同名/恶意名称全部拒绝且不残留部分修改', () => {
  const { api } = loadApp();
  api.state.layout = { src: layerRows('dep'), dep: layerRows('leaf'), leaf: rows('leaf'), target: rows('t') };
  const snap = api.captureLayoutObject('src');
  api.state.layout = { target: rows('t') };
  api.pasteLayoutObject(snap, 'copy');
  assert.ok(api.state.layout.dep && api.state.layout.leaf);
  for (const doc of [
    { src: layerRows('absent') },
    { src: layerRows('dep'), dep: layerRows('src') },
    { src: layerRows('dep'), dep: rows('dep') }
  ]) {
    api.state.layout = doc;
    const snapshot = api.captureLayoutObject('src');
    api.state.layout = { target: rows('t'), ...(doc.dep && !doc.dep[0][0].tap?.macro?.some(s => s.target === 'src') ? { dep: rows('existing') } : {}) };
    const before = JSON.stringify(api.state.layout);
    assert.throws(() => api.pasteLayoutObject(snapshot, 'copy'), /缺少依赖|循环引用|同名依赖/);
    assert.equal(JSON.stringify(api.state.layout), before);
  }
  api.state.layout = { src: rows('s') };
  const snapshot = api.captureLayoutObject('src');
  for (const name of ['constructor', '__proto__', 'prototype', '..', 'bad/name', 'bad\\name', '@builtin', 'bad\nname']) {
    const before = JSON.stringify(api.state.layout);
    assert.throws(() => api.pasteLayoutObject(snapshot, name));
    assert.equal(JSON.stringify(api.state.layout), before);
  }
});

test('三个原生模板显式新增，同名元数据对象占位，text_editor 不允许子布局', () => {
  const { api } = loadApp();
  api.state.layout = { src: rows('s') };
  for (const purpose of ['数字', 'editor', 'text_editor']) assert.equal(api.addLayoutPurposeTemplate(purpose), true);
  assert.deepEqual(api.state.layout['数字'].map(r => r.length), [5, 5, 5, 7]);
  assert.equal(api.state.layout['数字'][0][1].sym, 'KP_1');
  assert.equal(api.state.layout['数字'][0][1].weight, 0);
  assert.equal(api.state.layout.editor[0][0].rowSpan, 3);
  assert.equal(api.state.layout.text_editor.length, 1);
  assert.equal(api.state.layout.text_editor[0].length, 6);
  const before = JSON.stringify(api.state.layout);
  assert.equal(api.addLayoutPurposeTemplate('editor'), false);
  assert.equal(api.addSubmodeWithName('child', 'src'), false);
  assert.equal(JSON.stringify(api.state.layout), before);
  api.state.layout.editor = { __meta__: { future: true } };
  assert.equal(api.addLayoutPurposeTemplate('editor'), false);
});

test('字母图标自动选择跟随实际可见大小写且显式槽不改', () => {
  const { api } = loadApp();
  const theme = api.currentIconThemeEntry();
  theme.icons['keys.letter.lowercase.q'] = '<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>';
  const key = { type: 'AlphabetKey', main: 'q' };
  api.state.previewShift = false;
  assert.equal(api.automaticIconSlotOf(key), 'keys.letter.lowercase.q');
  api.state.previewShift = true;
  assert.equal(api.automaticIconSlotOf(key), 'keys.letter.q');
  api.state.previewShift = false;
  assert.equal(api.automaticIconSlotOf({ ...key, displayText: 'Q' }), 'keys.letter.q');
  assert.equal(api.effectiveIconSlotOf({ ...key, iconSlot: 'custom.slot' }), 'custom.slot');
});


test('默认排列复制为子布局时本地层依赖成为兄弟，不生成三级路径；同名依赖拒绝关联', () => {
  const { api } = loadApp();
  api.state.layout = { src: { default: layerRows('__layer__:digits'), '__layer__:digits': rows('digits') }, dest: rows('dest') };
  api.pasteLayoutObject(api.captureLayoutObject('src', true), 'dest:copy');
  assert.ok(api.state.layout.dest['__layer__:digits']);
  assert.equal(api.state.layout.dest.copy.default[0][0].tap.macro[0].target, '__layer__:digits');
  assert.ok(!api.state.layout.dest.copy['__layer__:digits']);
  const before = JSON.stringify(api.state.layout);
  assert.throws(() => api.pasteLayoutObject(api.captureLayoutObject('src', true), 'dest:again'), /同名依赖/);
  assert.equal(JSON.stringify(api.state.layout), before);
});

test('子布局重命名遍历普通/分体/合成/辅助栏/T9的内部引用与标签映射', () => {
  const { api } = loadApp();
  const key = () => ({ ...layer('__layer__:old'), displayText: { '__layer__:old': '旧' }, composeOverride: layer('__layer__:old') });
  api.state.layout = { src: { default: [[key()]], '__variant__:split': [[key()]], '__layer__:old': rows('old'), schema: { default: [[key()]], __meta__: { aux_bar: { position: 'left', size_percent: 15, keys: [key()], t9: { keys: [key()] } } } } } };
  api.renameLayoutObject('src:__layer__:old', 'new');
  const doc = api.state.layout.src;
  const samples = [doc.default[0][0], doc['__variant__:split'][0][0], doc.schema.default[0][0], doc.schema.__meta__.aux_bar.keys[0], doc.schema.__meta__.aux_bar.t9.keys[0]];
  for (const key of samples) {
    assert.equal(key.tap.macro[0].target, '__layer__:new');
    assert.equal(key.composeOverride.tap.macro[0].target, '__layer__:new');
    assert.deepEqual(plain(key.displayText), { '__layer__:new': '旧' });
  }
});

test('辅助栏未改保存不物化继承、null 或未知候选；删末键保持禁用', () => {
  const { api, registry } = loadApp();
  api.state.layout = { src: { default: rows('s'), __meta__: { candidate_filter_mode: 'stroke', aux_bar: { position: 'left', size_percent: 15, keys: rows('aux')[0] } }, schema: { default: rows('c'), __meta__: { candidate_filter_mode: null } } } };
  Object.assign(api.state, { selectedBase: 'src', selectedSubmode: 'schema', editingSplit: false });
  const dialog = registry.get('layout-aux-bar-dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  let before = JSON.stringify(api.state.layout);
  api.openAuxBarDialog();
  api.saveAuxBarDialog();
  assert.equal(JSON.stringify(api.state.layout), before);
  api.state.layout.src.schema.__meta__.aux_bar = null;
  before = JSON.stringify(api.state.layout);
  api.openAuxBarDialog(); api.saveAuxBarDialog();
  assert.equal(JSON.stringify(api.state.layout), before);
  api.state.layout.src.schema.__meta__.aux_bar = { keys: rows('one')[0] };
  api.setAuxBarKeys('src', 'schema', []);
  assert.equal(api.getAuxBarConfig('src', 'schema'), null);
  assert.equal(api.state.layout.src.schema.__meta__.aux_bar, null);
});

test('原生编辑模板与主线资产完全一致，模板入口固定用途且不覆盖已有名称', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { appRoot } = require('./app-source.cjs');
  const native = JSON.parse(fs.readFileSync(path.join(appRoot, 'app/src/main/assets/layout_templates/editing.json'), 'utf8'));
  const { api, registry } = loadApp();
  for (const name of ['editor', 'text_editor']) assert.deepEqual(plain(api.layoutPurposeTemplates[name]), native[name]);
  registry.get('layout-add-kind').value = 'template:editor';
  api.syncAddDialogByKind();
  assert.equal(registry.get('layout-add-name').disabled, true);
  assert.equal(registry.get('layout-add-name').value, 'editor');
  assert.equal(registry.get('layout-add-source-row').hidden, true);
});


test('含子布局对象不能经完整复制或重命名变成 text_editor，失败不改文档', () => {
  const { api } = loadApp();
  api.state.layout = { src: { default: rows('s'), schema: rows('c') } };
  const before = JSON.stringify(api.state.layout);
  assert.throws(() => api.renameLayoutObject('src', 'text_editor'), /不支持子布局/);
  assert.equal(JSON.stringify(api.state.layout), before);
  assert.equal(api.addLayout('text_editor', 'src'), false);
  assert.equal(JSON.stringify(api.state.layout), before);
});
