const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/theme-preview-bindings.js'), 'utf8'), context);
const { fitHint, keyGroup, findSource } = context.F5aThemePreviewBindings;

test('nine-patch hint anchors stay inside the content and reserve directional lanes', () => {
  const padding = { left: 12, right: 11, top: 16, bottom: 20 };
  const geometry = { width: 100, height: 80, scale: 1, labelHeight: 16, topInset: 4, safeH: 6, directional: true };
  const top = fitHint(padding, { ...geometry, position: 'top-left' });
  const bottom = fitHint(padding, { ...geometry, position: 'bottom-right' });
  assert.equal(top.left, 13); assert.equal(top.top, 17);
  assert.equal(top.width, 75); assert.equal(top.height, 14);
  assert.equal(bottom.top, 45); assert.equal(bottom.top + bottom.height, 59);
  assert.ok(top.top + top.height < bottom.top);
});

test('content with no room hides hints and non-skin keys keep original layout', () => {
  assert.equal(fitHint(null, {}), null);
  assert.equal(fitHint({ left: 20, right: 20, top: 3, bottom: 3 }, { width: 30, height: 15, scale: 1, position: 'top-right', labelHeight: 10 }).hidden, true);
});

test('skin addresses use native keyboard family and source indices', () => {
  assert.equal(keyGroup('Number'), 'number');
  assert.equal(keyGroup('NumberRow'), 'number-row');
  assert.equal(keyGroup('ExpandedCandidate'), 'candidate-navigation');
  assert.equal(keyGroup('rime:anything'), 'text');
  const source = { type: 'AlphabetKey', __workspaceIndex: 2 };
  assert.equal(findSource([[{ __workspaceIndex: 1 }, source]], 0, 2), source);
});
