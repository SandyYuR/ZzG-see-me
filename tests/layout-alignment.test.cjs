const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./dom-app-harness.cjs');
const plain = value => JSON.parse(JSON.stringify(value));
const rows = [[{ type: 'AlphabetKey', main: 'A', alt: '' }], [{ type: 'SpaceKey' }]];
const actionKey = text => ({ type: 'MacroKey', label: text, tap: { macro: [{ type: 'text', text }] } });

function fixture(aux) {
  const loaded = loadApp();
  loaded.api.state.layout = loaded.api.normalizeLayoutObject({ rime: { default: plain(rows), __meta__: { aux_bar: aux } } });
  Object.assign(loaded.api.state, { selectedBase: 'rime', selectedSubmode: 'default', editingSplit: false });
  return { ...loaded, aux: () => loaded.api.state.layout.rime.__meta__.aux_bar };
}

/* Native contract at Zhongzhou-Goose b65bdfcdac9a00048cbb889b9a0e23c1d9ffdf32:
 * TextKeyboard.kt:811-825 parseAuxBarKeys wraps keysElement in JsonArray(listOf(keysElement));
 * LayoutJsonUtils.kt:587-597 parseLayoutRows skips every non-JsonObject key. Thus [[key]]
 * exports silently become an empty aux bar. Flat keys must survive editing and export.
 * df8171038e9fc1ebb7d607b313f910b839a58ba4 adds AuxBarConfig count 3..9/default 6.5,
 * pinLastKey=false; LayoutJsonUtils export omits both default options.
 */
test('aux import-edit-export keeps native flat keys, new options and vendor fields', () => {
  const source = { position: 'left', size_percent: 15, tab_visible_count: 5, pin_last_key: true, vendor: { keep: 1 }, keys: [actionKey('X')] };
  const { api, aux } = fixture(plain(source));
  assert.deepEqual(plain(api.getAuxBarConfig()), { position: 'left', sizePercent: 15, tabVisibleCount: 5, pinLastKey: true });
  api.setAuxBarKeys('rime', 'default', [actionKey('Y')]);
  api.setAuxBarConfig('rime', 'default', { position: 'right', sizePercent: 20 });
  const exported = plain(aux());
  assert.deepEqual(exported, { ...source, position: 'right', size_percent: 20, keys: [actionKey('Y')] });
  const nativeRowsInput = [exported.keys];
  assert.equal(nativeRowsInput[0].filter(key => key && typeof key === 'object' && !Array.isArray(key)).length, 1,
    'native parseLayoutRows must receive objects, not a second row wrapper');
  api.state.layout = api.normalizeLayoutObject(plain(api.state.layout));
  assert.equal(api.getAuxBarKeys()[0].label, 'Y');
});

test('old web nested aux keys migrate at every metadata owner and writes remain flat', () => {
  const { api, aux } = fixture({ position: 'left', size_percent: 15, keys: [[actionKey('A')]] });
  assert.deepEqual(plain(aux().keys), [actionKey('A')]);
  const nested = { rime: { default: plain(rows), '__layer__:extra': {
    default: plain(rows), '__variant__:split': plain(rows), __meta__: {
      aux_bar: { position: 'right', size_percent: 20, keys: [[actionKey('B')]] }
    }
  } } };
  api.state.layout = api.normalizeLayoutObject(nested);
  api.state.selectedSubmode = '__layer__:extra';
  api.state.editingSplit = true;
  const owned = () => api.state.layout.rime['__layer__:extra'].__meta__.aux_bar;
  assert.deepEqual(plain(owned().keys), [actionKey('B')]);
  api.setAuxBarKeys('rime', '__layer__:extra', [actionKey('C')]);
  assert.deepEqual(plain(owned().keys), [actionKey('C')]);
  api.setAuxBarConfig('rime', '__layer__:extra', null);
  assert.deepEqual(plain(owned()), { keys: [actionKey('C')] });
  assert.equal(api.state.layout.rime['__layer__:extra']['__variant__:split'].__meta__, undefined);
});

