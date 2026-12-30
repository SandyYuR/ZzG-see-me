/* Run in a real browser after loading index.html. Uses the application's bound
 * controls and file import/export handlers; no copy of editor implementation.
 * F5aBrowserParity.runCore(), .runAssets(), .restoreStorage(). */
(function () {
  const $ = selector => document.querySelector(selector);
  const byId = id => document.getElementById(id);
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const pause = () => new Promise(resolve => setTimeout(resolve, 40));
  async function until(predicate, message) {
    const deadline = Date.now() + 10000;
    while (!predicate() && Date.now() < deadline) await pause();
    assert(predicate(), message);
  }
  async function input(id, value) {
    const field = byId(id) || $(id);
    assert(field, `missing control: ${id}`);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await pause();
  }
  async function click(selector) { assert($(selector), selector); $(selector).click(); await pause(); }
  async function upload(id, file) {
    const dt = new DataTransfer(); dt.items.add(file);
    byId(id).files = dt.files;
    byId(id).dispatchEvent(new Event('change', { bubbles: true }));
    await pause();
  }
  const file = data => new File([JSON.stringify(data)], 'fixture.json', { type: 'application/json' });
  const layout = () => JSON.parse(byId('layout-json').value);
  const fixture = { default: [[{ type: 'AlphabetKey', main: 'A', alt: '1' }, { type: 'AlphabetKey', main: 'B', alt: '2' }]],
    number: [[{ type: 'NumPadKey', sym: 65513, label: 'Custom' }]],
    text_editor: [[{ type: 'LayoutSwitchKey', label: 'ABC' }, { type: 'MacroKey', label: 'Copy', tap: { macro: [{ type: 'edit', action: 'copy' }] } }]] };
  const api = window.F5aBrowserParity = { results: [], errors: [] };
  window.addEventListener('error', e => api.errors.push(e.message));
  window.addEventListener('unhandledrejection', e => api.errors.push(String(e.reason)));
  const stored = Object.fromEntries(Object.keys(localStorage).map(key => [key, localStorage.getItem(key)]));
  const downloads = [];
  const blobs = new Map();
  const createUrl = URL.createObjectURL.bind(URL);
  const anchorClick = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = blob => { const url = createUrl(blob); blobs.set(url, blob); return url; };
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) { downloads.push({ name: this.download, blob: blobs.get(this.href) }); return; }
    return anchorClick.call(this);
  };
  api.restoreStorage = function () {
    Object.keys(localStorage).forEach(key => { if (!(key in stored)) localStorage.removeItem(key); });
    Object.entries(stored).forEach(([key, value]) => localStorage.setItem(key, value));
    URL.createObjectURL = createUrl;
    HTMLAnchorElement.prototype.click = anchorClick;
  };
  api.runCore = async function () {
    await click('#tabbtn-layout');
    await upload('layout-import-file', file(fixture));
    await input('layout-base-select', 'default');
    await click('#layout-preview [data-preview-row="0"][data-preview-key="0"]');
    await input('inspector-main', 'Ω');
    assert(layout().default[0][0].main === 'A', 'draft committed early');
    await click('#layout-preview [data-preview-row="0"][data-preview-key="1"]');
    assert(byId('workspace-leave-dialog').open, 'missing draft guard');
    await click('#workspace-leave-apply');
    assert(layout().default[0][0].main === 'Ω', 'guard apply');
    await click('#inspector-close');
    await click('#top-undo'); assert(layout().default[0][0].main === 'A', 'undo');
    await click('#top-redo'); assert(layout().default[0][0].main === 'Ω', 'redo');
    api.results.push('inspector draft guard / apply / undo / redo');

    await click('#layout-add-layout');
    await input('layout-add-kind', 'layer');
    await input('layout-add-name', '数字');
    await input('layout-add-source', 'number');
    await click('#layout-add-dialog-save');
    assert(layout().default['__layer__:数字'].default[0][0].sym === 65513, 'layer copy');
    await input('layout-height-override', '40');
    await input('layout-height-override-landscape', '48');
    await click('#layout-split-mode');
    assert(Array.isArray(layout().default['__layer__:数字']['__variant__:split']), 'split rows');
    const confirmBefore = window.confirm; window.confirm = () => true;
    await click('#layout-delete-layout'); window.confirm = confirmBefore;
    assert(layout().default['__layer__:数字'] && !layout().default['__layer__:数字']['__variant__:split'], 'split deletion removed layer');
    assert(layout().default['__layer__:数字'].__meta__.keyboard_height_percent === 40, 'shared height');
    api.results.push('layer create / source copy / shared height / split-only deletion');

    await input('layout-base-select', 'default');
    await input('layout-submode-select', 'default');
    await click('#layout-split-mode');
    await click('#layout-rows .row-settings');
    await input('layout-row-settings-height', '35.5');
    await input('layout-row-settings-boundary', '0');
    await click('#layout-row-settings-keep-together');
    await click('#layout-row-settings-save');
    let row = layout().default['__variant__:split'][0];
    assert(row[0].rowHeightPercent === 35.5 && row[0].splitRowDisabled === true, 'row settings');
    await click('#layout-rows .row-settings');
    await input('layout-row-settings-height', '101'); await click('#layout-row-settings-save');
    assert(byId('layout-row-settings-dialog').open, 'bad height dismissed');
    await click('#layout-row-settings-cancel');
    await click('#top-undo'); await click('#top-redo');
    api.results.push('row settings / invalid value preserves dialog / history');

    await click('#layout-split-mode');
    await input('layout-base-select', 'number');
    await click('#layout-rows .layout-chip'); await input('layout-key-weight', '0.25'); await click('#layout-key-save');
    assert(layout().number[0][0].sym === 65513 && layout().number[0][0].label === 'Custom', 'NumPad data loss');
    const macro = { macros: [[{ type: 'MacroKey', label: 'Macro', tap: { macro: [
      { type: 'tap', keys: [{ android: 29 }, { fcitx: 'U1F600' }] },
      { type: 'shortcut', modifiers: [{ android: 113 }], key: { android: 31 } },
      { type: 'layer', mode: 'to', target: '跨布局层' }, { type: 'app', id: 'js_app:plugin/custom' }
    ] } }]] };
    await upload('layout-import-file', file(macro)); await click('#layout-rows .layout-chip');
    await click('#layout-key-open-macro'); await click('#layout-key-macro-edit-tap');
    assert($('.macro-key-type-select').value === 'android', 'Android UI type');
    await click('#layout-key-macro-event-save'); await click('#layout-key-macro-save'); await click('#layout-key-save');
    assert(JSON.stringify(layout().macros[0][0].tap) === JSON.stringify(macro.macros[0][0].tap), 'macro round trip');
    api.results.push('NumPad custom keysym/label / complete macro round trip');

    await click('#tabbtn-popup'); await input('popup-json', '{"q":[]," ":[" ",""]}');
    assert(JSON.parse(byId('popup-json').value).q.length === 0, 'popup empty override');
    await click('#tabbtn-symbols'); await input('sym-kind', 'kaomoji');
    const symbols = { multiLine: true, groups: [{ names: { zh: '自定义' }, symbols: ['( ＾▽＾ )', ' second '] }] };
    await input('sym-json', JSON.stringify(symbols)); await click('#sym-json-apply');
    assert(byId('sym-json').value.includes('( ＾▽＾ )'), 'kaomoji spaces');
    await click('#top-undo'); await click('#top-redo');
    assert(byId('sym-json').value.includes('( ＾▽＾ )'), 'symbol history');
    await input('sym-json', '{unfinished'); await input('sym-kind', 'emoji'); await input('sym-kind', 'kaomoji');
    assert(byId('sym-json').value === '{unfinished', 'symbol JSON draft lost');
    await input('sym-json', JSON.stringify(symbols)); await click('#sym-json-apply');
    await input('pt-symbol-style', 'bottom');
    assert($('.sym-pv').style.flexDirection === 'column', 'symbol bottom style');
    await input('pt-symbol-style', 'sidebar');
    assert($('.sym-pv').style.flexDirection === 'row', 'symbol sidebar style');
    const saved = JSON.parse(localStorage.getItem('f5a-editor-draft-v1'));
    assert(saved.symbols.profiles.kaomoji.groups[0].symbols[0] === '( ＾▽＾ )', 'symbol autosave');
    api.results.push('popup literal override / symbol history / drafts / both panel styles');

    await click('#tabbtn-layout'); await upload('layout-import-file', file(fixture)); await input('layout-base-select', 'default');
    await input('pt-orientation', 'portrait');
    const portrait = $('#layout-preview').getBoundingClientRect();
    await input('pt-orientation', 'landscape');
    const landscape = $('#layout-preview').getBoundingClientRect();
    assert(landscape.height / landscape.width < portrait.height / portrait.width, 'orientation geometry unchanged');
    await input('pt-orientation', 'portrait');
    assert(api.errors.length === 0, api.errors.join('\n'));
    api.results.push('independent screen orientation and zero JavaScript errors');
    return { pass: api.results, errors: api.errors };
  };

  async function pixels(blob) {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap, 0, 0); bitmap.close();
    return { width: canvas.width, height: canvas.height, at: (x,y) => [...ctx.getImageData(x,y,1,1).data] };
  }
  async function selectTheme(name) {
    const card = () => Array.from(document.querySelectorAll('#theme-list .theme-card-title'))
      .find(title => title.textContent === name);
    await until(card, 'missing theme: ' + name);
    card().closest('.theme-card').click();
    await until(() => JSON.parse(byId('theme-json').value).name === name, 'theme not selected: ' + name);
  }

  async function verifyWatercolorKeyFacePixels() {
    await click('#tabbtn-theme');
    await selectTheme('水彩');
    await click('#tabbtn-layout');
    const letter = (main, displayText, weight) => ({type:'AlphabetKey', main, displayText, alt:'1', weight,
      textColor:0xffe8e2d6 | 0, backgroundColor:0xff17181c | 0});
    await upload('layout-import-file', file({default:[[letter('W','W E',0.5), letter('W','W',0.25), letter('E','E',0.25)]]}));
    await input('layout-base-select','default');
    if (byId('pt-split').checked) { byId('pt-split').click(); await pause(); }
    const face = index => $(`#layout-preview [data-preview-row="0"][data-preview-key="${index}"] .layout-key-face`);
    // Current Watercolor uses its main font. Older custom letter SVGs must still render in pairs.
    const label = () => $('#layout-preview [data-preview-key="1"] .layout-key-main');
    await until(() => label()?.style.fontFamily.includes('zz-preview-font-'), 'watercolor font was not loaded');
    assert(!face(1) && label().textContent.toLowerCase() === 'w', 'watercolor letter should use text');
    const legacy = await fetch('tests/fixtures/watercolor-letters-45e790be.json');
    assert(legacy.ok, 'missing legacy watercolor letters');
    await upload('icon-theme-import-json-file', file(await legacy.json()));
    await click('#icon-theme-bind-current');
    await until(() => [0,1,2].every(index => face(index)?.dataset.faceState === 'icon') && face(0).dataset.faceKind === 'group', 'real watercolor W E did not render');
    const [pair, left, right] = [0,1,2].map(index => face(index).querySelector('canvas'));
    assert(pair.width === left.width + right.width && pair.height === left.height && pair.height === right.height, 'watercolor native letter cell dimensions');
    const sample = canvas => canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    const pixels = sample(pair);
    const counts = {ink:0, gray:0, pink:0, oldInk:0};
    for (const [glyph, offset] of [[left,0],[right,left.width]]) {
      const single = sample(glyph);
      for (let row = 0; row < glyph.height; row++) for (let column = 0; column < glyph.width; column++) {
        const from = (row * glyph.width + column) * 4, to = (row * pair.width + column + offset) * 4;
        for (let channel = 0; channel < 4; channel++) assert(single[from + channel] === pixels[to + channel], 'watercolor pair differs from matching single glyph');
        if (single[from + 3] !== 255) continue;
        const rgb = (single[from] << 16) | (single[from + 1] << 8) | single[from + 2];
        if (rgb === 0xe8e2d6) counts.ink++;
        if (rgb === 0xcecece) counts.gray++;
        if (rgb === 0xf5dfe4) counts.pink++;
        if (rgb === 0x282627) counts.oldInk++;
      }
    }
    assert(counts.ink > 0 && counts.gray > 0 && counts.pink > 0 && counts.oldInk === 0, `unexpected watercolor dark-key palette ${JSON.stringify(counts)}`);
    return counts;
  }

  api.runWorkbenchUpdate = async function () {
    const stages = [];
    for (const [page, control] of [['theme', 'theme-export-json'], ['popup', 'popup-export-json'], ['icon-theme', 'icon-theme-export-zip'], ['symbols', 'sym-export-json'], ['layout', 'layout-download-json']]) {
      await click(`#tabbtn-${page}`);
      assert(byId(control).getClientRects().length > 0 && byId(control).closest('[role="tabpanel"]').id===`tab-${page}`, `file controls for ${page}`);
      assert(!byId('editing-workspace').contains(byId(control)), 'file tools must not occupy the properties column');
    }
    stages.push('files remain in their five feature pages');
    const watercolorInk = await verifyWatercolorKeyFacePixels();
    const macro = code => ({macro:[{type:'tap',keys:[{fcitx:code}]}]});
    const text = value => ({macro:[{type:'text',text:value}]});
    const key = (row, column) => `#layout-preview [data-preview-row="${row}"][data-preview-key="${column}"]`;
    const face = (row, column) => $(`${key(row,column)} .layout-key-face`);
    const svg = (width,height,shapes) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${shapes}</svg>`;
    const stripe = svg(32,32,'<rect x="8" y="4" width="12" height="24"/>');
    await upload('icon-theme-import-json-file', file({name:'键面验收',icons:{
      'keys.letter.w':stripe,'keys.letter.e':stripe,'keys.letter.x':stripe,'keys.letter.c':stripe,'keys.numpad.1':stripe,
      'keys.custom.compact':svg(87,66.4,'<rect width="87" height="66.4"/>'),
      'keys.custom.too-wide':svg(4096,32,'<rect width="4096" height="32"/>')
    }}));
    await click('#icon-theme-bind-current');
    const directional = label => ({type:'MacroKey',label,tap:text(label),swipeUp:text(`up-${label[0]}`),swipeDown:text(`down-${label[0]}`),swipeUpLabel:`上${label}`,swipeDownLabel:`下${label}`});
    await upload('layout-import-file',file({default:[[
      {type:'AlphabetKey',main:'W',alt:'!',displayText:'W E'}, {type:'MacroKey',label:'X',displayText:'X C',tap:macro('X')},
      {type:'MacroKey',label:'1',tap:macro('1')}, {type:'NumPadKey',label:'1',sym:'KP_1'}
    ],[
      {type:'MacroKey',label:'示例',iconSlot:'keys.custom.compact',tap:text('a')},
      {type:'MacroKey',label:'备用',iconSlot:'keys.custom.too-wide',tap:text('b')}
    ],[directional('Alpha'),directional('Beta')]]}));
    await input('layout-base-select','default');
    const original = JSON.stringify(layout());
    await until(() => face(0,0)?.dataset.faceState === 'icon' && face(0,1)?.dataset.faceState === 'icon','two actual letter pairs');
    for (const column of [0,1]) {
      assert(face(0,column).dataset.faceKind==='group','missing pair');
      const canvas = face(0,column).querySelector('canvas');
      const pixels = canvas.getContext('2d').getImageData(0,Math.floor(canvas.height/2),canvas.width,1).data;
      let bands=0, occupied=false;
      for(let offset=3;offset<pixels.length;offset+=4){const ink=pixels[offset]>64;if(ink&&!occupied) bands++;occupied=ink;}
      assert(bands===2,`expected two separately drawn glyphs, found ${bands}`);
    }
    const digits = [2,3].map(index => $(key(0,index)));
    assert(digits.every(node=>node.querySelector('.layout-key-icon')),'main and keypad digit icons');
    const wide = byId('preview-wide-key-icons');
    if(wide.checked) wide.click();
    assert(!wide.checked,'compatibility default');
    wide.click();
    await until(()=>face(1,0)?.dataset.faceState==='icon' && face(1,1)?.dataset.faceState==='text','wide icon and narrow fallback');
    const art=face(1,0).querySelector('canvas');
    assert(Math.abs(art.width - art.height*87/66.4)<=1.1,'fractional wide artwork lost its natural height');
    assert(face(1,1).querySelector('.layout-key-face-fallback').textContent.includes('备用'),'missing full fallback');
    const surface=byId('layout-preview');
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for(const mode of ['spread','key-only','none']) {
      await input('preview-ripple-mode',mode);
      const target=$(key(0,0));
      const bounds=target.getBoundingClientRect();
      const options={bubbles:true,pointerId:17,pointerType:'touch',button:0,clientX:bounds.left+bounds.width/2,clientY:bounds.top+bounds.height/2};
      target.dispatchEvent(new PointerEvent('pointerdown',options));
      await until(()=>target.classList.contains('pressed'),'press feedback');
      assert(surface.dataset.rippleMode===mode,'mode did not update on the preview');
      assert(Boolean(target.querySelector('.preview-ripple-local'))===(mode!=='none' && !reduced),`key ripple ${mode}`);
      assert(Boolean(surface.querySelector('.preview-ripple-board .preview-ripple-spread'))===(mode==='spread' && !reduced),`board ripple ${mode}`);
      target.dispatchEvent(new PointerEvent('pointercancel',options));
      assert(!surface.querySelector('.pressed, .preview-ripple-local, .preview-ripple-spread'),`cancel failed in ${mode}`);
    }
    assert(JSON.stringify(layout())===original,'preview controls must not modify the layout');
    stages.push('two SVG pairs, two digit paths, explicit fractional wide SVG and full fallback');
    await click(key(2,0));await click('#inspector-swipe-menu');await click('#layout-swipe-menu-swap');
    assert(JSON.stringify(layout())===original,'key swap committed before Apply');
    await click('#inspector-apply');
    assert(layout().default[2][0].swipeDownLabel==='上Alpha' && layout().default[2][0].swipeDown.macro[0].text==='up-A','single swap');
    const afterSingle=JSON.stringify(layout());
    await click('#layout-rows .layout-row-editor:nth-child(3) .row-swipe-menu');await click('#layout-swipe-menu-swap');
    assert(layout().default[2][0].swipeDownLabel==='下Alpha' && layout().default[2][1].swipeUpLabel==='下Beta','row swap');
    await click('#top-undo');assert(JSON.stringify(layout())===afterSingle,'one undo restores just the row');
    await click(key(2,0));
    if(!byId('inspector-more').open) await click('#inspector-more > summary');
    await click('#inspector-advanced');
    await until(()=>byId('layout-key-dialog').open,'open full key editor');
    assert(byId('layout-key-group-up-label').value==='下Alpha' && byId('layout-key-group-up-summary').textContent.includes('down-A'),'upper group');
    assert(byId('layout-key-group-down-label').value==='上Alpha' && byId('layout-key-group-down-summary').textContent.includes('up-A'),'lower group');
    await click('#layout-key-cancel');
    stages.push('key draft, row undo and both gesture groups');
    return {pass:stages,errors:api.errors,watercolorInk};
  };
  api.runAssets = async function () {
    await click('#tabbtn-theme');
    const promptBefore = window.prompt; window.prompt = () => 'Browser crop fixture';
    await click('#theme-create-from-current'); window.prompt = promptBefore;
    const canvas = document.createElement('canvas'); canvas.width = 80; canvas.height = 40;
    const ctx = canvas.getContext('2d');
    for (const [color,x,y] of [['red',0,0],['lime',40,0],['blue',0,20],['yellow',40,20]]) { ctx.fillStyle=color;ctx.fillRect(x,y,40,20); }
    const source = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    await upload('theme-import-background-file', new File([source], 'colors.png', { type: 'image/png' }));
    let definition = JSON.parse(byId('theme-json').value);
    definition.backgroundImage.cropRect = { left: 0, top: 0, right: 40, bottom: 40 };
    definition.backgroundImage.cropRotation = 90;
    await input('theme-json', JSON.stringify(definition));
    await until(() => getComputedStyle($('#layout-preview')).backgroundImage.includes('blob:'), 'preview failed to settle');
    const downloadCount = downloads.length;
    await click('#theme-share-current');
    await until(() => downloads.length > downloadCount, 'theme ZIP not exported');
    const zipped = downloads.at(-1);
    assert(zipped.name.endsWith('.zip') && zipped.blob, 'missing ZIP blob');
    const archive = await JSZip.loadAsync(zipped.blob);
    const jsonName = Object.keys(archive.files).find(name=>name.endsWith('.json'));
    const exported = JSON.parse(await archive.file(jsonName).async('string'));
    const cropBlob = await archive.file(exported.backgroundImage.croppedFilePath).async('blob');
    const sourceBlob = await archive.file(exported.backgroundImage.srcFilePath).async('blob');
    const crop = await pixels(cropBlob), src = await pixels(sourceBlob);
    assert(crop.width === 40 && crop.height === 40, `crop size ${crop.width}x${crop.height}`);
    assert(src.width === 80 && src.height === 40, 'source image replaced');
    assert(crop.at(5,5)[2] === 255 && crop.at(35,5)[0] === 255, 'rotation pixels incorrect');
    const bg = getComputedStyle($('#layout-preview'));
    const url = bg.backgroundImage.match(/url\("?([^"\)]+)"?\)/)[1];
    const preview = await pixels(await (await fetch(url)).blob());
    assert(preview.width === crop.width && preview.at(5,5)[2] === 255, 'keyboard preview differs from ZIP crop');
    await upload('theme-import-file', new File([zipped.blob], 'roundtrip.zip', {type:'application/zip'}));
    await until(() => !byId('theme-qr-meta').textContent.includes('导入中'), 'ZIP roundtrip stalled');
    assert(!byId('theme-qr-meta').classList.contains('err'), byId('theme-qr-meta').textContent);
    api.results.push('real Canvas crop / rotation pixels / distinct ZIP source / preview parity / reimport');
    return { pass: api.results, image: { crop: [crop.width,crop.height], source:[src.width,src.height], topLeft:crop.at(5,5),topRight:crop.at(35,5) }, errors:api.errors };
  };
  api.runSharing = async function () {
    await click('#tabbtn-layout');
    await input('layout-base-select', 'default');
    await input('pt-orientation', 'landscape');
    await click('#layout-share-current');
    await until(() => byId('layout-qr-dialog').open || byId('layout-qr-meta').classList.contains('err'), 'QR preparation did not finish');
    assert(byId('layout-qr-dialog').open, byId('layout-qr-meta').textContent);
    const count = downloads.length;
    await click('#layout-download-qr-preview');
    await until(() => downloads.length > count || byId('layout-qr-meta').classList.contains('err'), 'QR long image did not finish');
    assert(downloads.length > count, byId('layout-qr-meta').textContent);
    const exported = downloads.at(-1);
    assert(exported.name.endsWith('.png') && exported.blob, 'missing QR PNG');
    const image = await pixels(exported.blob);
    assert(image.width > 500 && image.height > 500, 'empty QR long image');
    api.results.push('real QR compression / generation / current keyboard Canvas / PNG export');
    await click('#layout-close-qr-preview');
    return { pass: api.results, longImage:[image.width,image.height], errors:api.errors };
  };
  api.runAltLabels = async function () {
    await click('#tabbtn-layout');
    const tap = { macro: [{ type: 'text', text: 'A' }] };
    const testKey = { type: 'MacroKey', label: 'A', swipeDownLabel: ' 剪切 ', tap, swipeDown: tap, longPress: tap };
    const keyRow = [
      { type: 'AlphabetKey', main: 'A', alt: '副标' },
      testKey,
      { ...testKey, swipeUpLabel: '上滑', swipeDownLabel: '下滑' },
      { type: 'MacroKey', label: 'A', tap }
    ];
    const testLayout = { default: Array.from({ length: 3 }, () => JSON.parse(JSON.stringify(keyRow))) };
    await upload('layout-import-file', file(testLayout));
    const checked = async (id, value) => {
      byId(id).checked = value;
      byId(id).dispatchEvent(new Event('change', { bubbles: true }));
      await pause();
    };
    const measure = () => [...document.querySelectorAll('#layout-preview .layout-key[data-preview-row]')].map(k => {
      const face=k.querySelector('.layout-key-main'), keyBox=k.getBoundingClientRect(), box=face.getBoundingClientRect();
      return { x:box.x-keyBox.x,y:box.y-keyBox.y,width:box.width,height:box.height,font:getComputedStyle(face).fontSize,
        labels:[...k.querySelectorAll('.layout-key-native-alt')].map(n=>({text:n.textContent,x:n.getBoundingClientRect().x-keyBox.x,y:n.getBoundingClientRect().y-keyBox.y,position:getComputedStyle(n).position,align:getComputedStyle(n).textAlign})) };
    });
    await input('pt-orientation','portrait');
    await checked('pt-show-alt',true); await checked('pt-move-main-alt',true); await checked('pt-alt-on-side',false);
    await input('theme-app-punct-pos','bottom');
    const withLabels=measure();
    assert(withLabels[1].labels[0].text === ' 剪切 ', 'native labels changed their literal text');
    assert(withLabels[0].labels[0].align === 'center' && withLabels[1].labels[0].align === 'center', 'single lower labels must be centered');
    assert(Math.abs(withLabels[0].y-withLabels[1].y)<0.5, 'alphabet and macro main placement differs');
    assert(withLabels[2].y > withLabels[1].y, 'two labels should keep main centered');
    await checked('pt-hints',false); const withoutBadges=measure();
    await checked('pt-hints',true); const withBadges=measure();
    assert(JSON.stringify(withoutBadges) === JSON.stringify(withBadges), 'operation badges move native key content');
    assert([...document.querySelectorAll('.key-badge')].every(n=>getComputedStyle(n).position==='absolute'), 'badges participate in layout');
    await checked('pt-move-main-alt',false); const centered=measure();
    assert(centered[1].y > withLabels[1].y && Math.abs(centered[1].y-centered[3].y)<0.5, 'movement disabled must center main');
    await checked('pt-alt-on-side',true); await input('pt-alt-side','left');
    assert(!byId('pt-alt-side').disabled, 'enabled side picker disabled');
    assert(measure()[1].labels[0].align === 'left', 'physical left label preference');
    await input('pt-alt-side','right'); assert(measure()[1].labels[0].align === 'right','physical right label preference');
    await checked('pt-show-alt',false);
    assert(!document.querySelector('#layout-preview .layout-key-native-alt'), 'native label switch did not hide all labels');
    assert(document.querySelector('#layout-preview .key-badge'), 'native label switch removed editor badges');
    await checked('pt-alt-on-side',false); assert(byId('pt-alt-side').disabled, 'side selector not disabled');
    await checked('pt-show-alt',true); await checked('pt-move-main-alt',true);
    await input('pt-orientation','landscape');
    const smallBefore=measure(); await checked('pt-hints',false); const smallAfter=measure();
    assert(JSON.stringify(smallBefore) === JSON.stringify(smallAfter), 'badges move content in short landscape keys');
    await checked('pt-hints',true);
    assert(JSON.stringify(layout()) === JSON.stringify(testLayout), 'preview options changed the saved layout');
    assert(byId('theme-app-move-main-alt').checked && !byId('theme-app-alt-on-side').checked && byId('theme-app-show-alt').checked, 'theme controls did not synchronize');
    api.results.push('native lower/dual labels / movement / side preferences / visibility / badge-independent geometry');
    return { pass:api.results, errors:api.errors, labels:withLabels, centered };
  };
  api.runTextPreview = async function () {
    await click('#tabbtn-layout');
    const row = 'gjpqyÉ中'.split('').map(main => ({type:'AlphabetKey',main,alt:'1'}));
    await upload('layout-import-file', file({ default:Array.from({length:5},()=>row), text_editor:fixture.text_editor }));
    await input('layout-base-select','default');
    const metrics = () => [...document.querySelectorAll('#layout-preview .layout-key-main')].map(node=>{
      const s=getComputedStyle(node),ctx=document.createElement('canvas').getContext('2d');
      ctx.font=`${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const text=ctx.measureText(node.textContent),box=node.getBoundingClientRect(),key=node.closest('.layout-key').getBoundingClientRect();
      return {text:node.textContent,height:box.height,width:box.width,textWidth:Math.max(text.width,text.actualBoundingBoxLeft+text.actualBoundingBoxRight),fontHeight:text.fontBoundingBoxAscent+text.fontBoundingBoxDescent,overflow:s.overflow,
        inside:box.top >= key.top-0.5 && box.bottom <= key.bottom+0.5};
    });
    const glyphMetrics=[];
    for (const orientation of ['portrait','landscape']) {
      await input('pt-orientation',orientation);
      const measured=metrics();
      assert(measured.every(m=>m.height+0.5 >= m.fontHeight && m.textWidth<=m.width+0.5 && m.inside && m.overflow==='visible'), 'main glyph box clips font metrics');
      glyphMetrics.push({orientation,keys:measured});
    }
    const narrowRow=[{type:'MacroKey',label:'复制选中到剪贴板',displayText:'复制选中到剪贴板',weight:0.1,tap:{macro:[{type:'edit',action:'copy'}]}},{type:'AlphabetKey',main:'g',weight:1}];
    await upload('layout-import-file',file({default:Array.from({length:10},()=>narrowRow),text_editor:fixture.text_editor}));
    await input('pt-height','10');
    const compact=metrics();
    assert(compact.length===20 && compact.every(m=>m.height+0.5>=m.fontHeight && m.textWidth<=m.width+0.5 && m.inside),'narrow labels or short rows still clip at the minimum font size');
    glyphMetrics.push({orientation:'landscape / 10% height / 10 rows / narrow macro',keys:compact});
    await input('pt-height','');
    await click('#tabbtn-theme');
    const palette={name:'Title palette fixture',isDark:false,version:'2.1',colors:{backgroundColor:'#FFF0D0C0',barColor:'#FFC0D0F0',keyboardColor:'#FFD0F0C0',altKeyTextColor:'#FF123456',keyTextColor:'#FF654321'}};
    await upload('theme-import-file',file(palette));
    await selectTheme(palette.name);
    await click('#tabbtn-layout'); await input('layout-base-select','text_editor');
    const setBorder = async value=>{byId('pt-border').checked=value;byId('pt-border').dispatchEvent(new Event('change',{bubbles:true}));await pause();};
    for (const mode of ['light','dark','auto']) {
      await click(`[data-site-theme="${mode}"]`);
      await setBorder(true);
      assert(getComputedStyle($('.text-editor-titlebar')).backgroundColor==='rgba(0, 0, 0, 0)','bordered title must reveal IME background');
      assert(getComputedStyle($('#layout-preview')).backgroundColor==='rgb(240, 208, 192)','IME title backing must be backgroundColor');
      assert(getComputedStyle($('.text-editor-pad-area')).backgroundColor==='rgb(208, 240, 192)','content background must stay keyboardColor');
      assert(getComputedStyle($('.te-title')).color==='rgb(18, 52, 86)','title foreground changed');
      assert([...document.querySelectorAll('.text-editor-titlebar .te-btn')].every(n=>getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)'), 'global button theme paints text editor buttons');
      await setBorder(false);
      assert(getComputedStyle($('.text-editor-titlebar')).backgroundColor==='rgb(192, 208, 240)','unbordered title must use barColor');
    }
    await setBorder(true);
    api.results.push('text editor title/button surfaces / mode and border switches / complete main font metrics');
    return {pass:api.results,errors:api.errors,metrics:glyphMetrics};
  };
})();
