const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { appAssets } = require('./app-source.cjs');
const { loadApp } = require('./dom-app-harness.cjs');

const fixturePath = path.join(appAssets, 'keyboard_layouts', 'TextKeyboardLayout.水彩.json');
const watercolor = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const alpha = (main, geometry = {}) => ({ type: 'AlphabetKey', main, ...geometry });

function editor(layout, options = {}) {
  const { api } = loadApp();
  Object.assign(api.state, {
    layout, selectedBase: 'editor', selectedSubmode: 'default',
    previewKbToolbar: false, previewOrientation: 'auto', previewSplit: false, editingSplit: false, ...options,
  });
  api.state.themeAppSync.keyHGap = 0;
  api.state.themeAppSync.keyVGap = 0;
  return api;
}

function almost(actual, expected, msg) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `${msg}: ${actual} != ${expected}`);
}

test('原生水彩 editor 按 26 列 × 4 行绘制，保留 15 个源码地址并忽略分体、权重和行高', () => {
  const fixture = structuredClone(watercolor);
  const before = JSON.stringify(fixture);
  const canvas = editor(fixture).resolveCanvasPreviewGeometry(596);
  const keys = canvas.keys.filter(key => !key.auxiliary);
  assert.equal(keys.length, 15);
  assert.equal(keys[0].themeKeyAddress, 'text/1/1');
  assert.equal(keys[2].themeKeyAddress, 'text/1/3');
  const colWidth = keys[0].keyW / 6;
  const rowHeight = canvas.mainHeight / 4;
  const startX = keys[0].keyX;
  const startY = keys[0].keyY;
  for (const key of keys) {
    const [, rowNumber, keyNumber] = key.themeKeyAddress.split('/');
    const row = Number(rowNumber) - 1;
    const source = fixture.editor[row][Number(keyNumber) - 1];
    almost(key.keyX, startX + source.column * colWidth, `${key.themeKeyAddress} x`);
    almost(key.keyY, startY + row * rowHeight, `${key.themeKeyAddress} y`);
    almost(key.keyW, (source.columnSpan ?? 1) * colWidth, `${key.themeKeyAddress} width`);
    almost(key.keyH, (source.rowSpan ?? 1) * rowHeight, `${key.themeKeyAddress} height`);
  }
  almost(keys.at(-1).keyX + keys.at(-1).keyW, startX + 26 * colWidth, '26 列的最右边界');
  assert.equal(JSON.stringify(fixture), before, '渲染不修改导入布局');

  fixture.editor[0][0].weight = 0.9;
  fixture.editor[0][0].rowHeightPercent = 70;
  fixture.editor[0][1].splitAfter = true;
  fixture.editor = { default: fixture.editor, '__variant__:split': [[alpha('not the grid')]] };
  const api = editor(fixture);
  const withoutSplit = api.resolveCanvasPreviewGeometry(900);
  api.state.previewSplit = true;
  const withSplit = api.resolveCanvasPreviewGeometry(900);
  assert.deepEqual(withSplit, withoutSplit, '即使工具栏原来开启分体，也使用当前编辑网格及竖屏默认值');
  assert.equal(withSplit.keys.length, 15);
  assert.equal(withSplit.width, canvas.width);
  for (const [index, key] of withSplit.keys.entries()) {
    almost(key.keyX - withSplit.canvasX, keys[index].keyX - canvas.canvasX, 'weight 不改变列坐标');
    almost(key.keyY, keys[index].keyY, 'rowHeightPercent 不改变行坐标');
    almost(key.keyW, keys[index].keyW, 'weight 不改变宽度');
    almost(key.keyH, keys[index].keyH, 'rowHeightPercent 不改变高度');
  }
});

test('网格允许空行和空单元格，支持默认跨度及十进制整数文本', () => {
  const api = editor({ editor: [
    [alpha('left', { column: '0', rowSpan: '2' }), alpha('right', { column: '3e0', columnSpan: null })],
    [],
    [alpha('last', { column: 1, columnSpan: '2.0' })],
  ] });
  const { keys, mainHeight } = api.resolveCanvasPreviewGeometry(596);
  const [left, right, last] = keys;
  assert.equal(keys.length, 3);
  almost(left.keyH, mainHeight * 2 / 3, '空行也占一条网格轨道');
  almost(right.keyX - left.keyX, left.keyW * 3, '未占用列留空');
  almost(last.keyY - left.keyY, left.keyH, '第三行从两行以后开始');
  almost(last.keyW, left.keyW * 2, '两列宽');
  assert.equal(last.themeKeyAddress, 'text/3/1');
});

test('任一网格字段都启用严格校验，非法网格不会作为普通布局导出', () => {
  const rejected = [
    [[alpha('a', { rowSpan: 1 })], /第 1 行、第 1 键.*column 必填/],
    [[alpha('a', { column: 0 }), alpha('b')], /第 1 行、第 2 键.*column 必填/],
    [[alpha('a', { column: 1.5 })], /column 必填/],
    [[alpha('a', { column: true })], /column 必填/],
    [[alpha('a', { column: 128 })], /column 必填/],
    [[alpha('a', { column: 127, columnSpan: 2 })], /columnSpan/],
    [[alpha('a', { column: 0, columnSpan: 0 })], /columnSpan/],
    [[alpha('a', { column: 0, rowSpan: 2 })], /rowSpan/],
    [[alpha('a', { column: 0, columnSpan: 2 }), alpha('b', { column: 1 })], /第 1 行、第 2 键.*重叠/],
    [[{ type: 'PlaceholderKey', column: 0 }], /键型不受/],
  ];
  for (const [row, message] of rejected) {
    assert.throws(() => editor({ editor: [row] }).resolveCanvasPreviewGeometry(596), message);
  }
  const rowspanOverlap = [
    [alpha('a', { column: 0, rowSpan: 2 })],
    [alpha('b', { column: 0 })],
  ];
  assert.throws(() => editor({ editor: rowspanOverlap }).resolveCanvasPreviewGeometry(596), /第 2 行、第 1 键.*重叠/);
  const tooManyRows = [[alpha('a', { column: 0 })], ...Array.from({ length: 32 }, () => [])];
  assert.throws(() => editor({ editor: tooManyRows }).resolveCanvasPreviewGeometry(596), /最多支持 32 行/);
  const tooManyKeys = Array.from({ length: 5 }, () => Array.from({ length: 103 }, (_, column) => alpha('a', { column })));
  assert.throws(() => editor({ editor: tooManyKeys }).resolveCanvasPreviewGeometry(596), /最多支持 512 个按键/);
});

test('普通布局保留权重，旧 text_editor 仍走原有触控板导出路径', () => {
  const { keys } = editor({ editor: [[alpha('a', { weight: 0.25 }), alpha('b', { weight: 0.75 })]] })
    .resolveCanvasPreviewGeometry(596);
  almost(keys[1].keyW, keys[0].keyW * 3, '普通布局仍按权重分配');
  const legacy = editor(watercolor, { selectedBase: 'text_editor', previewSplit: true }).resolveCanvasPreviewGeometry(596);
  assert.match(legacy.notice, /不包含光标触控板/);
  assert.ok(legacy.keys.length > 0);
});
