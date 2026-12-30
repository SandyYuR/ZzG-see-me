#!/usr/bin/env node
/**
 * 从中州鹅输入法的内置资源生成网页编辑器的预置数据。
 *
 * 产出(全部可重跑,内容确定性):
 *   data/theme-presets.json        内置主题(21 色 token,十进制 int32 ARGB)
 *   data/icon-theme-presets.json   内置图标主题(含图标、缩略图和主题设置)
 *   data/symbols.json              app 的符号目录
 *   data/emoji.json                app 的表情目录
 *   data/kaomoji.json              app 的颜文字目录
 *   js/builtin-presets.js          上述主题/图标主题的内嵌副本(供 file:// 下直接用)
 *   js/symbol-data.js              上述符号目录的内嵌副本
 *
 * 用法:
 *   node tests/gen-presets.cjs            生成
 *   node tests/gen-presets.cjs --themes-only   仅生成主题和图标主题,仍核验所有产物
 *   node tests/gen-presets.cjs --verify   只校验现有产物与源一致,不写文件
 *
 * 源目录可用环境变量 FXR_ASSETS 覆盖;默认按工作区相对路径解析。
 */
"use strict";

const fs = require("fs");
const path = require("path");

const REPO = path.resolve(__dirname, "..");
const { appAssets: ASSETS } = require("./app-source.cjs");

const { collectFinalResources } = require("./final-resources.cjs");
const FINAL = collectFinalResources(ASSETS);

const VERIFY = process.argv.includes("--verify");

const THEME_META_KEYS = ["name", "isDark", "backgroundImage", "version"];
const SYMBOL_FILES = ["symbols", "emoji", "kaomoji"];
const ICON_META_KEYS = ["dark_icons", "toolbar_icon_scale", "key_icon_scale", "space_icon_scale", "disabled_categories"];
const SEARCH_NOTICES = ["emoji-search-LICENSE.txt", "emoji-search-SOURCE.txt"];

