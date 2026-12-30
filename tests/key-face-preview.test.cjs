const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadApp } = require('./dom-app-harness.cjs');
const { appAssets } = require('./app-source.cjs');

const readLayout = name => JSON.parse(fs.readFileSync(path.join(appAssets, 'keyboard_layouts', `TextKeyboardLayout.${name}.json`), 'utf8'));
const plain = value => JSON.parse(JSON.stringify(value));
const tap = code => ({macro:[{type:'tap',keys:[{fcitx:code}]}]});
const watercolor = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/icon-theme-presets.json'), 'utf8')).find(theme => theme.name === '水彩');
const watercolorTheme = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/theme-presets.json'), 'utf8')).find(theme => theme.name === '水彩');
// 字母 SVG 不再属于最终水彩资源；独立夹具继续覆盖自定义字母图标功能。
const letterSvg = '<svg viewBox="0 0 24 24"><path fill="#282627" d="M4 2h4v20H4z"/><path fill="#cecece" d="M12 2h4v20h-4z"/><path fill="#f5dfe4" fill-opacity=".25" d="M18 2h4v20h-4z"/></svg>';

test('最终水彩为103槽且字母由主副字体提供，不伪造已移除的字母SVG', () => {
  const { api } = loadApp();
  assert.equal(Object.keys(watercolor.icons).length, 103);
  assert.ok(Object.keys(watercolor.icons).every(slot => !slot.startsWith('keys.letter.')));
  api.state.themeCatalog = [watercolorTheme];
  api.state.selectedThemeId = watercolorTheme.id;
  api.state.iconThemeCatalog = [{ id:'watercolor', ...watercolor }];
  api.state.selectedIconThemeId = 'watercolor';
  assert.deepEqual(plain(api.previewFontNames('key_main_font')), ['水彩专用字体.otf']);
  assert.deepEqual(plain(api.previewFontNames('key_alt_font')), ['字体图标.otf']);
  for (const role of ['key_main_font', 'key_alt_font']) {
    const name = api.previewFontNames(role)[0];
    const ref = api.previewFontUrl(watercolorTheme, name);
    assert.match(ref, /^\.\/data\/theme-assets\/[a-f0-9]+\.otf$/);
    const bytes = fs.readFileSync(path.resolve(__dirname, '..', ref));
    // .otf 扩展名的 sfnt 既可含 TrueType 轮廓，也可含 CFF/OpenType 轮廓。
    assert.ok(['00010000', '4f54544f'].includes(bytes.subarray(0, 4).toString('hex')));
    const tables = bytes.readUInt16BE(4);
    assert.ok(tables > 0 && 12 + tables * 16 <= bytes.length, '字体具有完整 sfnt 表目录');
  }
  for (const role of ['cand_font','comment_font','preedit_font']) assert.deepEqual(plain(api.previewFontNames(role)), []);
  const key = {type:'AlphabetKey',main:'q'};
  assert.equal(api.keyFaceSpec(key), null);
  assert.equal(api.previewKeyFaceHtml(key), 'q');
});