test('default aux options are omitted and native count bounds/fallback are respected', () => {
  const { api, aux } = fixture({ position: 'left', size_percent: 15, tab_visible_count: 5, pin_last_key: true });
  api.setAuxBarConfig('rime', 'default', { position: 'left', sizePercent: 15, tabVisibleCount: 6.5, pinLastKey: false });
  assert.deepEqual(plain(aux()), { position: 'left', size_percent: 15 });
  for (const [value, expected] of [[1, 3], [100, 9], [4.25, 4.25], ['5.5', 5.5], [null, 6.5], ['', 6.5], [true, 6.5], ['NaN', 6.5]]) {
    aux().tab_visible_count = value;
    assert.equal(api.getAuxBarConfig().tabVisibleCount, expected, String(value));
  }
  aux().pin_last_key = 'true';
  assert.equal(api.getAuxBarConfig().pinLastKey, false);
});

test('aux dialog opens imported settings, saves controls, and preserves inactive vertical options on horizontal bars', () => {
  const { api, registry, aux } = fixture({ position: 'left', size_percent: 15, tab_visible_count: 5, pin_last_key: true, keys: [actionKey('X')] });
  const dialog = registry.get('layout-aux-bar-dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  api.openAuxBarDialog();
  assert.equal(dialog.open, true);
  assert.equal(registry.get('layout-aux-bar-tab-count').value, '5');
  assert.equal(registry.get('layout-aux-bar-pin-last-key').checked, true);
  assert.equal(registry.get('layout-aux-bar-tab-count').disabled, false);
  registry.get('layout-aux-bar-tab-count').value = '8.5';
  registry.get('layout-aux-bar-pin-last-key').checked = false;
  api.saveAuxBarDialog();
  assert.equal(aux().tab_visible_count, 8.5);
  assert.equal(aux().pin_last_key, undefined);
  assert.equal(dialog.open, false);
  api.openAuxBarDialog();
  registry.get('layout-aux-bar-pin-last-key').checked = true;
  registry.get('layout-aux-bar-position').value = 'top';
  api.saveAuxBarDialog();
  assert.equal(aux().tab_visible_count, 8.5);
  assert.equal(aux().pin_last_key, true);
  api.openAuxBarDialog();
  assert.equal(registry.get('layout-aux-bar-tab-count').disabled, true);
  assert.equal(registry.get('layout-aux-bar-pin-last-key').disabled, true);
  assert.deepEqual(plain(aux().keys), [actionKey('X')]);
});

test('clearing aux configuration preserves dormant keys and unrelated extension fields', () => {
  const { api, aux } = fixture({ position: 'left', size_percent: 15, tab_visible_count: 5, pin_last_key: true, vendor: 'keep', keys: [actionKey('X')] });
  api.setAuxBarConfig('rime', 'default', null);
  assert.deepEqual(plain(aux()), { vendor: 'keep', keys: [actionKey('X')] });
  api.setAuxBarKeys('rime', 'default', []);
  assert.deepEqual(plain(aux()), { vendor: 'keep' });
  api.state.layout = api.normalizeLayoutObject(plain(api.state.layout));
  assert.deepEqual(plain(aux()), { vendor: 'keep' });
  assert.equal(api.getAuxBarConfig(), null);
});

test('ordinary keys are independent of T9 symbols and fixed function keys', () => {
  const { api } = fixture({ position: 'left', size_percent: 15 });
  const keys = [actionKey('first'), { ...actionKey('last-visible'), rowHeightPercent: 80 }, actionKey('hidden')];
  const config = { position: 'left', sizePercent: 15, tabVisibleCount: 5, pinLastKey: true, t9: { symbols: ['！'], keys: [{ ...actionKey('function'), rowHeightPercent: 80 }] } };
  const geometry = api.resolveAuxBarPreviewGeometry(config, false, 0, 200);
  const draw = options => api.buildAuxBarPreviewHtml(options, keys, '<main>rows</main>', api.state.themeAppSync, geometry, 2);
  api.state.previewComposing = false;
  const idle = draw({ ...config, pinLastKey: false });
  assert.match(idle, /data-preview-aux-key="0"/);
  assert.match(idle, /data-preview-aux-key="1"/);
  assert.doesNotMatch(idle, /data-preview-aux-key="2"|aux-bar-tab-examples/);
  const symbols = draw(config);
  assert.match(symbols, /aux-bar-t9-symbols/);
  assert.match(symbols, /！/);
  assert.match(symbols, />function<\/span>/);
  assert.doesNotMatch(symbols, /last-visible/);
  api.state.previewComposing = true;
  const composed = draw(config);
  assert.match(composed, /aux-bar-tab-examples/);
  assert.match(composed, /flex:0 0 20px;height:20px/);
  assert.match(composed, /aux-bar-t9-keys" style="height:50%;flex:0 0 50%"/);
  assert.match(composed, /data-preview-aux-key="0"/);
  assert.doesNotMatch(composed, /data-preview-aux-key="1"|last-visible|！/);
  const unpinned = draw({ ...config, pinLastKey: false, tabVisibleCount: 6.5 });
  assert.match(unpinned, /flex:0 0 30px;height:30px/);
  assert.doesNotMatch(unpinned, /aux-bar-t9-keys|data-preview-aux-key=/);
  const horizontal = draw({ ...config, position: 'top' });
  assert.match(horizontal, /last-visible/);
  assert.doesNotMatch(horizontal, /aux-bar-tab-examples|aux-bar-t9-keys/);
});

test('Canvas and DOM share vertical aux counts, T9 function sizing, source indices and clipping', () => {
  const keys = [actionKey('first'), { ...actionKey('last-visible'), rowHeightPercent: 80 }, actionKey('hidden')];
  const { api, aux } = fixture({ position: 'left', size_percent: 15, tab_visible_count: 5, keys,
    t9: { keys: [{ ...actionKey('function'), rowHeightPercent: 80 }] } });
  Object.assign(api.state, { previewKbToolbar: false, previewSplit: false, previewOrientation: 'portrait' });
  Object.assign(api.state.themeAppSync, { keyHGap: 0, keyVGap: 0 });
  api.state.previewComposing = false;
  const idle = api.resolveCanvasPreviewGeometry(380);
  assert.deepEqual(plain(idle.keys.filter(cell => cell.auxiliary).map(cell => cell.themeKeyAddress)), ['text/aux/1', 'text/aux/2']);
  for (const position of ['left', 'right']) for (const pin of [false, true]) for (const count of [5, 6.5]) {
    Object.assign(aux(), { position, pin_last_key: pin, tab_visible_count: count });
    api.state.previewComposing = true;
    const before = plain(api.state.layout);
    const canvas = api.resolveCanvasPreviewGeometry(380);
    const tabs = canvas.keys.filter(cell => cell.auxTabIndex != null);
    const custom = canvas.keys.filter(cell => Number.isInteger(cell.auxSourceIndex));
    const viewport = Math.round(canvas.contentHeight) - (pin ? Math.floor(Math.round(canvas.contentHeight) / 2) : 0);
    const itemHeight = pin ? Math.round(viewport / count) : Math.max(1, Math.floor(viewport / count));
    assert.equal(tabs.length, Math.min(10, Math.ceil(pin ? count : viewport / itemHeight)));
    assert.ok(tabs.every(cell => cell.auxiliary && cell.auxSourceIndex === null && cell.themeKeyAddress === '' && cell.icon === null));
    let top = tabs[0].clipRect.y;
    for (const [i, cell] of tabs.entries()) {
      assert.equal(cell.clipRect.height, viewport);
      assert.equal(cell.keyY, top);
      assert.equal(cell.keyH, pin ? Math.round((i + 1) * viewport / count) - Math.round(i * viewport / count) : itemHeight);
      top += cell.keyH;
    }
    assert.equal(custom.length, pin ? 1 : 0);
    if (pin) {
      assert.equal(custom[0].themeKeyAddress, 'text/aux/1');
      assert.equal(custom[0].auxSourceIndex, 0);
      assert.equal(custom[0].main, 'function');
      assert.ok(Math.abs(custom[0].keyH - Math.floor(Math.round(canvas.contentHeight) / 2)) < 1e-8);
      assert.ok(Math.abs(custom[0].keyY - tabs[0].clipRect.y - viewport) < 1e-8);
    }
    const config = api.getAuxBarConfig();
    const geometry = api.resolveAuxBarPreviewGeometry(config, false, 0, canvas.contentHeight, canvas.scale);
    const html = api.buildAuxBarPreviewHtml(config, keys, '', api.state.themeAppSync, geometry, rows.length);
    assert.ok(html.includes('flex:0 0 ' + itemHeight + 'px;height:' + itemHeight + 'px'));
    assert.equal(html.includes('data-preview-aux-key="0"'), pin);
    assert.deepEqual(plain(api.state.layout), before, 'drawing must not mutate stored keys or options');
  }
  api.setAuxBarKeys('rime', 'default', []);
  assert.ok(api.resolveCanvasPreviewGeometry(380).keys.some(cell => cell.auxTabIndex != null), 'syllable preview does not require custom keys');
});

test('Canvas preserves original skin addresses through split duplication and horizontal aux entries', () => {
  const { api } = fixture({ position: 'top', size_percent: 15, keys: [actionKey('X'), actionKey('Y'), actionKey('Z')] });
  const row = ['a', 'b', 'c'].map(main => ({ type: 'AlphabetKey', main, composeOverride: { type: 'MacroKey', label: 'active-' + main } }));
  const source = api.state.layout.rime;
  source.default = [row];
  Object.assign(api.state, { previewSplit: true, previewComposing: true, previewKbToolbar: false });
  for (const [base, group] of [['rime', 'text'], ['Number', 'number'], ['NumberRow', 'number-row'], ['ExpandedCandidate', 'candidate-navigation']]) {
    api.state.layout = { [base]: source }; api.state.selectedBase = base;
    const geometry = api.resolveCanvasPreviewGeometry(800);
    const main = geometry.keys.filter(cell => !cell.auxiliary);
    assert.deepEqual(plain(main.map(cell => cell.themeKeyAddress)), [1, 2, 2, 3].map(index => group + '/1/' + index));
    assert.deepEqual(plain(geometry.keys.filter(cell => cell.auxiliary).map(cell => cell.themeKeyAddress)), [1, 2, 3].map(index => group + '/aux/' + index));
    assert.equal(main[0].appearanceKey.type, 'AlphabetKey');
    assert.notEqual(main[0].appearanceKey, row[0]);
    assert.equal(main[0].key.label, 'active-a');
  }
});

test('empty TO target round-trips as default layer while empty OSL is rejected', () => {
  const { api, doc } = loadApp();
  // LayoutJsonUtils.parseMacroStep defaults target to ""; TO resolves it as the default layer.
  const macro = [{ type: 'layer', mode: 'to', target: '' }, { type: 'layer', mode: 'back', target: '' }];
  const steps = api.normalizeMacroStepsForSave(macro.map(api.parseMacroStep));
  assert.equal(api.validateMacroSteps(steps, true), '');
  assert.deepEqual(plain(api.buildMacroActionFromSteps(steps)), { macro });
  const osl = api.parseMacroStep({ type: 'layer', mode: 'osl', target: '' });
  assert.match(api.validateMacroSteps([osl], true), /需要填写目标布局/);
  const body = doc.createElement('div');
  api.renderMacroStepBody(body, steps[0], 'layer', doc.createElement('button'));
  assert.match(body.querySelector('input').placeholder, /留空返回默认层/);
});