function iconMetadata(raw) {
  return { toolbar_icon_scale: raw.toolbar_icon_scale ?? 1, key_icon_scale: raw.key_icon_scale ?? 1,
    space_icon_scale: raw.space_icon_scale ?? null, disabled_categories: raw.disabled_categories || [] };
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function listJson(dir) {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
}

/** 收集主题预置,保持 app 的文件名字典序 */
function collectThemePresets() {
  const dir = path.join(ASSETS, "themes");
  return listJson(dir).map(file => ({...readJson(path.join(dir,file)), file})).concat(FINAL.themes).map((raw) => {
    const file = raw.file;
    const colors = {};
    Object.keys(raw)
      .filter((k) => !THEME_META_KEYS.includes(k) && !["file", "previewResources", "themeArchive"].includes(k) && /Color$/.test(k))
      .sort()
      .forEach((k) => { colors[k] = raw[k]; });
    return {
      file,
      name: raw.name,
      isDark: !!raw.isDark,
      backgroundImage: raw.backgroundImage || "",
      version: raw.version,
      colors,
      themeFields: Object.fromEntries(Object.entries(raw).filter(([k]) => !THEME_META_KEYS.includes(k) && !["file", "previewResources", "themeArchive"].includes(k) && !/Color$/.test(k))),
      ...(raw.previewResources ? { previewResources: raw.previewResources } : {}),
      ...(raw.themeArchive ? { themeArchive: raw.themeArchive } : {}),
    };
  });
}

/** 收集图标主题预置 */
function collectIconThemePresets() {
  const dir = path.join(ASSETS, "icon_themes");
  return listJson(dir).map((file) => {
    const raw = readJson(path.join(dir, file));
    return {
      ...raw,
      ...iconMetadata(raw),
      file,
      name: raw.name,
      version: raw.version,
      thumbnail_svg: raw.thumbnail_svg || "",
      icons: raw.icons || {},
    };
  });
}

/** 收集符号目录,转成 f5a 侧使用的小驼峰字段 */
function collectSymbolCatalog(kind) {
  const raw = readJson(path.join(ASSETS, "symbols", `${kind}.json`));
  return {
    ...raw,
    multiLine: !!raw.multiLine,
    groups: (raw.groups || []).map((g) => ({
      ...g,
      names: { ...(g.names || {}) },
      symbols: [...(g.symbols || [])],
    })),
  };
}

function writeJson(rel, obj) {
  const p = path.join(REPO, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + "\n");
  return p;
}

function writeText(rel, text) {
  const p = path.join(REPO, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return p;
}

/** 读文本并把 CRLF 归一成 LF:app 资源在 Windows 工作区是 CRLF,产物固定 LF,两边同源。 */
function readTextLF(p) {
  return fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
}

function banner(src, extra) {
  return [
    "/* 由 tests/gen-presets.cjs 从输入法 app 内置资源生成,请勿手改。",
    ` * 源:${src}`,
    ` * 重新生成:node tests/gen-presets.cjs`,
    extra ? ` * ${extra}` : null,
    " */",
  ].filter(Boolean).join("\n");
}

function buildBuiltinPresetsJs(themes, iconThemes) {
  const themesJson = JSON.stringify(themes.map((t) => ({
    themeFields: t.themeFields, ...(t.previewResources ? {previewResources:t.previewResources}:{}), ...(t.themeArchive ? {themeArchive:t.themeArchive}:{}),
    name: t.name, isDark: t.isDark, backgroundImage: t.backgroundImage, version: t.version, colors: t.colors,
  })), null, 2);
  const iconsJson = JSON.stringify(iconThemes.map((t) => ({
    ...Object.fromEntries(Object.entries(t).filter(([key]) => key !== "file" && key !== "thumbnail_svg")),
    name: t.name, version: t.version, thumbnailSvg: t.thumbnail_svg, icons: t.icons,
  })), null, 2);
  return `${banner("bundled/themes/ + bundled/icon_themes/", `${themes.length} 主题 / ${iconThemes.length} 图标主题`)}

"use strict";

(function (root) {
  var THEMES = ${themesJson};

  var ICON_THEMES = ${iconsJson};

  root.F5A_BUILTIN_PRESETS = { themes: THEMES, iconThemes: ICON_THEMES };
  // 浏览器里 window === globalThis;测试沙箱里两者是不同对象,两处都挂。
  var G = typeof globalThis !== "undefined" ? globalThis : root;
  if (G !== root) G.F5A_BUILTIN_PRESETS = root.F5A_BUILTIN_PRESETS;
})(typeof window !== "undefined" ? window : globalThis);
`;
}

function buildSymbolDataJs(catalogs, emojiSearch) {
  return `${banner("bundled/symbols/", SYMBOL_FILES.map((k) => `${k} ${catalogs[k].groups.length} 组`).join(" / "))}

"use strict";

(function (root) {
  var DATA = ${JSON.stringify(catalogs, null, 2)};

  root.F5A_SYMBOL_DATA = DATA;
  root.F5A_EMOJI_SEARCH = ${JSON.stringify(emojiSearch)};
  // 浏览器里 window === globalThis;测试沙箱里两者是不同对象,两处都挂。
  var G = typeof globalThis !== "undefined" ? globalThis : root;
  if (G !== root) {
    G.F5A_SYMBOL_DATA = root.F5A_SYMBOL_DATA;
    G.F5A_EMOJI_SEARCH = root.F5A_EMOJI_SEARCH;
  }
})(typeof window !== "undefined" ? window : globalThis);
`;
}

function stableStringify(obj) {
  return JSON.stringify(obj);
}

/** 逐字段比对,返回差异描述数组(空数组 = 完全一致) */
function diffThemePresets(source, produced) {
  const diffs = [];
  if (source.length !== produced.length) diffs.push(`主题条数 源=${source.length} 产物=${produced.length}`);
  source.forEach((src, i) => {
    const got = produced[i];
    if (!got) { diffs.push(`缺少主题 ${src.name}`); return; }
    ["name", "isDark", "backgroundImage", "version"].forEach((k) => {
      if (!Object.is(src[k], got[k])) diffs.push(`主题 ${src.name}.${k} 源=${JSON.stringify(src[k])} 产物=${JSON.stringify(got[k])}`);
    });
    for (const key of ["themeFields", "previewResources", "themeArchive"]) if (stableStringify(src[key]) !== stableStringify(got[key])) diffs.push(`主题 ${src.name}.${key} 不一致`);
    const srcKeys = Object.keys(src.colors).sort();
    const gotKeys = Object.keys(got.colors || {}).sort();
    if (stableStringify(srcKeys) !== stableStringify(gotKeys)) {
      diffs.push(`主题 ${src.name} token 键集不一致`);
      return;
    }
    srcKeys.forEach((k) => {
      if (!Object.is(src.colors[k], got.colors[k])) {
        diffs.push(`主题 ${src.name}.${k} 源=${src.colors[k]} 产物=${got.colors[k]}`);
      }
    });
  });
  return diffs;
}

function diffIconThemePresets(source, produced) {
  const diffs = [];
  if (source.length !== produced.length) diffs.push(`图标主题条数 源=${source.length} 产物=${produced.length}`);
  source.forEach((src, i) => {
    const got = produced[i];
    if (!got) { diffs.push(`缺少图标主题 ${src.name}`); return; }
    ["name", "version"].forEach((k) => {
      if (!Object.is(src[k], got[k])) diffs.push(`图标主题 ${src.name}.${k} 源=${JSON.stringify(src[k])} 产物=${JSON.stringify(got[k])}`);
    });
    ICON_META_KEYS.forEach((key) => {
      if (stableStringify(src[key]) !== stableStringify(got[key])) diffs.push(`图标主题 ${src.name}.${key} 不一致`);
    });
    const srcSvg = src.thumbnail_svg;
    const gotSvg = got.thumbnail_svg;
    if (srcSvg !== gotSvg) diffs.push(`图标主题 ${src.name}.thumbnail_svg 不一致(${srcSvg.length} vs ${String(gotSvg).length} 字符)`);
    const srcKeys = Object.keys(src.icons).sort();
    const gotKeys = Object.keys(got.icons || {}).sort();
    if (stableStringify(srcKeys) !== stableStringify(gotKeys)) {
      diffs.push(`图标主题 ${src.name} 图标键集不一致:源 ${srcKeys.length} 键 / 产物 ${gotKeys.length} 键`);
      return;
    }
    srcKeys.forEach((k) => {
      if (src.icons[k] !== got.icons[k]) diffs.push(`图标主题 ${src.name}.icons[${k}] SVG 内容不一致`);
    });
  });
  return diffs;
}

function diffSymbolCatalog(kind, source, produced) {
  const diffs = [];
  const metadata = value => Object.fromEntries(Object.entries(value).filter(([key]) => key !== "groups"));
  if (stableStringify(metadata(source)) !== stableStringify(metadata(produced))) diffs.push(`${kind} 目录元数据不一致`);
  if (source.multiLine !== produced.multiLine) diffs.push(`${kind}.multiLine 源=${source.multiLine} 产物=${produced.multiLine}`);
  if (source.groups.length !== produced.groups.length) {
    diffs.push(`${kind} 组数 源=${source.groups.length} 产物=${produced.groups.length}`);
    return diffs;
  }
  source.groups.forEach((g, i) => {
    const got = produced.groups[i];
    const groupMetadata = value => Object.fromEntries(Object.entries(value).filter(([key]) => key !== "names" && key !== "symbols"));
    if (stableStringify(groupMetadata(g)) !== stableStringify(groupMetadata(got))) diffs.push(`${kind} 第 ${i + 1} 组元数据不一致`);
    if (stableStringify(g.names) !== stableStringify(got.names)) diffs.push(`${kind} 第 ${i + 1} 组 names 不一致`);
    if (stableStringify(g.symbols) !== stableStringify(got.symbols)) {
      diffs.push(`${kind} 第 ${i + 1} 组 symbols 不一致(${g.symbols.length} vs ${got.symbols.length})`);
    }
  });
  return diffs;
}

function readProducedJson(rel) {
  const p = path.join(REPO, rel);
  if (!fs.existsSync(p)) return null;
  return readJson(p);
}

/** 从生成的 JS 里取回内嵌对象,确保 JS 与 JSON 两份产物同源一致 */
function readEmbedded(rel, globalName, key) {
  const p = path.join(REPO, rel);
  if (!fs.existsSync(p)) return null;
  const sandbox = {};
  // 生成文件只是给挂点赋值,在受控沙箱里执行即可取回对象
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  new Function("window", "globalThis", fs.readFileSync(p, "utf8"))(sandbox, sandbox);
  return key ? (sandbox[globalName] || {})[key] : sandbox[globalName];
}

function main() {
  if (!fs.existsSync(ASSETS)) {
    console.error(`找不到 app 资源目录:${ASSETS}`);
    process.exit(2);
  }

  const themes = collectThemePresets();
  const iconThemes = collectIconThemePresets();
  const emojiSearch = readJson(path.join(ASSETS, "symbols", "emoji-search.json"));
  const catalogs = {};
  SYMBOL_FILES.forEach((k) => { catalogs[k] = collectSymbolCatalog(k); });

  const themePresets = themes.map((t) => ({
    themeFields: t.themeFields, ...(t.previewResources ? {previewResources:t.previewResources}:{}), ...(t.themeArchive ? {themeArchive:t.themeArchive}:{}),
    name: t.name, isDark: t.isDark, backgroundImage: t.backgroundImage, version: t.version, colors: t.colors,
  }));
  const iconThemePresets = iconThemes.map((t) => ({
    ...Object.fromEntries(Object.entries(t).filter(([key]) => key !== "file")),
    name: t.name, version: t.version, thumbnail_svg: t.thumbnail_svg, icons: t.icons,
  }));

  if (!VERIFY) {
    writeJson("data/theme-presets.json", themePresets);
    writeJson("data/icon-theme-presets.json", iconThemePresets);
    writeText("js/builtin-presets.js", buildBuiltinPresetsJs(themes, iconThemes));
  }
  if (!VERIFY && !process.argv.includes("--themes-only")) {
    SYMBOL_FILES.forEach((k) => writeJson(`data/${k}.json`, catalogs[k]));
    writeText("js/symbol-data.js", buildSymbolDataJs(catalogs, emojiSearch));
    writeJson("data/emoji-search.json", emojiSearch);
    SEARCH_NOTICES.forEach(name => writeText(`data/${name}`, readTextLF(path.join(ASSETS, "symbols", name))));
  }

  // 校验:JSON 产物 vs 源
  const diffs = [];
  for (const [rel,bytes] of FINAL.files) {
    const target=path.join(REPO,rel);
    if (!VERIFY) { fs.mkdirSync(path.dirname(target),{recursive:true}); fs.writeFileSync(target,bytes); }
    else if (!fs.existsSync(target)||!fs.readFileSync(target).equals(bytes)) diffs.push("最终资源不一致："+rel);
  }
  const jt = readProducedJson("data/theme-presets.json");
  const ji = readProducedJson("data/icon-theme-presets.json");
  if (!jt) diffs.push("缺少 data/theme-presets.json");
  else diffs.push(...diffThemePresets(themes, jt));
  if (!ji) diffs.push("缺少 data/icon-theme-presets.json");
  else diffs.push(...diffIconThemePresets(iconThemes, ji.map((t) => ({ ...t, thumbnail_svg: t.thumbnail_svg }))));
  SYMBOL_FILES.forEach((k) => {
    const got = readProducedJson(`data/${k}.json`);
    if (!got) diffs.push(`缺少 data/${k}.json`);
    else diffs.push(...diffSymbolCatalog(k, catalogs[k], got));
  });

  // 校验:内嵌 JS 产物 vs 源
  const embedded = readEmbedded("js/builtin-presets.js", "F5A_BUILTIN_PRESETS");
  if (!embedded) diffs.push("缺少 js/builtin-presets.js");
  else {
    diffs.push(...diffThemePresets(themes, embedded.themes.map((t) => ({ ...t, colors: t.colors }))));
    diffs.push(...diffIconThemePresets(iconThemes, embedded.iconThemes.map((t) => ({ ...t, name: t.name, version: t.version, thumbnail_svg: t.thumbnailSvg, icons: t.icons }))));
  }

  const embeddedSymbols = readEmbedded("js/symbol-data.js", "F5A_SYMBOL_DATA");
  if (!embeddedSymbols) diffs.push("缺少 js/symbol-data.js");
  else SYMBOL_FILES.forEach((k) => diffs.push(...diffSymbolCatalog(k, catalogs[k], embeddedSymbols[k])));

  if (stableStringify(readProducedJson("data/emoji-search.json")) !== stableStringify(emojiSearch)) diffs.push("表情搜索索引 JSON 不一致");
  if (stableStringify(readEmbedded("js/symbol-data.js", "F5A_EMOJI_SEARCH")) !== stableStringify(emojiSearch)) diffs.push("内嵌表情搜索索引不一致");
  SEARCH_NOTICES.forEach(name => {
    const target = path.join(REPO, "data", name);
    if (!fs.existsSync(target) || readTextLF(target) !== readTextLF(path.join(ASSETS, "symbols", name))) diffs.push(`${name} 不一致`);
  });
  const summary = {
    assets: ASSETS,
    mode: VERIFY ? "verify" : "generate",
    themes: themes.length,
    themeTokens: themes[0] ? Object.keys(themes[0].colors).length : 0,
    iconThemes: iconThemes.length,
    iconKeys: iconThemes.map((t) => Object.keys(t.icons).length),
    symbols: SYMBOL_FILES.map((k) => ({ kind: k, groups: catalogs[k].groups.length, symbols: catalogs[k].groups.reduce((a, g) => a + g.symbols.length, 0), multiLine: catalogs[k].multiLine })),
    diffs,
    ok: diffs.length === 0,
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(diffs.length === 0 ? 0 : 1);
}

main();