test('真实大同八个共键支持自定义两枚字母图标与水彩缺字回退，保留标签、输入与划动定义', () => {
  const { api } = loadApp();
  api.currentIconThemeEntry().icons = watercolor.icons;
  const keys = readLayout('大同-9+18+26keys').rime.wanxiang_zrm_18keys.default.flat();
  const before = JSON.stringify(keys);
  const pairs = keys.filter(key => api.letterFacePair(key));
  assert.deepEqual(pairs.map(key => key.displayText), ['W E','R T','I O','S D','F G','J K','X C','B N']);
  for (const key of pairs) {
    const slots = key.displayText.toLowerCase().split(' ').map(letter => 'keys.letter.' + letter);
    assert.deepEqual(plain(api.keyFaceSpec(key)), { kind:'group', slots });
    assert.ok(slots.every(slot => !Object.hasOwn(watercolor.icons, slot)));
    assert.ok(slots.every(slot => api.iconThemeValueForSlot(slot) === null));
    const fallback = api.previewKeyFaceHtml(key);
    assert.ok(fallback.includes(`class="layout-key-face-fallback">${key.displayText}<`));
    assert.match(fallback, /data-face-state="text"/);
    // 保留有字母 SVG 时的分组路径覆盖，而不是删除旧功能测试。
    api.currentIconThemeEntry().icons = Object.fromEntries(slots.map(slot => [slot, letterSvg]));
    assert.ok(slots.every(slot => api.faceSvgSource(api.iconThemeValueForSlot(slot))));
    assert.deepEqual(plain(api.keyFaceSpec(key)), { kind:'group', slots });
    assert.ok(api.previewKeyFaceHtml(key).includes(`data-face-slots="[&quot;${slots.join('&quot;,&quot;')}&quot;]"`));
    api.currentIconThemeEntry().icons = watercolor.icons;
    assert.equal(api.automaticIconSlotOf(key), null);
  }
  assert.equal(JSON.stringify(keys), before);
});

test('双字母需要匹配第一个 ASCII 键及真实单步点击，显式槽与当前子模式优先', () => {
  const { api } = loadApp();
  const key = {type:'MacroKey',label:'X',tap:tap('x'),displayText:'X C'};
  assert.deepEqual(plain(api.letterFacePair(key)), ['keys.letter.x','keys.letter.c']);
  assert.deepEqual(plain(api.letterFacePair({...key, displayText:'XC'})), ['keys.letter.x','keys.letter.c']);
  for (const displayText of [' X C','X  C','X/C','C X','X Ｃ','label']) assert.equal(api.letterFacePair({...key,displayText}), null);
  for (const macro of [[{type:'text',text:'x'}], [{keys:[{fcitx:'X'}]}], [{type:'tap',keys:[{android:52}]}],
                        [...tap('X').macro,...tap('C').macro], [{type:'tap',keys:[{fcitx:'X'},{fcitx:'C'}]}]]) {
    assert.equal(api.letterFacePair({...key,tap:{macro}}), null);
  }
  assert.equal(api.letterFacePair({...key,iconSlot:'keys.custom.xc'}), null);
  api.state.selectedSubmode = 'demo';
  assert.deepEqual(plain(api.letterFacePair({...key,displayText:{demo:'X Y',default:'X Z'}})), ['keys.letter.x','keys.letter.y']);
  assert.equal(api.letterFacePair({...key,displayText:{other:'X R'}}), null);
  api.state.previewComposing = true;
  const composed = api.resolvePreviewKey({...key,composeOverride:{label:'B',displayText:'B N',tap:tap('B')}}).key;
  assert.deepEqual(plain(api.letterFacePair(composed)), ['keys.letter.b','keys.letter.n']);
});

test('真实 Sandy 数字行与两种数字盘按实际数字事件选槽，不把九键和功能宏当数字', () => {
  const { api } = loadApp();
  const sandy = readLayout('Sandy-数字行26+万象九键');
  const digits = [...'1234567890'].map(digit => `keys.numpad.${digit}`);
  for (const rows of [sandy.default,sandy.rime.default,sandy.rime.wanxiang,sandy.rime.wanxiang_english]) {
    assert.deepEqual(rows[0].map(api.automaticIconSlotOf), digits);
  }
  for (const rows of Object.values(sandy['数字'])) {
    const keys = rows.flat().filter(key => key.type === 'MacroKey');
    assert.deepEqual(new Set(keys.filter(key => /^\d$/.test(key.label)).map(api.automaticIconSlotOf)), new Set(digits));
    for (const [label, slot] of Object.entries({'+':'add','-':'subtract','*':'multiply','/':'divide','=':'equal','.':'decimal'})) {
      assert.equal(api.automaticIconSlotOf(keys.find(key => key.label === label)), `keys.numpad.${slot}`);
    }
  }
  const auto = api.automaticIconSlotOf;
  for (const code of ['2','KP_2']) assert.equal(auto({type:'MacroKey',label:'2',tap:tap(code)}), 'keys.numpad.2');
  for (const code of ['3','kp_2','KP_1']) assert.equal(auto({type:'MacroKey',label:'2',tap:tap(code)}), null);
  assert.equal(auto({type:'MacroKey',label:'ABC',tap:tap('KP_2')}), null);
  assert.equal(auto({type:'MacroKey',label:'.',tap:tap('period')}), null);
  for (const sym of ['kp_2','KP_2',65458,50,'#32']) assert.equal(auto({type:'NumPadKey',label:'2',sym}), 'keys.numpad.2');
  assert.equal(auto({type:'NumPadKey',label:'2',sym:'Left'}), null);
  assert.equal(auto({type:'NumPadKey',label:'/',sym:'KP_DIVIDE'}), 'keys.numpad.divide');
});

