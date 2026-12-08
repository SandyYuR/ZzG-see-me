const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/theme-surface-preview.js'), 'utf8');
function moduleHost(extra = {}) {
  const window = { ...extra };
  vm.runInNewContext(source, { window, console });
  return { api: window.F5aThemeSurfacePreview, window };
}
const { api } = moduleHost();
const plain = value => JSON.parse(JSON.stringify(value));
const fields = {
  surfaceImages: { KEY: 'generic.png', KEY_PRESSED: 'generic-down.png', LETTER: 'letter.png', LETTER_PRESSED: 'letter-down.png', FUNCTION: 'function.png', FUNCTION_PRESSED: 'function-down.png', ACTION: 'action.png', ACTION_PRESSED: 'action-down.png', SPACE: 'space.9.png', SPACE_PRESSED: 'space-down.9.png', BACKSPACE: 'backspace.png', BACKSPACE_PRESSED: 'backspace-down.png', SPACE_DECORATION: 'decoration.9.png' },
  keySurfaceImages: { 'text/1/1': { normal: 'own.png', preserveArt: true, joinLeft: true }, 'text/1/2': { pressed: 'own-down.png', joinRight: true } }
};
const selected = (spec, missing = []) => api.selectImages(spec, ref => !missing.includes(ref));

test('native keys select own, special, variant and generic images in order without mutating theme', () => {
  const before = JSON.stringify(fields);
  const spec = api.resolveKeySpec(fields, { type: 'AlphabetKey', keyAddress: 'text/1/1' });
  assert.deepEqual(plain(spec.normal.map(item => item.ref)), ['own.png', 'letter.png', 'generic.png']);
  assert.equal(selected(spec).normal.ref, 'own.png');
  assert.equal(selected(spec, ['own.png']).normal.ref, 'letter.png');
  assert.equal(selected(spec, ['own.png', 'letter.png']).normal.ref, 'generic.png');
  assert.equal(selected(spec, ['own.png', 'letter.png', 'generic.png']).normal, null);
  assert.equal(JSON.stringify(fields), before);
});

test('own normal suppresses category pressed only after successful decoding', () => {
  const spec = api.resolveKeySpec(fields, { type: 'AlphabetKey', keyAddress: 'text/1/1' });
  assert.equal(selected(spec).pressed, null);
  assert.equal(selected(spec, ['own.png']).pressed.ref, 'letter-down.png');
  const ownPressed = api.resolveKeySpec(fields, { type: 'AlphabetKey', keyAddress: 'text/1/2' });
  assert.equal(selected(ownPressed).pressed.ref, 'own-down.png');
  assert.equal(selected(ownPressed, ['own-down.png']).pressed.ref, 'letter-down.png');
});

test('space special normal suppresses generic pressed while backspace allows its variant fallback', () => {
  const space = api.resolveKeySpec(fields, { type: 'SpaceKey' });
  assert.equal(selected(space, ['space-down.9.png']).pressed, null);
  assert.equal(selected(space).normal.preserveArt, true);
  assert.equal(selected(space, ['space.9.png', 'space-down.9.png']).pressed.ref, 'function-down.png');
  assert.equal(selected(space).decoration, null);
  assert.equal(selected(space, ['space.9.png']).decoration.ref, 'decoration.9.png');
  const backspace = api.resolveKeySpec(fields, { type: 'BackspaceKey' });
  assert.equal(selected(backspace, ['backspace-down.png']).pressed.ref, 'function-down.png');
});

test('type and variant slot precedence matches KeyView, including AltForeground', () => {
  for (const [key, expected] of [
    [{ type: 'ReturnKey', variant: 'normal' }, 'ACTION'],
    [{ type: 'AlphabetKey', variant: 'accent' }, 'ACTION'],
    [{ type: 'SpaceKey', variant: 'accent' }, 'SPACE'],
    [{ type: 'LayoutSwitchKey', variant: 'normal' }, 'FUNCTION'],
    [{ type: 'ImageLayoutSwitchKey', variant: 'altForeground' }, 'LETTER'],
    [{ type: 'ImageLayoutSwitchKey', viewId: 'button_layout_switch' }, 'FUNCTION'],
    [{ type: 'LanguageKey', variant: 'altForeground' }, 'LETTER'],
    [{ type: 'StickyModifierKey' }, 'FUNCTION']
  ]) assert.equal(selected(api.resolveKeySpec(fields, key)).normal.slot, expected);
});

