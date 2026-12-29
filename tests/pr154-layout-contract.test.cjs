const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./layout-objects-harness.cjs');
const plain = value => JSON.parse(JSON.stringify(value));
const rows = main => [[{ type: 'AlphabetKey', main }]];
const macro = target => ({ type: 'MacroKey', label: '层', tap: { macro: [{ type: 'layer', mode: 'to', target }] } });

test('L02 read-only inherited preview and filter-only edit never reconstruct rows; first write clones child', () => {
  const { api } = loadApp();
  const doc = { src: { default: rows('q'), __meta__: { keyboard_height_percent: 30 }, schema: { __meta__: { candidate_filter_mode: 'stroke', vendor: ['kept'] } } } };
  api.state.layout = plain(doc); api.state.selectedBase = 'src'; api.state.selectedSubmode = 'schema';
  assert.deepEqual(plain(api.getRows()), rows('q'));
  api.setCandidateFilterMode('src', 'schema', 'pinyin');
  assert.equal(Object.hasOwn(api.state.layout.src.schema, 'default'), false);
  const child = api.getWritableRows();
  assert.notEqual(child, api.state.layout.src.default);
  child[0][0].main = 'x';
  assert.equal(api.state.layout.src.default[0][0].main, 'q');
  assert.deepEqual(plain(api.state.layout.src.schema.__meta__), { candidate_filter_mode: 'pinyin', vendor: ['kept'] });
  assert.equal(Object.hasOwn(api.state.layout.src.schema.__meta__, 'keyboard_height_percent'), false);
});

test('L03 complete sources include default-less and metadata-only roots in actual add dialog', () => {
  const { api, registry } = loadApp();
  api.state.layout = { src: { one: rows('a'), two: rows('b'), __meta__: { future: true } }, meta: { __meta__: { future: true } } };
  api.state.selectedBase = 'src'; api.state.selectedSubmode = 'one';
  registry.get('layout-add-dialog').showModal = function () { this.open = true; };
  api.handlePrimaryAddLayout();
  const values = registry.get('layout-add-source').children.map(node => node.value);
  for (const key of ['src', 'src:one', 'src:two', 'meta']) assert.ok(values.includes(key), key);
  api.pasteLayoutObject(api.captureLayoutObject('src'), 'copy');
  api.pasteLayoutObject(api.captureLayoutObject('meta'), 'metadataCopy');
  assert.deepEqual(plain(api.state.layout.copy), plain(api.state.layout.src));
  assert.deepEqual(plain(api.state.layout.metadataCopy), plain(api.state.layout.meta));
});

test('L03 child promoted to root carries local layer dependency without false same-name collision', () => {
  const { api } = loadApp();
  api.state.layout = { src: { default: rows('q'), schema: [[macro('__layer__:digits')]], '__layer__:digits': rows('1') } };
  api.pasteLayoutObject(api.captureLayoutObject('src:schema'), 'copy');
  assert.ok(api.state.layout.copy['__layer__:digits']);
  const target = api.state.layout.copy.default[0][0].tap.macro[0].target;
  assert.equal(api.resolveLayoutObjectTarget(target, 'copy', api.layoutObjectIndex()), 'copy:__layer__:digits');
});

test('L04 landscape freezes effective child portrait before parent landscape, without global numbers', () => {
  const { api } = loadApp();
  api.state.layout = { src: { default: rows('q'), __meta__: { keyboard_height_percent: 30, keyboard_height_percent_landscape: 60 }, schema: { __meta__: { keyboard_height_percent: 40 } } }, global: rows('g') };
  api.pasteLayoutObject(api.captureLayoutObject('src:schema'), 'copy');
  assert.equal(api.state.layout.copy.__meta__.keyboard_height_percent, 40);
  assert.equal(api.state.layout.copy.__meta__.keyboard_height_percent_landscape, 40);
  api.pasteLayoutObject(api.captureLayoutObject('global', true), 'globalCopy');
  assert.equal(Object.hasOwn(api.state.layout.globalCopy.__meta__, 'keyboard_height_percent'), false);
  assert.equal(Object.hasOwn(api.state.layout.globalCopy.__meta__, 'keyboard_height_percent_landscape'), false);
});

