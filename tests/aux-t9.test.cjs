const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./dom-app-harness.cjs');
const plain = value => JSON.parse(JSON.stringify(value));
const ordinary = { type: 'AlphabetKey', main: 'X' };
function fixture(t9) {
  const { api, registry } = loadApp();
  const aux = { position: 'right', size_percent: 15, pin_last_key: true, keys: [ordinary], future: 4 };
  if (t9 !== undefined) aux.t9 = t9;
  const rows = [[{ type: 'SpaceKey', rowHeightPercent: 80 }], [{ type: 'BackspaceKey', rowHeightPercent: 20 }]];
  Object.assign(api.state, { selectedBase: 'rime', selectedSubmode: 'schema', editingSplit: true, previewComposing: false,
    layout: api.normalizeLayoutObject({ rime: { default: plain(rows), schema: { default: plain(rows), '__variant__:split': plain(rows), __meta__: { aux_bar: plain(aux) } } } }) });
  Object.assign(api.state.themeAppSync, { keyHGap: 0, keyVGap: 0 });
  const field = suffix => registry.get('layout-aux-bar-' + suffix);
  const dialog = field('dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  const meta = () => api.state.layout.rime.schema.__meta__;
  const draw = () => {
    const config = api.getAuxBarConfig();
    return api.buildAuxBarPreviewHtml(config, api.getAuxBarKeys(), '', api.state.themeAppSync, api.resolveAuxBarPreviewGeometry(config, false, 0, 200), 2);
  };
  return { api, field, draw, meta, aux: () => meta().aux_bar };
}

test('legacy pin uses native T9 defaults, never the ordinary final key', () => {
  const { api, draw, aux, field } = fixture();
  const html = draw();
  assert.equal(html.match(/class="layout-key-main"/g).length, 11);
  assert.match(html, /……/);
  assert.doesNotMatch(html, /data-preview-aux-key/);
  api.openAuxBarDialog();
  assert.equal(field('t9-symbols').value.split('\n').length, 11);
  api.saveAuxBarDialog();
  assert.equal(aux().t9, undefined);
  assert.deepEqual(plain(aux().keys), [ordinary]);
  api.state.previewComposing = true;
  assert.match(draw(), /ni/);
  assert.doesNotMatch(draw(), /data-preview-aux-key/);
});

test('explicit empty and malformed T9 fields stay distinct; ordinary edits preserve extensions', () => {
  const raw = { symbols: [], keys: [null, [], { type: 'BackspaceKey', vendor: 42 }], future: { x: true }, background_color: 0, text_color_ref: 'future' };
  const { api, aux, draw, field } = fixture(raw);
  const html = draw();
  assert.doesNotMatch(html, /……/);
  assert.match(html, /data-preview-aux-key="0"/);
  assert.match(html, /--aux-fill:rgba\(0, 0, 0, 0\)/);
  api.openAuxBarDialog();
  field('position').value = 'top';
  api.saveAuxBarDialog();
  assert.deepEqual(plain(aux().t9), raw);
  assert.equal(aux().pin_last_key, true);
  assert.doesNotMatch(draw(), /aux-bar-t9-/);
  api.setAuxBarConfig('rime', 'schema', null);
  assert.deepEqual(plain(aux().t9), raw);
  assert.deepEqual(plain(aux().keys), [ordinary]);
});

test('editing symbols, signed ARGB, references and filter is atomic and owned by the sublayout', () => {
  const raw = { keys: [{ type: 'BackspaceKey' }], symbols: ['。'], extra: 7 };
  const { api, field, aux, meta, draw } = fixture(raw);
  api.openAuxBarDialog();
  field('t9-symbols').value = '  …… \n\n <span> \n……';
  field('t9-background').value = '0';
  field('t9-text').value = '#FFFF0000';
  field('t9-text-ref').value = 'system_accent1_100';
  field('t9-shadow').value = '2147483648';
  field('filter').value = 'stroke';
  api.saveAuxBarDialog();
  assert.equal(field('dialog').open, true);
  assert.deepEqual(plain(aux().t9), raw);
  assert.equal(meta().candidate_filter_mode, undefined);
  field('t9-shadow').value = '-1';
  api.saveAuxBarDialog();
  assert.deepEqual(plain(aux().t9), { ...raw, symbols: ['……', '<span>', '……'], background_color: 0, text_color: -65536, text_color_ref: 'system_accent1_100', shadow_color: -1 });
  assert.equal(meta().candidate_filter_mode, 'stroke');
  assert.equal(api.state.layout.rime.schema['__variant__:split'].__meta__, undefined);
  assert.match(draw(), /&lt;span&gt;/);
  assert.match(draw(), /color:rgba\(255, 0, 0, 1\)/);
  api.state.previewComposing = true;
  assert.match(draw(), /height:32px/);
  api.openAuxBarDialog();
  field('t9-symbols').value = '';
  field('t9-shadow').value = '';
  api.saveAuxBarDialog();
  assert.deepEqual(plain(aux().t9.symbols), []);
  assert.equal(aux().t9.shadow_color, undefined);
});

test('all T9 function rows fit the half bar; missing heights follow the last main row', () => {
  const { api, aux, draw } = fixture({ symbols: ['！'], keys: [{ type: 'BackspaceKey' }] });
  assert.match(draw(), /height:20%;flex:0 0 20%/);
  assert.match(draw(), /height:25px/);
  aux().t9.keys = [10, 20, 70].map((rowHeightPercent, i) => ({ type: 'AlphabetKey', main: String(i), rowHeightPercent }));
  assert.match(draw(), /height:50%;flex:0 0 50%/);
  assert.match(draw(), /data-preview-aux-key="2"/);
  const canvas = api.resolveCanvasPreviewGeometry(380);
  const fixed = canvas.keys.filter(cell => Number.isInteger(cell.auxSourceIndex));
  assert.equal(fixed.length, 3);
  assert.equal(fixed.reduce((sum, cell) => sum + cell.keyH, 0), Math.floor(Math.round(canvas.contentHeight) / 2));
});