test('宽图标取根 viewBox，保留嵌套 SVG 尺寸；默认方盒、临界宽与像素预算均受控', () => {
  const { api } = loadApp();
  const raw = `svg:<?xml version="1.0"?><!-- viewBox="0 0 1 1" --><svg width='999' data-note="viewBox='0 0 7 7'" height="4" viewBox="0 0 116 56"><svg width="9" height="9"/></svg>`;
  const source = api.faceSvgSource(raw);
  assert.deepEqual(plain(source.box), [116,56]);
  const sized = api.keyFaceSvgAtSize(source,116,56,'#eeeeee');
  const root = sized.slice(0,sized.indexOf('>'));
  assert.equal((root.match(/\bwidth\s*=/g) || []).length,1);
  assert.equal((root.match(/\bheight\s*=/g) || []).length,1);
  assert.ok(sized.includes('<svg width="9" height="9"/>'));
  assert.equal(api.keyFaceWideWidth(source,56,200,false),56);
  assert.equal(api.keyFaceWideWidth(source,56,116,true),116);
  assert.equal(api.keyFaceWideWidth(source,56,115,true),0);
  assert.equal(api.keyFaceWideWidth({box:[100000,1]},64,9999999,true),0);
  assert.equal(api.keyFaceWideWidth(api.faceSvgSource('<svg width="80" height="40"><rect/></svg>'),56,100,true),56);
  assert.equal(api.faceSvgSource('<vector android:width="24dp"/>'),null);
  assert.equal(api.faceSvgSource('<svg xmlns="urn:invalid"><rect/></svg>'),null);
  assert.deepEqual(plain(api.keyFaceGeometry(128,134.8,2.75,2.75)), {size:64,available:128,unit:1});
});

test('窄共键仅压缩透明列，字宽总和超出或缺任一字形则整组回退', () => {
  const { api } = loadApp();
  const place = (width, second=[2,9]) => api.keyFacePairPlacement(16,width,[4,11],second);
  assert.deepEqual(plain(place(32)), {width:32,starts:[0,16]});
  assert.deepEqual(plain(place(16)), {width:16,starts:[-4,6]});
  assert.equal(place(15),null);
  assert.equal(place(32,null),null);
});

test('真实水彩数字SVG与自定义字母深色仅替换近黑，保留灰阶、装饰和透明度', () => {
  const { api } = loadApp();
  const actual = api.faceSvgSource(watercolor.icons['keys.numpad.5']);
  assert.equal(actual.monochrome, false);
  const actualOutput = api.keyFaceSvgAtSize(actual,64,64,'rgb(232, 226, 214)');
  assert.match(actualOutput, /fill="#e8e2d6"/);
  assert.doesNotMatch(actualOutput, /fill="#26282a"/);
  assert.match(actualOutput, /fill="#b7b7b8"/);
  assert.match(actualOutput, /fill="#f2f5fb"/);
  const source = api.faceSvgSource(letterSvg);
  assert.equal(source.monochrome,false);
  const recolored = api.keyFaceSvgAtSize(source,64,64,'rgb(232, 226, 214)');
  assert.match(recolored, /fill="#e8e2d6"/);
  assert.doesNotMatch(recolored, /fill="#282627"/);
  assert.match(recolored, /fill="#cecece"/);
  assert.match(recolored, /fill="#f5dfe4" fill-opacity=".25"/);
  const mono = api.faceSvgSource('<svg><path fill="#555555"/><path stroke="#555555"/></svg>');
  assert.equal(mono.monochrome,true);
  const multiple = api.faceSvgSource('<svg><path fill="#303030" fill-opacity=".25"/><path stroke="#313131" data-fill="#303030"/></svg>');
  assert.equal(multiple.monochrome,false);
  const output = api.keyFaceSvgAtSize(multiple,32,32,'#aabbcc');
  assert.match(output,/fill="#aabbcc" fill-opacity=".25"/);
  assert.match(output,/stroke="#313131" data-fill="#303030"/);
});