test('L04 global-follow source cannot silently inherit destination parent height; rejection is atomic', () => {
  const { api } = loadApp();
  for (const meta of [{ keyboard_height_percent: 50 }, { keyboard_height_percent_landscape: 55 }]) {
    api.state.layout = { src: rows('q'), dest: { default: rows('d'), __meta__: meta } };
    const before = JSON.stringify(api.state.layout);
    assert.throws(() => api.pasteLayoutObject(api.captureLayoutObject('src', true), 'dest:copy'), /源高度跟随全局/);
    assert.equal(JSON.stringify(api.state.layout), before);
  }
  api.state.layout = { src: rows('q'), dest: rows('d') };
  api.pasteLayoutObject(api.captureLayoutObject('src', true), 'dest:copy');
  assert.equal(Object.hasOwn(api.state.layout.dest.copy.__meta__, 'keyboard_height_percent'), false);
});

test('L05 unrepresentable external-to-local capture rejects rename without edits', () => {
  const { api } = loadApp();
  api.state.layout = { src: { default: rows('q'), '__layer__:old': rows('o') }, host: { default: [[macro('src:__layer__:old')]], '__layer__:new': rows('n') } };
  const before = JSON.stringify(api.state.layout);
  assert.throws(() => api.renameLayoutObject('src:__layer__:old', 'new'), /引用身份冲突/);
  assert.equal(JSON.stringify(api.state.layout), before);
});

test('L05 rename repairs capture of unchanged bare target when local identity is expressible', () => {
  const { api } = loadApp();
  api.state.layout = { src: rows('q'), host: { default: [[macro('dest')]], '__layer__:dest': rows('d') } };
  api.renameLayoutObject('src', 'dest');
  const target = api.state.layout.host.default[0][0].tap.macro[0].target;
  assert.equal(api.resolveLayoutObjectTarget(target, 'host', api.layoutObjectIndex()), 'host:__layer__:dest');
});

test('L05 every docked/split/compose/aux/T9 gesture preserves renamed identity', () => {
  const { api } = loadApp();
  const key = () => Object.fromEntries(['tap', 'longPress', 'swipe', 'swipeUp', 'swipeDown'].map(slot => [slot, { macro: [{ type: 'layer', mode: 'to', target: 'src:__layer__:old' }] }]));
  const k = () => ({ type: 'MacroKey', label: '层', ...key(), composeOverride: key() });
  api.state.layout = { src: { default: rows('q'), '__layer__:old': rows('o') }, host: { default: [[k()]], '__variant__:split': [[k()]], __meta__: { aux_bar: { position: 'none', keys: [k()], t9: { keys: [k()] } } } } };
  api.renameLayoutObject('src:__layer__:old', 'new');
  let count = 0;
  const walk = value => {
    if (!value || typeof value !== 'object') return;
    if (value.type === 'layer') { assert.equal(api.resolveLayoutObjectTarget(value.target, 'host', api.layoutObjectIndex()), 'src:__layer__:new'); count++; }
    Object.values(value).forEach(walk);
  };
  walk(api.state.layout.host);
  assert.equal(count, 40);
});

test('L08 strict transfer checks all owners, nonempty rows and duplicate defaults without mutation', () => {
  const { api } = loadApp();
  const invalid = [
    { rime: [] }, { rime: [[]] },
    { rime: { default: rows('q'), '': rows('x') } },
    { rime: { schema: { __meta__: { keyboard_height_percent: 95 } } } },
    { rime: { schema: { __meta__: { keyboard_height_percent_landscape: 9 } } } },
    { rime: { schema: { __meta__: null } } },
    { rime: { schema: { another: rows('q') } } },
    { rime: { '__variant__:split': { __meta__: { future: true } } } },
    { rime: [[{ label: 'missing type' }]] },
    { rime: [[{ type: '', ref: 'rime.KP_Enter' }]] },
    { rime: [[{ type: null, ref: 'rime.KP_Enter' }]] },
    { rime: [[{ ref: 'other' }]] },
    { rime: [[{ type: 'ReturnKey', composeOverride: { tap: { macro: [3] } } }]] },
    { rime: { __meta__: { aux_bar: { position: 'none', t9: { keys: [{ ref: 'bad' }] } } } } },
  ];
  for (const doc of invalid) {
    const before = JSON.stringify(doc);
    assert.throws(() => api.validateLayoutTransfer(doc), before);
    assert.equal(JSON.stringify(doc), before);
  }
  const valid = { rime: { __meta__: { future: [1] }, schema: { __meta__: { keyboard_height_percent: 40, keyboard_height_percent_landscape: '55', candidate_filter_mode: null } } } };
  assert.deepEqual(plain(api.validateLayoutTransfer(valid)), valid);
});

