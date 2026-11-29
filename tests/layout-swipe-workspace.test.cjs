const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./dom-app-harness.cjs');

const plain = value => JSON.parse(JSON.stringify(value));
const action = text => ({ macro: [{ type: 'text', text }] });

function dialogs(registry) {
  for (const id of ['layout-swipe-menu', 'layout-key-dialog', 'layout-key-macro-dialog', 'layout-key-macro-event-dialog']) {
    const node = registry.get(id);
    node.showModal = () => { node.open = true; };
    node.close = () => { node.open = false; node.dispatch('close'); };
  }
}

test('上下滑同时交换完整载荷、单侧字段和合成态；无配置或等效时保持原键', () => {
  const { api } = loadApp();
  const up = { extension: { id: 42 }, macro: [{ type: 'plugin-step', opaque: ['原样', 9] }] };
  for (const type of ['MacroKey', 'CapsKey', 'LayoutSwitchKey', 'SymbolKey', 'ReturnKey', 'BackspaceKey', 'StickyModifierKey']) {
    const key = { type, swipeUp: up, swipeDownLabel: ' 下 ', longPress: action('hold'), tap: action('tap'),
      rowHeightPercent: 23.4, splitAfter: true, splitRowDisabled: true, modifier: 'ctrl', vendor: [3],
      composeOverride: { swipeDown: action('override'), independentColor: true, unknown: { deep: 1 } } };
    const snapshot = structuredClone(key);
    const swapped = api.swappedSwipeKey(key);
    assert.deepEqual(key, snapshot);
    assert.strictEqual(swapped.swipeDown, up);
    assert.equal(swapped.swipeUpLabel, ' 下 ');
    assert.ok(!('swipeUp' in swapped) && !('swipeDownLabel' in swapped));
    assert.deepEqual(plain(swapped.composeOverride), { swipeUp: action('override'), independentColor: true, unknown: { deep: 1 } });
    assert.deepEqual(plain(api.swappedSwipeKey(swapped)), snapshot);
  }
  for (const type of ['AlphabetKey', 'SpaceKey', 'NumPadKey', 'PlaceholderKey', 'FutureType']) {
    assert.equal(api.swappedSwipeKey({ type, swipeUp: up, swipe: action('legacy'), swipeLabel: 'x' }, true), null);
  }
  const nested = { type: 'MacroKey', swipeUpLabel: 'nested', composeOverride: { swipeUpLabel: 'not recursive' } };
  const override = api.swappedSwipeKey({ type: 'SpaceKey', swipe: action('space'), composeOverride: nested });
  assert.deepEqual(plain(override.composeOverride), { type: 'MacroKey', swipeDownLabel: 'nested', composeOverride: { swipeUpLabel: 'not recursive' } });
  assert.deepEqual(plain(override.swipe), action('space'));
  assert.equal(api.swappedSwipeKey({ type: 'MacroKey', composeOverride: { type: null, swipeUp: up } }), null);
  assert.equal(api.swappedSwipeKey({ type: 'MacroKey', swipeUp: { macro: [] }, swipeDownLabel: ' ' }), null);
  assert.equal(api.swappedSwipeKey({ type: 'MacroKey', swipeUp: up, swipeDown: { macro: up.macro, extension: up.extension } }), null);
});

test('旧单槽仅在方向明确时迁移；混合载荷沿实际方向处理，遮蔽字段与未知键保留', () => {
  const { api } = loadApp();
  const old = { type: 'MacroKey', label: 'L', swipe: action('old'), altLabel: '旧', vendor: { keep: true } };
  assert.deepEqual(plain(api.normalizeLayoutObject({ default: [[structuredClone(old)]] }).default[0][0]), old);
  assert.equal(api.swipeKeyNeedsOrigin(old), true);
  assert.throws(() => api.swappedSwipeKey(old), /原来对应的方向/);
  for (const [wasUp, field] of [[true, 'swipeDown'], [false, 'swipeUp']]) {
    const value = api.swappedSwipeKey(old, wasUp);
    assert.deepEqual(plain(value[field]), action('old'));
    assert.equal(value[field + 'Label'], '旧');
    assert.ok(!('altLabel' in value) && !('swipe' in value));
  }
  const mixed = { ...old, swipeUpLabel: '显式', composeOverride: { type: 'StickyModifierKey', modifier: 'ctrl', swipeLabel: '旧提示' } };
  assert.equal(api.swipeKeyNeedsOrigin(mixed), true, '合成键自有的旧单槽也要确认');
  const result = api.swappedSwipeKey(mixed, false);
  assert.equal(result.swipeDownLabel, '显式');
  assert.equal(result.altLabel, '旧', '显式字段遮蔽的原文不能吞掉');
  assert.deepEqual(plain(result.swipeDown), action('old'), '基础键仅有上方线索，优先于外部默认方向');
  assert.equal(result.composeOverride.swipeUpLabel, '旧提示');
  const future = { type: 'FutureType', label: 'keep', swipeUp: action('untouched'), vendor: 9 };
  assert.deepEqual(plain(api.normalizeLayoutObject({ default: [[structuredClone(future)]] }).default[0][0]), future);
});