test('transparent and sticky active keys bypass all skins and decoration', () => {
  for (const flag of ['transparentBackground', 'stickyActive']) {
    const spec = api.resolveKeySpec(fields, { type: 'SpaceKey', keyAddress: 'text/1/1', [flag]: true });
    assert.deepEqual(plain(selected(spec)), { normal: null, pressed: null, selected: null, decoration: null });
  }
});

test('join flags remove only their own horizontal inset and preserveArt stays per key', () => {
  const spec = api.resolveKeySpec(fields, { keyAddress: 'text/1/1' });
  assert.equal(spec.normal[0].preserveArt, true);
  assert.equal(spec.normal[1].preserveArt, false);
  assert.deepEqual(plain(api.faceInsets(spec, { horizontal: 7, vertical: 3 })), { left: 0, right: 7, top: 3, bottom: 3 });
  assert.deepEqual(plain(api.faceInsets(api.resolveKeySpec(fields, { keyAddress: 'text/1/2' }), { left: 8, right: 9, top: 4, bottom: 5 })), { left: 8, right: 0, top: 4, bottom: 5 });
});

test('bar and candidate flags affect their native slots and explicit nine-patch option wins', () => {
  const theme = { candidateBarUsesNinePatch: false, barUsesSurfaceImage: false, surfaceImages: { BAR: 'bar.9.png', TOOL: 'tool.9.png', PREEDIT: 'preedit.9.png', CANDIDATE: 'candidate.9.png', CANDIDATE_HIGHLIGHT: 'active.png', SYMBOL: 'symbol.png', SYMBOL_HIGHLIGHT: 'symbol-active.png' } };
  assert.equal(api.resolveSurfaceSpec(theme, 'BAR').normal.length, 0);
  assert.equal(api.resolveSurfaceSpec(theme, 'TOOL').normal[0].useNinePatch, false);
  assert.equal(api.resolveSurfaceSpec(theme, 'TOOL', { barStyle: false }).normal[0].useNinePatch, true);
  assert.equal(api.resolveSurfaceSpec(theme, 'CANDIDATE').normal[0].useNinePatch, false);
  assert.equal(api.resolveSurfaceSpec(theme, 'CANDIDATE', { useNinePatch: true }).normal[0].useNinePatch, true);
  assert.equal(api.resolveSurfaceSpec(theme, 'PREEDIT').normal[0].useNinePatch, true);
  assert.equal(selected(api.resolveSurfaceSpec(theme, 'SYMBOL')).selected.ref, 'symbol-active.png');
});

function rawPatch({ width = 8, height = 8, x = [2, 4], y = [2, 4], cx = [1, 5], cy = [1, 5], white = false } = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const set = (px, py, color) => data.set(color, (py * width + px) * 4);
  if (white) for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) set(px, py, [255, 255, 255, 255]);
  for (let py = 1; py < height - 1; py++) for (let px = 1; px < width - 1; px++) set(px, py, px > 2 && px < width - 3 && py > 2 && py < height - 3 ? [255, 0, 0, 255] : [0, 0, 255, 255]);
  function mark(divs, pixel) { for (let j = 0; j < divs.length; j += 2) for (let i = divs[j]; i < divs[j + 1]; i++) set(...pixel(i), [0, 0, 0, 255]); }
  mark(x, i => [i + 1, 0]); mark(y, i => [0, i + 1]); mark(cx, i => [i + 1, height - 1]); mark(cy, i => [width - 1, i + 1]);
  return { width, height, data, set };
}

test('source .9.png removes exactly one border pixel and leaves all source bytes untouched', () => {
  const raw = rawPatch(); const before = Buffer.from(raw.data);
  const patch = api.parseNinePatch(raw.width, raw.height, raw.data);
  assert.deepEqual(plain({ width: patch.width, height: patch.height, x: patch.x, y: patch.y, xDivs: patch.xDivs, yDivs: patch.yDivs }), { width: 6, height: 6, x: 1, y: 1, xDivs: [2, 4], yDivs: [2, 4] });
  assert.deepEqual(plain(patch.content), { left: 1, right: 1, top: 1, bottom: 1 });
  assert.deepEqual(Buffer.from(raw.data), before);
});

