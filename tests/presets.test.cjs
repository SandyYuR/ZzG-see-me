/* 输入法 app 内置资源的落地核对:预置数据与目录构成。
 *
 * 三层证据:
 *  1 生成物与源逐字段一致(调 gen-presets.cjs --verify,退出码即结论);
 *  2 运行时目录构成(装载真实 app.js,数主题/图标主题/符号目录);
 *  3 逐字段抽查(把运行时目录里的颜色与源 JSON 对照,不是只看条数)。
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadApp } = require('./dom-app-harness.cjs');

const ROOT = path.join(__dirname, '..');
const { appAssets: ASSETS } = require('./app-source.cjs');

const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

test('预置生成物与 app 内置资源逐字段一致(gen-presets --verify)', () => {
  const out = execFileSync(process.execPath, [path.join(__dirname, 'gen-presets.cjs'), '--verify'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const summary = JSON.parse(out);
  assert.deepEqual(summary.diffs, [], '生成物与源存在差异');
  assert.equal(summary.themes, 15);
  assert.equal(summary.iconThemes, 12);
  assert.deepEqual(summary.iconKeys, [71, 114, 114, 114, 114, 103, 114, 114, 114, 114, 46, 39]);
  assert.equal(summary.themeTokens, 21);
});

test('运行时主题目录 = 9 个本地预设 + 15 个 app 内置及完整包变体', () => {
  const { api } = loadApp();
  const catalog = api.state.themeCatalog;
  assert.equal(catalog.length, 24, `主题目录应为 24 项,实际 ${catalog.length}`);
  const appItems = catalog.filter((t) => t.id.startsWith('app-'));
  assert.deepEqual(Array.from(appItems, t => t.name), [
    'GitHub Dark Dim', 'Industrial Orange Light', 'isGboard', 'Sage Journey', '森林集·write', '长日将烬',
    'Braun Minimal Light', 'Braun Minimal Dark', '焦糖·浅色', '焦糖·深色', '普蓝', '普蓝·深色', '水彩', 'WeChat Light', 'WeChat Dark'
  ]);
  appItems.forEach((t) => assert.equal(t.builtin, true, `${t.name} 应为内置(不可编辑)`));
  // 本地预设未被替换,仍全部在册
  ['MaterialLight', 'MaterialDark', 'PixelLight', 'PixelDark', 'NordLight', 'NordDark', 'DeepBlue', 'Monokai', 'AMOLEDBlack']
    .forEach((name) => assert.ok(catalog.some((t) => t.name === name), `本地预设 ${name} 丢失`));
});

test('运行时图标主题目录 = 1 个空壳 + 12 个 app 内置', () => {
  const { api } = loadApp();
  const catalog = api.state.iconThemeCatalog;
  assert.equal(catalog.length, 13, `图标主题目录应为 13 项,实际 ${catalog.length}`);
  const appItems = catalog.filter((t) => t.id.startsWith('app-icon-'));
  assert.deepEqual(Array.from(appItems, t => t.name), [
    '普蓝', '松影线稿', '松影线稿·文楷版', '林间手札', '林间手札·文楷版', '水彩',
    '秋林拾色', '秋林拾色·文楷版', '苔色漫游', '苔色漫游·文楷版', '谷歌', '长日将烬'
  ]);
  appItems.forEach((t) => {
    assert.equal(t.builtin, true, `${t.name} 应为内置(不可编辑)`);
    assert.ok(Object.keys(t.icons).length > 0, `${t.name} 应带图标字典`);
    assert.ok(typeof t.thumbnailSvg === 'string' && t.thumbnailSvg.length > 0, `${t.name} 应带缩略图 SVG`);
  });
});

test('app 内置主题的明暗来自 app 的 isDark,不靠名字猜', () => {
  const { api } = loadApp();
  const catalog = api.state.themeCatalog.filter((t) => t.id.startsWith('app-'));
  const source = read('data/theme-presets.json');
  source.forEach((src) => {
    const got = catalog.find((t) => t.name === src.name);
    assert.ok(got, `运行时缺少主题 ${src.name}`);
    assert.equal(got.isDark, src.isDark, `${src.name} 明暗与 app 声明不一致`);
  });
});

test('app 内置主题的 21 个 token 色值与源 JSON 全等', () => {
  const { api } = loadApp();
  const catalog = api.state.themeCatalog.filter((t) => t.id.startsWith('app-'));
  const source = read('data/theme-presets.json');
  assert.equal(source.length, 15);
  source.forEach((src) => {
    const got = catalog.find((t) => t.name === src.name);
    assert.ok(got, `运行时缺少主题 ${src.name}`);
    // f5a 的主题模型只覆盖 App 的 21 个 token；水彩/普蓝多出的 waterRippleColor 只影响涟漪，不参与预览。
    const gotKeys = Object.keys(got.colors).filter((k) => k !== 'waterRippleColor').sort();
    const srcKeys = Object.keys(src.colors).filter((k) => k !== 'waterRippleColor').sort();
    assert.deepEqual(gotKeys, srcKeys, `${src.name} token 键集不一致`);
    srcKeys.forEach((k) => {
      assert.equal(got.colors[k], src.colors[k], `${src.name}.${k} 色值不一致`);
    });
  });
});

test('符号目录三份数据与 app assets 逐组一致', () => {
  if (!fs.existsSync(ASSETS)) return; // 无输入法工程时跳过(校验器已覆盖生成物)
  ['symbols', 'emoji', 'kaomoji'].forEach((kind) => {
    const src = JSON.parse(fs.readFileSync(path.join(ASSETS, 'symbols', `${kind}.json`), 'utf8'));
    const got = read(`data/${kind}.json`);
    assert.equal(got.multiLine, !!src.multiLine, `${kind} multiLine 不一致`);
    assert.equal(got.groups.length, src.groups.length, `${kind} 组数不一致`);
    src.groups.forEach((g, i) => {
      assert.deepEqual(got.groups[i].names, g.names, `${kind} 第 ${i + 1} 组组名不一致`);
      assert.deepEqual(got.groups[i].symbols, g.symbols, `${kind} 第 ${i + 1} 组条目不一致`);
    });
  });
});

test('符号三份数据规模符合 app assets 实测(63/10/21 组)', () => {
  const sizes = { symbols: 63, emoji: 10, kaomoji: 21 };
  Object.entries(sizes).forEach(([kind, groups]) => {
    const got = read(`data/${kind}.json`);
    assert.equal(got.groups.length, groups, `${kind} 组数应为 ${groups}`);
    assert.ok(got.groups.every((g) => Array.isArray(g.symbols)), `${kind} 每组都应有 symbols 数组`);
    assert.ok(got.groups.every((g) => g.names && Object.keys(g.names).length > 0), `${kind} 每组都应有组名`);
  });
});
