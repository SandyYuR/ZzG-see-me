const {test} = require('node:test');
const assert = require('node:assert/strict');
const {loadApp,loadScript} = require('./dom-app-harness.cjs');
const plain = value => JSON.parse(JSON.stringify(value));
const rect = '<svg viewBox="0 0 24 24"><rect width="24" height="24" fill="currentColor"/></svg>';

test('工具栏尺寸保持44dp按钮和40dp触摸宽度，200%高度支持40dp图标', () => {
  const {window} = loadScript('toolbar-preview.js');
  const tb = window.F5aToolbarPreview;
  assert.equal(tb.metricsFor(1,40).footprint,44);
  assert.equal(tb.metricsFor(1,80).icon,40);
  assert.equal(tb.metricsFor(1,80).height,80);
  assert.equal(tb.metricsFor(1,10).height,32);
  assert.equal(tb.metricsFor(1,200).height,80);
  assert.match(tb.render({show:true,buttons:[],heightPx:80,pxPerDp:1}), /width:44px;height:80px/);
});

test('空按钮配置保留两侧固定键，状态区去重并补输入法设置', () => {
  const {window} = loadScript('toolbar-preview.js');
  const tb = window.F5aToolbarPreview;
  const bar = tb.render({show:true,buttons:[]});
  assert.equal((bar.match(/data-kb-tb-btn=/g)||[]).length,2);
  assert.doesNotMatch(bar,/data-kb-tb-btn="undo"/);
  const status = tb.renderStatusArea({statusButtons:[]});
  assert.equal((status.match(/data-kb-tb-btn=/g)||[]).length,1);
  assert.match(status,/data-kb-tb-btn="input_method_options"/);
  const dedup = tb.renderStatusArea({statusButtons:[{id:'theme',label:'主题'},{id:'theme',label:'重复'}]});
  assert.equal((dedup.match(/data-kb-tb-btn="theme"/g)||[]).length,1);
  assert.doesNotMatch(tb.render({show:true,buttons:[{id:'more',label:'更多'}]}),/data-kb-tb-btn="more"/);
});

test('载入ButtonsLayout使用真实配置，验证失败保留之前配置', () => {
  const {api} = loadApp();
  const config = {kawaiiBarButtons:[{id:'more'},{id:'undo',text:'撤销'}],statusAreaButtons:[],toolbarToggleButton:{id:'toolbar_toggle',text:'菜单'}};
  api.setToolbarPreviewLayout(config);
  assert.deepEqual(plain(api.toolbarPreviewButtons()).map(button=>button.id),['undo']);
  assert.deepEqual(plain(api.toolbarPreviewStatusButtons()),[]);
  const before = JSON.stringify(api.state.previewButtonsLayout);
  for (const invalid of [{}, {kawaiiBarButtons:[],statusAreaButtons:[{id:1}]}, {kawaiiBarButtons:[{id:'undo',icon:42}],statusAreaButtons:[]}]) {
    assert.throws(()=>api.setToolbarPreviewLayout(invalid));
    assert.equal(JSON.stringify(api.state.previewButtonsLayout),before);
  }
  assert.equal(JSON.stringify(config),before);
});

test('真实工具状态选择active和ASCII槽，主题图标优先于文字和配置图标', () => {
  const {api} = loadApp();
  const theme = api.currentIconThemeEntry();
  theme.icons = {'toolbar.split_keyboard':'普通','toolbar.split_keyboard_active':'分体激活','toolbar.language_switch_ascii':'英文','toolbar.voice_input_active':'录音'};
  api.state.previewSplit = true;
  api.state.previewToolbarStates = {ascii:true,floating:true,voice:true};
  assert.equal(api.toolbarPreviewIconFor({id:'split_keyboard',slot:'toolbar.split_keyboard',text:'文字'}).value,'分体激活');
  assert.equal(api.toolbarPreviewIconFor({id:'language_switch',slot:'toolbar.language_switch',icon:'中',iconAscii:'A'}).value,'英文');
  assert.equal(api.toolbarPreviewIconFor({id:'voice_input',slot:'toolbar.voice_input'}).value,'录音');
  assert.ok(api.resolveToolbarPreviewState().activeIds.includes('floating_toggle'));
  assert.ok(!api.resolveToolbarPreviewState().activeIds.includes('language_switch'));
  theme.disabledCategories = ['toolbar'];
  assert.equal(api.toolbarPreviewIconFor({id:'split_keyboard',slot:'toolbar.split_keyboard',text:'文字'}).value,'文字');
  const ascii = api.toolbarPreviewIconFor({id:'language_switch',slot:'toolbar.language_switch',icon:'ic_language_switch_zh',iconAscii:'ic_language_switch_ascii'});
  assert.equal(ascii.kind,'svg');
  assert.equal(ascii.value,api.toolbarPreviewIconFor({id:'language_switch',slot:'toolbar.language_switch'}).value);
  assert.notEqual(api.toolbarPreviewIconFor({id:'undo',slot:'toolbar.undo',icon:'not_a_drawable'}).value,'not_a_drawable');
  theme.disabledCategories=[];
  theme.icons['system.toolbar_toggle']='主题菜单';
  assert.equal(api.toolbarPreviewIconFor({id:'toolbar_toggle',slot:'system.toolbar_toggle',text:'配置菜单'}).value,'配置菜单');
});

test('工具栏图标倍率与文字激活背景分别应用，不把文字涂成激活图标色', () => {
  const {window} = loadScript('toolbar-preview.js');
  const tb = window.F5aToolbarPreview;
  const html = tb.render({show:true,buttons:[{id:'undo',label:'撤销'}],activeIds:['undo'],
    colors:{icon:'#111111',active:'#ff0000',activeSoft:'#ffeeee'},iconFor:()=>({kind:'text',value:'Undo'})});
  assert.match(html,/background:#ffeeee/);
  assert.match(html,/color:#111111/);
  const scaled = tb.render({show:true,buttons:[{id:'undo',label:'撤销'}],iconFor:()=>({kind:'svg',value:rect,scale:1.5})});
  assert.match(scaled,/width:30px;height:30px/);
});