test('marker parser accepts transparent RGB, white borders and bottom/right optical red', () => {
  const raw = rawPatch({ cx: [], cy: [] });
  raw.set(0, 0, [8, 16, 32, 0]); raw.set(1, 7, [255, 0, 0, 255]); raw.set(7, 1, [255, 0, 0, 255]);
  assert.deepEqual(plain(api.parseNinePatch(8, 8, raw.data).declared), { left: 0, right: 0, top: 0, bottom: 0 });
  const white = rawPatch({ white: true });
  assert.equal(api.parseNinePatch(8, 8, white.data).width, 6);
});

test('invalid or missing source markers fail rather than painting marker borders', () => {
  const cases = [
    [rawPatch({ x: [] }), /missing stretch/],
    [rawPatch({ cx: [0, 1, 3, 4] }), /content markers/]
  ];
  const gray = rawPatch(); gray.set(3, 0, [0, 0, 0, 128]); cases.push([gray, /marker/]);
  const corner = rawPatch(); corner.set(7, 0, [255, 255, 255, 255]); cases.push([corner, /corner/]);
  for (const [raw, error] of cases) assert.throws(() => api.parseNinePatch(raw.width, raw.height, raw.data), error);
});

test('multiple stretch strips share excess space proportionally and fixed regions survive', () => {
  const segments = plain(api.axisSegments(12, [2, 3, 7, 10], 28));
  assert.deepEqual(segments.map(v => v.destinationLength), [2, 5, 4, 15, 2]);
  assert.equal(segments.reduce((n, value) => n + value.destinationLength, 0), 28);
  const small = plain(api.axisSegments(12, [2, 3, 7, 10], 4));
  assert.deepEqual(small.map(v => v.destinationLength), [1, 0, 2, 0, 1]);
});

test('patch drawing crops source markers and preserves fixed corner dimensions', () => {
  const raw = rawPatch(), patch = api.parseNinePatch(8, 8, raw.data), calls = [];
  const image = {};
  api.drawPatch({ drawImage(...args) { calls.push(args); } }, image, patch, 5, 7, 30, 20);
  assert.equal(calls.length, 9);
  assert.deepEqual(calls[0].slice(1), [1, 1, 2, 2, 5, 7, 2, 2]);
  assert.deepEqual(calls[4].slice(1), [3, 3, 2, 2, 7, 9, 26, 16]);
  assert.deepEqual(calls[8].slice(1), [5, 5, 2, 2, 33, 25, 2, 2]);
  assert.ok(calls.every(call => call[1] >= 1 && call[2] >= 1 && call[1] + call[3] <= 7 && call[2] + call[4] <= 7));
});

test('preserveArt keeps patch source height with horizontal stretching; corner scale affects both axes', () => {
  const raw = rawPatch(), patch = api.parseNinePatch(8, 8, raw.data), calls = [];
  api.drawPatch({ drawImage(...args) { calls.push(args); } }, {}, patch, 0, 0, 60, 12, { preserveArt: true, patchScale: 3 });
  assert.equal(calls[0][7], 4); assert.equal(calls[0][8], 4);
  assert.equal(calls[4][8], 4);
  assert.equal(calls[4][7], 52);
  assert.deepEqual(plain(api.patchPadding(patch, 60, 12, { preserveArt: true })), { left: 2, right: 2, top: 2, bottom: 2 });
  assert.deepEqual(plain(api.patchPadding(patch, 60, 60, { patchScale: 3 })), { left: 3, right: 3, top: 3, bottom: 3 });
});

test('content bounds use center-line opacity to exclude shadows even without content markers', () => {
  const raw = rawPatch({ width: 10, height: 10, x: [3, 5], y: [3, 5], cx: [], cy: [] });
  for (let y = 1; y < 9; y++) for (let x = 1; x < 9; x++) raw.set(x, y, [20, 40, 60, x < 3 || x > 6 || y < 3 || y > 6 ? 24 : 255]);
  const patch = api.parseNinePatch(10, 10, raw.data);
  assert.deepEqual(plain(patch.content), { left: 2, right: 2, top: 2, bottom: 2 });
  assert.deepEqual(plain(api.patchPadding(patch, 40, 30)), { left: 2, right: 2, top: 2, bottom: 2 });
});