test('L09 only exact missing-type Return ref is compatible and effective override/compose are validated', () => {
  const { api } = loadApp();
  const ref = { ref: 'rime.KP_Enter', override: { label: 'return', composeOverride: { iconSlot: 'keys.return' } } };
  assert.deepEqual(plain(api.validateLayoutTransfer({ rime: [[ref]] })), { rime: [[ref]] });
  for (const override of [
    { iconSlot: 42 }, { displayText: { schema: false } },
    { tap: { macro: ['bad'] } },
    { composeOverride: { iconSlot: 3 } },
    { composeOverride: { composeOverride: {} } },
    { swipe: { up: { macro: ['bad'] } } },
  ]) assert.throws(() => api.validateLayoutTransfer({ rime: [[{ ref: 'rime.KP_Enter', override }]] }));
  assert.doesNotThrow(() => api.validateLayoutTransfer({ rime: [[{ ref: 'rime.KP_Enter', iconSlot: 'outer', override: { iconSlot: 42 } }]] }));
});

test('L06 roots with metadata-only children cannot be renamed or pasted to text_editor', () => {
  const { api } = loadApp();
  api.state.layout = { src: { __meta__: { future: true }, schema: { __meta__: { candidate_filter_mode: 'stroke' } } } };
  const before = JSON.stringify(api.state.layout);
  assert.throws(() => api.renameLayoutObject('src', 'text_editor'), /不支持子布局/);
  assert.throws(() => api.pasteLayoutObject(api.captureLayoutObject('src'), 'text_editor'), /不支持子布局/);
  assert.equal(JSON.stringify(api.state.layout), before);
});

test('L13 explicit none/null aux disable survives copy, rename and transfer JSON', () => {
  const { api } = loadApp();
  for (const disabled of [null, { position: 'none', future: { keep: true }, keys: [macro('src')] }]) {
    api.state.layout = { src: { default: rows('q'), __meta__: { aux_bar: disabled }, schema: { __meta__: { aux_bar: disabled } } } };
    api.pasteLayoutObject(api.captureLayoutObject('src'), 'copy');
    api.renameLayoutObject('copy', 'renamed');
    const out = plain(api.layoutDocumentForTransfer());
    assert.equal(api.getAuxBarConfig('renamed', 'schema'), null);
    assert.equal(out.renamed.__meta__.aux_bar === null, disabled === null);
    if (disabled) {
      assert.equal(out.renamed.schema.__meta__.aux_bar.position, 'none');
      assert.deepEqual(out.renamed.schema.__meta__.aux_bar.future, { keep: true });
    }
  }
});

test('L02 only metadata edits leave owner rowless, but adding rows materializes otherwise rowless root', () => {
  const { api } = loadApp();
  api.state.layout = { meta: { __meta__: { future: true } } };
  api.state.selectedBase = 'meta'; api.state.selectedSubmode = 'default';
  assert.equal(api.getRows().length, 0);
  assert.equal(Object.hasOwn(api.state.layout.meta, 'default'), false);
  api.getWritableRows().push([{ type: 'AlphabetKey', main: 'x' }]);
  assert.equal(api.state.layout.meta.default[0][0].main, 'x');
  assert.deepEqual(plain(api.state.layout.meta.__meta__), { future: true });
});

test('L08 QR and IME shared payload validates before sending; invalid draft cannot normalize away error', () => {
  const { api } = loadApp();
  api.state.layout = { rime: [[{ type: 'AlphabetKey', main: 'q', iconSlot: 12 }]] };
  const before = JSON.stringify(api.state.layout);
  assert.throws(() => api.layoutDocumentForTransfer(), /iconSlot/);
  assert.equal(JSON.stringify(api.state.layout), before);
  api.state.layout = { rime: [[{ ref: 'rime.KP_Enter', override: { composeOverride: { iconSlot: 3 } } }]] };
  assert.throws(() => api.layoutDocumentForTransfer(), /iconSlot/);
});
