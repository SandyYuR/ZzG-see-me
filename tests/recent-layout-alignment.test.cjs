const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, loadScript } = require("./dom-app-harness.cjs");
const plain = value => JSON.parse(JSON.stringify(value));

test("打开并保存兼容宏命令时保留源语义和扩展字段", () => {
  const { api } = loadApp();
  const commands = [
    { type: "app", command: "copy", future: { version: 3 } },
    { type: "app", command: "select_all" },
    { type: "app", command: "expand_toolbar" },
    { type: "app", command: "toggle_toolbar_container", args: { container: "common", future: 4 } },
    { type: "app", command: "js.calc" },
    { type: "app", id: "toolbar_folder:common", source: "user" }
  ];
  const steps = api.normalizeMacroStepsForSave(commands.map(api.parseMacroStep));
  assert.equal(api.validateMacroSteps(steps, true), "");
  assert.deepEqual(plain(api.buildMacroActionFromSteps(steps).macro), commands);
  steps[0].keys[0].code = "paste";
  assert.deepEqual(plain(api.buildMacroActionFromSteps(steps).macro[0]), { type: "edit", action: "paste", future: { version: 3 } });
  steps[3].keys[0].code = "clipboard";
  assert.equal(api.buildMacroActionFromSteps(steps).macro[3].id, "clipboard");
});

test("未改语义的宏保留嵌套键引用元数据，改文字保留步骤扩展", () => {
  const { api } = loadApp();
  const source = [
    { type: "tap", keys: [{ fcitx: "a", future: 5 }], sourceNote: "kept" },
    { type: "shortcut", modifier: { fcitx: "Ctrl_L", keyFuture: 8 }, key: { fcitx: "c" }, future: true },
    { type: "text", text: "before", future: { tag: 2 } }
  ];
  const steps = api.normalizeMacroStepsForSave(source.map(api.parseMacroStep));
  const expected = plain(source);
  expected[1].modifiers = [expected[1].modifier];
  delete expected[1].modifier;
  assert.deepEqual(plain(api.buildMacroActionFromSteps(steps).macro), expected);
  steps[2].text = "after";
  assert.deepEqual(plain(api.buildMacroActionFromSteps(steps).macro[2]), { type: "text", text: "after", future: { tag: 2 } });
});

test("普通键长按菜单引用不会被键型归一化删除，占位键拒绝手势", () => {
  const { api } = loadApp();
  for (const type of ["AlphabetKey", "ReturnKey", "BackspaceKey", "SpaceKey", "MacroKey"]) {
    const key = { type, main: "a", alt: "1", label: "工具", longPress: { popupKey: "missing-but-retained" }, future: 42 };
    api.normalizeDraftForSaveByAppRules(key);
    assert.deepEqual(plain(key.longPress), { popupKey: "missing-but-retained" });
    assert.equal(key.future, 42);
  }
  const placeholder = { type: "PlaceholderKey", longPress: { popupKey: "tools" } };
  api.normalizeDraftForSaveByAppRules(placeholder);
  assert.equal(placeholder.longPress, undefined);
});

test("工具栏文件夹过滤全局重复和嵌套成员，并在首项改变时取消 tapFirst", () => {
  const tb = loadScript("toolbar-preview.js").window.F5aToolbarPreview;
  const buttons = [
    { id: "undo" },
    { id: "common", tapFirst: true, members: [{ id: "undo" }, { id: "copy" }, { id: "paste" }, { id: "nested", members: [{ id: "redo" }] }, { id: "common" }] },
    { id: "copy" }, { id: "more" }
  ];
  const result = plain(tb.visibleButtons(buttons));
  assert.deepEqual(result.map(b => b.id), ["undo", "common"]);
  assert.deepEqual(result[1].members.map(b => b.id), ["copy", "paste"]);
  assert.equal(result[1].tapFirst, false);
  assert.equal(buttons[1].members.length, 5);
  assert.match(tb.render({ show: true, buttons: result, position: 75 }), /data-kb-tb-folder="common"/);
  assert.match(tb.renderFolder(result[1]), /data-kb-tb-btn="copy"/);
  assert.doesNotMatch(tb.renderFolder(result[1]), /data-kb-tb-folder=/);
});

test("工具栏位置及文件夹字段校验失败时不会替换已载入配置", () => {
  const { api } = loadApp();
  const config = { kawaiiBarButtons: [{ id: "tools", members: [{ id: "copy" }], tapFirst: true }], statusAreaButtons: [], kawaiiBarPosition: 0, future: true };
  api.setToolbarPreviewLayout(config);
  const before = JSON.stringify(api.state.previewButtonsLayout);
  for (const patch of [{ kawaiiBarPosition: 101 }, { kawaiiBarPosition: -1 }, { kawaiiBarPosition: 1.5 }, { kawaiiBarButtons: [{ id: "tools", members: "bad" }] }, { kawaiiBarButtons: [{ id: "tools", tapFirst: 1 }] }]) {
    assert.throws(() => api.setToolbarPreviewLayout({ ...config, ...patch }));
    assert.equal(JSON.stringify(api.state.previewButtonsLayout), before);
  }
});