function compiledPng({ width = 36, height = 44, x = [11, 25], y = [14, 25], content = [6, 6, 9, 16], colors = 9 } = {}) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  function chunk(name, data) { const out = Buffer.alloc(data.length + 12); out.writeUInt32BE(data.length); out.write(name, 4, 'ascii'); data.copy(out, 8); return out; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const data = Buffer.alloc(32 + 4 * (x.length + y.length + colors));
  data[1] = x.length; data[2] = y.length; data[3] = colors;
  content.forEach((value, i) => data.writeInt32BE(value, 12 + i * 4));
  [...x, ...y].forEach((value, i) => data.writeInt32BE(value, 32 + i * 4));
  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('npTc', data), chunk('IEND', Buffer.alloc(0))]);
}

test('compiled npTc metadata reads network-endian padding and never crops its decoded pixels', () => {
  const patch = api.parsePngNinePatch(compiledPng());
  assert.deepEqual(plain(patch.xDivs), [11, 25]);
  assert.equal(patch.x, 0); assert.equal(patch.y, 0);
  assert.deepEqual(plain(patch.declared), { left: 6, right: 6, top: 9, bottom: 16 });
  assert.deepEqual(plain(api.patchPadding(patch, 80, 84)), { left: 6, right: 6, top: 9, bottom: 16 });
  assert.throws(() => api.parsePngNinePatch(compiledPng({ x: [25, 11] })), /Invalid compiled/);
  assert.throws(() => api.parsePngNinePatch(compiledPng({ colors: 8 })), /Invalid compiled/);
  assert.throws(() => api.parsePngNinePatch(compiledPng().subarray(0, 65)), /Truncated/);
});

function eventTarget(target = {}) {
  const listeners = new Map();
  target.addEventListener = (type, fn) => { const set = listeners.get(type) || new Set(); set.add(fn); listeners.set(type, set); };
  target.removeEventListener = (type, fn) => listeners.get(type)?.delete(fn);
  target.emit = (type, event = {}) => { for (const fn of listeners.get(type) || []) fn(event); };
  target.listenerCount = () => [...listeners.values()].reduce((n, set) => n + set.size, 0);
  return target;
}
function domScene(extra = {}) {
  let nextCanvas = 0;
  const canvases = [];
  const host = moduleHost(eventTarget({ devicePixelRatio: 1, ...extra }));
  const document = { defaultView: host.window };
  const element = eventTarget({ ownerDocument: document, style: { backgroundColor: '#123456', backgroundImage: 'linear-gradient(red,blue)', backgroundSize: 'cover' }, clientWidth: 50, clientHeight: 30 });
  const createCanvas = (width, height) => {
    const canvas = { width, height, id: ++nextCanvas, calls: [], source: null };
    const context = { scale(...args) { canvas.scale = args; }, drawImage(image, ...args) { canvas.calls.push({ image, args }); canvas.source = image; }, getImageData() { return { data: canvas.source.data }; } };
    canvas.getContext = () => context;
    canvas.toDataURL = () => 'data:image/png;base64,canvas-' + canvas.id;
    canvases.push(canvas);
    return canvas;
  };
  const options = { createCanvas, loadImage: async url => ({ width: 4, height: 6, url }), resolveAsset: ref => 'blob:' + ref };
  return { ...host, document, element, canvases, options };
}

test('pressed-only padding stays stable at rest, press and release in DOM and Canvas', async () => {
  const scene = domScene(), raw = rawPatch(), reports = [];
  scene.options.loadImage = async url => ({ width: raw.width, height: raw.height, data: raw.data, url });
  const spec = scene.api.resolveKeySpec({ surfaceImages: { LETTER_PRESSED: 'pressed.9.png' } }, { type: 'AlphabetKey' });
  const controller = scene.api.apply(scene.element, spec, { ...scene.options, onPaint: value => reports.push(value) });
  await controller.ready;
  const padding = plain(controller.labelPadding());
  assert.ok(padding && padding.top > 0);
  assert.equal(controller.painted, false);
  assert.deepEqual(plain(reports.at(-1).labelPadding), padding);
  controller.setPressed(true);
  assert.equal(controller.painted, true);
  assert.deepEqual(plain(reports.at(-1).labelPadding), padding);
  controller.setPressed(false);
  assert.equal(controller.painted, false);
  assert.deepEqual(plain(reports.at(-1).labelPadding), padding);
  assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
  const drawCalls = [];
  const context = { drawImage: (...args) => drawCalls.push(args) };
  const options = { ...scene.options, width: 50, height: 30 };
  const rest = await scene.api.paintToCanvas(context, spec, options);
  assert.equal(rest.painted, false);
  assert.equal(drawCalls.length, 0);
  assert.deepEqual(plain(rest.labelPadding), padding);
  const down = await scene.api.paintToCanvas(context, spec, { ...options, pressed: true });
  assert.equal(down.painted, true);
  assert.deepEqual(plain(down.labelPadding), padding);
  controller.dispose();
  assert.equal(reports.at(-1).labelPadding, null);
});