test('整行只改当前分体行；取消、陈旧菜单、撤销和重做不污染普通排列或辅助栏', () => {
  const { api, registry } = loadApp();
  dialogs(registry);
  const base = { type: 'MacroKey', label: 'A', tap: action('tap'), swipeUp: action('up'), swipeDownLabel: '下', custom: [1] };
  const old = { type: 'MacroKey', label: 'B', swipe: action('old') };
  api.state.layout = { rime: { default: [[structuredClone(base)]], '__variant__:split': [[base, old]],
    __meta__: { aux_bar: { position: 'top', keys: [[structuredClone(base)]] } } } };
  Object.assign(api.state, { selectedBase: 'rime', selectedSubmode: 'default', editingSplit: true });
  const before = plain(api.state.layout);
  api.commitHistorySnapshot();
  api.openRowSwipeMenu(0);
  assert.equal(registry.get('layout-swipe-menu-origin-row').hidden, false);
  assert.equal(api.applySwipeMenu(), false);
  assert.deepEqual(plain(api.state.layout), before);
  registry.get('layout-swipe-menu').close();
  api.openRowSwipeMenu(0);
  api.state.editingSplit = false;
  assert.equal(api.applySwipeMenu(), false, '不得写入切换后的普通排列');
  api.state.editingSplit = true;
  api.openRowSwipeMenu(0);
  registry.get('layout-swipe-menu-origin').value = 'down';
  assert.equal(api.applySwipeMenu(), true);
  const after = plain(api.state.layout);
  assert.deepEqual(after.rime.default, before.rime.default);
  assert.deepEqual(after.rime.__meta__, before.rime.__meta__);
  assert.deepEqual(after.rime['__variant__:split'][0][0].swipeDown, action('up'));
  assert.deepEqual(after.rime['__variant__:split'][0][1].swipeUp, action('old'));
  api.undo(); assert.deepEqual(plain(api.state.layout), before);
  api.redo(); assert.deepEqual(plain(api.state.layout), after);
});

test('完整按键表单分组：选择旧方向不写草稿，编辑或回填仅改本地待保存内容', () => {
  const { api, registry } = loadApp();
  dialogs(registry);
  const source = { type: 'MacroKey', label: 'M', tap: action('tap'), swipe: action('legacy'), altLabel: '以前',
    longPress: action('hold'), extra: 'keep' };
  api.state.layout = { default: [[source]] };
  api.keyDialogState.draft = structuredClone(source);
  api.refreshMacroSwipeGroups();
  assert.equal(registry.get('layout-key-group-up-edit').disabled, true);
  registry.get('layout-key-group-origin').value = 'up';
  api.refreshMacroSwipeGroups();
  assert.equal(registry.get('layout-key-group-up-label').value, '以前');
  assert.match(registry.get('layout-key-group-up-summary').textContent, /legacy/);
  assert.deepEqual(plain(api.keyDialogState.draft), source);
  api.editGroupedSwipeLabel('down', '新标签');
  api.openMacroEventEditor('swipeDown', true);
  assert.equal(api.state.macroEventEditor.eventName, 'swipeDown');
  api.state.macroEventEditor.steps = [{ type: 'text', text: 'new', keys: [] }];
  api.saveMacroEventEditor();
  assert.equal(registry.get('layout-key-macro-event-dialog').open, false);
  assert.notEqual(registry.get('layout-key-macro-dialog').open, true);
  assert.equal(registry.get('layout-key-group-down-label').value, '新标签');
  assert.match(registry.get('layout-key-group-down-summary').textContent, /new/);
  const draft = plain(api.keyDialogState.draft);
  assert.deepEqual(draft.swipeUp, source.swipe);
  assert.equal(draft.swipeUpLabel, '以前');
  assert.deepEqual(draft.swipeDown, action('new'));
  assert.deepEqual(draft.tap, source.tap);
  assert.deepEqual(draft.longPress, source.longPress);
  assert.equal(draft.extra, 'keep');
  assert.deepEqual(plain(api.state.layout), { default: [[source]] });
  api.openFullKeySwipeMenu();
  assert.equal(api.applySwipeMenu(), true);
  assert.equal(registry.get('layout-key-group-up-label').value, '新标签');
  assert.match(registry.get('layout-key-group-up-summary').textContent, /new/);
  assert.deepEqual(plain(api.state.layout), { default: [[source]] });
});