test('真实 Sandy 九键标签按数字2至9匹配整组字母，非T9标签和复杂宏回退', () => {
  const {api} = loadApp();
  const keys = Object.values(readLayout('Sandy-数字行26+万象九键').rime.wanxiang_t9).flat(2);
  const groups = keys.filter(key => api.letterFaceGroup(key));
  assert.ok(groups.some(key => api.letterFaceGroup(key).length === 3));
  assert.ok(groups.some(key => api.letterFaceGroup(key).length === 4));
  for (const [digit, letters] of Object.entries({2:'ABC',3:'DEF',4:'GHI',5:'JKL',6:'MNO',7:'PQRS',8:'TUV',9:'WXYZ'})) {
    const key = {type:'MacroKey',label:letters,tap:tap(digit)};
    assert.deepEqual(plain(api.letterFaceGroup(key)), [...letters.toLowerCase()].map(letter => 'keys.letter.' + letter));
    assert.deepEqual(plain(api.letterFaceGroup({...key, displayText:[...letters].join(' ')})), plain(api.letterFaceGroup(key)));
    assert.equal(api.letterFaceGroup({...key,tap:tap('KP_'+digit)}),null);
    assert.equal(api.letterFaceGroup({...key,displayText:'ABCDE'}),null);
    assert.equal(api.letterFaceGroup({...key,displayText:'XYZ'}),null);
    assert.equal(api.letterFaceGroup({...key,iconSlot:'keys.space'}),null);
  }
  assert.deepEqual(plain(api.letterFaceGroup({type:'AlphabetKey',main:'a',displayText:'ABCD'})), ['keys.letter.a','keys.letter.b','keys.letter.c','keys.letter.d']);
});

test('三四字母压缩透明区后等比缩小，全主区字母共用最紧尺寸；数字与辅助区不参与', () => {
  const {api} = loadApp();
  const ink = [[2,13],[2,13],[2,13],[2,13]];
  const four = api.keyFaceGroupPlacement(16,24,ink);
  assert.equal(four.height,8);
  assert.equal(four.width,24);
  assert.equal(four.fittingSize,8);
  assert.equal(api.keyFaceGroupPlacement(16,24,[ink[0],null,ink[2],ink[3]]),null);
  const wide = api.keyFaceGroupPlacement(16,64,ink);
  assert.equal(wide.height,16);
  const entries = [
    {isLetter:true,geometry:{size:16},face:four},
    {isLetter:true,geometry:{size:16},face:{height:16}},
    {isLetter:false,geometry:{size:4},face:{fittingSize:2}},
    {isLetter:true,auxiliary:true,geometry:{size:4},face:{fittingSize:2}}
  ];
  assert.equal(api.resolveSharedLetterSize(entries),8);
  assert.equal(api.keyFaceGroupPlacement(16,24,[ink[0],ink[1]],8).height,8);
  assert.equal(api.resolveSharedLetterSize([{...entries[0],face:wide},...entries.slice(1)]),null);
  assert.equal(api.resolveSharedLetterSize([{...entries[0],face:null},...entries.slice(1)]),null);
});