test('missing pressed-only images clear padding in both preview renderers', async () => {
  const scene = domScene(), reports = [];
  const spec = scene.api.resolveKeySpec({ surfaceImages: { LETTER_PRESSED: 'missing.9.png' } });
  const options = { ...scene.options, resolveAsset: () => null, onPaint: value => reports.push(value) };
  const controller = scene.api.apply(scene.element, spec, options); await controller.ready;
  assert.equal(reports.at(-1).labelPadding, null);
  const result = await scene.api.paintToCanvas({ drawImage() {} }, spec, { ...options, width: 50, height: 30 });
  assert.equal(result.labelPadding, null);
  controller.dispose();
});

test('DOM application paints behind text, preserves base color and restores only owned styles', async () => {
  const scene = domScene(); const initial = { ...scene.element.style };
  const spec = scene.api.resolveKeySpec(fields, { type: 'AlphabetKey' });
  const controller = scene.api.apply(scene.element, spec, scene.options);
  await controller.ready;
  assert.equal(controller.selection.normal.ref, 'letter.png');
  assert.ok(scene.element.style.backgroundImage.startsWith('url("data:image/png'));
  assert.equal(scene.element.style.backgroundColor, initial.backgroundColor);
  assert.equal(scene.element.style.backgroundSize, '100% 100%');
  assert.equal(scene.element.children, undefined);
  scene.element.style.color = 'yellow';
  controller.dispose();
  assert.equal(scene.element.style.backgroundImage, initial.backgroundImage);
  assert.equal(scene.element.style.backgroundSize, initial.backgroundSize);
  assert.equal(scene.element.style.backgroundColor, initial.backgroundColor);
  assert.equal(scene.element.style.color, 'yellow');
  assert.equal(scene.element.listenerCount(), 0); assert.equal(scene.window.listenerCount(), 0);
});

test('decode failures continue native priority and complete failure leaves base styles unchanged', async () => {
  const scene = domScene();
  scene.options.loadImage = async url => { if (url === 'blob:own.png') throw new Error('decode failed'); return { width: 4, height: 6, url }; };
  const controller = scene.api.apply(scene.element, scene.api.resolveKeySpec(fields, { keyAddress: 'text/1/1' }), scene.options);
  await controller.ready;
  assert.equal(controller.selection.normal.ref, 'letter.png');
  assert.equal(controller.selection.pressed.ref, 'letter-down.png');
  const failed = scene.api.apply(scene.element, scene.api.resolveKeySpec(fields), { ...scene.options, resolveAsset() { throw new Error('missing'); } });
  await failed.ready;
  assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
  assert.equal(scene.element.style.backgroundColor, '#123456');
});

test('pointer release on another element and blur reset presses without clearing other pointers', async () => {
  const scene = domScene(); const controller = scene.api.apply(scene.element, scene.api.resolveKeySpec(fields), scene.options);
  await controller.ready;
  scene.element.emit('pointerdown', { pointerId: 1, button: 0 });
  assert.equal(scene.canvases.at(-1).calls[0].image.url, 'blob:letter-down.png');
  scene.element.emit('pointerdown', { pointerId: 2, button: 0 });
  scene.window.emit('pointerup', { pointerId: 1 });
  assert.equal(scene.canvases.at(-1).calls[0].image.url, 'blob:letter-down.png');
  scene.window.emit('pointercancel', { pointerId: 2 });
  assert.equal(scene.canvases.at(-1).calls[0].image.url, 'blob:letter.png');
  scene.element.emit('pointerdown', { pointerId: 3, button: 0 }); scene.window.emit('blur');
  assert.equal(scene.canvases.at(-1).calls[0].image.url, 'blob:letter.png');
  controller.dispose();
});

test('stale asynchronous loads cannot paint over a replacement controller or after disposal', async () => {
  const scene = domScene(); let finish;
  const stalled = new Promise(resolve => { finish = resolve; });
  const old = scene.api.apply(scene.element, scene.api.resolveSurfaceSpec({ surfaceImages: { KEY: 'old.png' } }, 'KEY'), { ...scene.options, loadImage: () => stalled });
  await Promise.resolve();
  const current = scene.api.apply(scene.element, scene.api.resolveSurfaceSpec({ surfaceImages: { KEY: 'new.png' } }, 'KEY'), scene.options);
  await current.ready; const currentBackground = scene.element.style.backgroundImage;
  finish({ width: 4, height: 6, url: 'old' }); await old.ready;
  assert.equal(scene.element.style.backgroundImage, currentBackground);
  current.dispose(); assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
});

test('selected candidate without selected art returns to caller color; dedicated pressed art still wins', async () => {
  const scene = domScene();
  const spec = scene.api.resolveSurfaceSpec({ surfaceImages: { CANDIDATE: 'normal.png', CANDIDATE_PRESSED: 'down.png' } }, 'CANDIDATE');
  const controller = scene.api.apply(scene.element, spec, scene.options); await controller.ready;
  controller.setSelected(true); assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
  controller.setPressed(true); assert.equal(scene.canvases.at(-1).calls[0].image.url, 'blob:down.png');
  controller.setPressed(false); assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
  controller.setSelected(false); assert.equal(scene.canvases.at(-1).calls[0].image.url, 'blob:normal.png');
  controller.dispose();
});

test('nine-patch opt-out rejects patch images while ordinary PNG remains usable', async () => {
  const scene = domScene(), raw = rawPatch();
  scene.options.loadImage = async url => ({ width: raw.width, height: raw.height, data: raw.data, url });
  let controller = scene.api.apply(scene.element, scene.api.resolveSurfaceSpec({ candidateBarUsesNinePatch: false, surfaceImages: { TOOL: 'tool.9.png' } }, 'TOOL'), scene.options);
  await controller.ready; assert.equal(controller.selection.normal, null);
  assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
  controller = scene.api.apply(scene.element, scene.api.resolveSurfaceSpec({ candidateBarUsesNinePatch: false, surfaceImages: { TOOL: 'tool.png' } }, 'TOOL'), scene.options);
  await controller.ready; assert.equal(controller.selection.normal.ref, 'tool.png');
  controller.dispose();
});

test('join insets, source crop and mapped label padding reach the renderer without changing source', async () => {
  const scene = domScene(), raw = rawPatch(), before = Buffer.from(raw.data);
  scene.options.loadImage = async url => ({ width: raw.width, height: raw.height, data: raw.data, url });
  const spec = scene.api.resolveKeySpec({ keySurfaceImages: { 'text/1/1': { normal: 'cap.9.png', joinLeft: true } } }, { keyAddress: 'text/1/1' });
  const controller = scene.api.apply(scene.element, spec, { ...scene.options, insets: { horizontal: 5, vertical: 3 } });
  await controller.ready;
  assert.deepEqual(scene.canvases.at(-1).calls[0].args.slice(0, 6), [1, 1, 2, 2, 0, 3]);
  assert.deepEqual(plain(controller.labelPadding()), { left: 1, right: 6, top: 4, bottom: 4 });
  assert.deepEqual(Buffer.from(raw.data), before);
  controller.resize(100, 50); assert.equal(scene.canvases.at(-1).width, 100);
  controller.dispose();
});

test('floating candidates choose the first usable patch and honor their own flag', async () => {
  const scene = domScene(), raw = rawPatch();
  scene.options.loadImage = async url => ({ width: raw.width, height: raw.height, data: raw.data, url });
  const theme = { surfaceImages: { PREEDIT: 'preedit.png', CANDIDATE: 'candidate.9.png', TOOL: 'tool.9.png' } };
  const spec = scene.api.resolveSurfaceSpec(theme, 'FLOATING_CANDIDATE');
  assert.deepEqual(plain(spec.normal.map(item => item.ref)), ['preedit.png', 'candidate.9.png', 'tool.9.png']);
  const controller = scene.api.apply(scene.element, spec, scene.options); await controller.ready;
  assert.equal(controller.selection.normal.ref, 'candidate.9.png');
  assert.notEqual(controller.labelPadding(true), null);
  assert.equal(scene.api.resolveSurfaceSpec({ ...theme, floatingCandidatesUseNinePatch: false }, 'FLOATING_CANDIDATE').normal.length, 0);
  controller.dispose();
});

test('paint callbacks report actual image visibility, restore and pressed-only overlays', async () => {
  const scene = domScene(), events = [];
  const spec = scene.api.resolveSurfaceSpec({ surfaceImages: { KEY_PRESSED: 'down.png' } }, 'KEY');
  const controller = scene.api.apply(scene.element, spec, { ...scene.options, onPaint: event => events.push(event) });
  await controller.ready;
  assert.equal(controller.painted, false);
  assert.equal(events.at(-1).current, null);
  controller.setPressed(true);
  assert.equal(controller.painted, true);
  assert.equal(events.at(-1).current.ref, 'down.png');
  assert.equal(events.at(-1).selection.normal, null);
  controller.dispose();
  assert.equal(events.at(-1).painted, false);
  assert.equal(scene.element.style.backgroundColor, '#123456');
});

test('zero-sized hosts and failed canvas output never report painted art', async () => {
  const scene = domScene(), events = [];
  const spec = scene.api.resolveSurfaceSpec({ surfaceImages: { KEY: 'normal.png' } }, 'KEY');
  const controller = scene.api.apply(scene.element, spec, { ...scene.options, width: 0, onPaint: event => events.push(event) });
  await controller.ready;
  assert.equal(controller.selection.normal.ref, 'normal.png');
  assert.equal(controller.painted, false); assert.equal(events.at(-1).painted, false);
  controller.resize(60, 30); assert.equal(controller.painted, true);
  controller.dispose();
  const create = scene.options.createCanvas;
  const failed = scene.api.apply(scene.element, spec, { ...scene.options, onPaint: event => events.push(event), createCanvas(w, h) {
    const canvas = create(w, h); canvas.toDataURL = () => { throw new Error('failed'); }; return canvas;
  } });
  await failed.ready;
  assert.equal(events.at(-1).painted, false); assert.equal(failed.painted, false);
  failed.dispose();
});

test('source extension comes from resolved archive path and malformed bytes reject a candidate', async () => {
  const scene = domScene(), raw = rawPatch();
  scene.options.loadImage = async url => ({ width: raw.width, height: raw.height, data: raw.data, url });
  scene.options.resolveAsset = ref => ({ url: 'blob:' + ref, filename: ref === 'native-source' ? 'nested/key.9.png' : 'regular.png' });
  const spec = scene.api.resolveSurfaceSpec({ surfaceImages: { KEY: 'native-source' } }, 'KEY');
  const controller = scene.api.apply(scene.element, spec, scene.options); await controller.ready;
  assert.equal(scene.canvases.at(-1).calls.length, 9);
  controller.dispose();
  scene.options.resolveAsset = ref => ({ url: 'blob:' + ref, filename: 'image.png', bytes: new Uint8Array([1, 2, 3]) });
  const failed = scene.api.apply(scene.element, spec, scene.options); await failed.ready;
  assert.equal(failed.selection.normal, null);
  assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
  failed.dispose();
});

test('resize observers are disconnected on disposal and cannot repaint stale elements', async () => {
  let resize, disconnected = false;
  class Observer { constructor(callback) { resize = callback; } observe() {} disconnect() { disconnected = true; } }
  const scene = domScene({ ResizeObserver: Observer });
  const controller = scene.api.apply(scene.element, scene.api.resolveKeySpec(fields), scene.options); await controller.ready;
  scene.element.clientWidth = 90; resize(); assert.equal(scene.canvases.at(-1).width, 90);
  controller.dispose(); const count = scene.canvases.length;
  resize(); assert.equal(disconnected, true); assert.equal(scene.canvases.length, count);
});

test('malformed patch falls back, and canvas serialization failure preserves base color', async () => {
  const scene = domScene(), raw = rawPatch({ x: [] });
  scene.options.loadImage = async url => ({ width: raw.width, height: raw.height, data: raw.data, url });
  const spec = scene.api.resolveKeySpec({ surfaceImages: { LETTER: 'bad.9.png', KEY: 'fallback.png' } });
  const controller = scene.api.apply(scene.element, spec, scene.options); await controller.ready;
  assert.equal(controller.selection.normal.ref, 'fallback.png');
  controller.dispose();
  const create = scene.options.createCanvas;
  const failed = scene.api.apply(scene.element, spec, { ...scene.options, createCanvas(width, height) { const canvas = create(width, height); canvas.toDataURL = () => { throw new Error('tainted'); }; return canvas; } });
  await failed.ready;
  assert.equal(scene.element.style.backgroundImage, 'linear-gradient(red,blue)');
  assert.equal(scene.element.style.backgroundColor, '#123456');
  failed.dispose();
});
