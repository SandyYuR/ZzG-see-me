const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./dom-app-harness.cjs');

function listeners(object) {
  const table = new Map();
  object.addEventListener = (name, handle) => {
    if (!table.has(name)) table.set(name, []);
    table.get(name).push(handle);
  };
  object.emit = (name, event = {}) => {
    for (const handle of table.get(name) || []) handle(event);
  };
  return object;
}

function scene(initialMode, reducedMotion = false) {
  const { window: host, doc } = loadScript('preview-ripple.js');
  const timers = new Map();
  const writes = [];
  const media = listeners({ matches: reducedMotion });
  listeners(host);
  listeners(doc);
  doc.defaultView = host;
  host.matchMedia = () => media;
  host.getComputedStyle = () => ({ borderTopLeftRadius: '8px' });
  host.localStorage = { getItem: () => initialMode, setItem: (key, value) => writes.push([key, value]) };
  let nextId = 0;
  host.setTimeout = (handle, delay) => { timers.set(++nextId, { handle, delay }); return nextId; };
  host.clearTimeout = id => timers.delete(id);
  const create = doc.createElement.bind(doc);
  doc.createElement = tag => {
    const node = listeners(create(tag));
    node.ownerDocument = doc;
    node.style.getPropertyValue = name => node.style[name] || '';
    node.contains = child => { for (; child; child = child.parentElement) if (child === node) return true; return false; };
    node.remove = () => {
      const parent = node.parentElement;
      if (parent) parent.children.splice(parent.children.indexOf(node), 1);
      node.parentElement = null;
    };
    node.closest = selector => {
      for (let ancestor = node; ancestor; ancestor = ancestor.parentElement) {
        if (selector.startsWith('.') ? ancestor.classList.contains(selector.slice(1)) : ancestor.getAttribute('aria-hidden') === 'true') return ancestor;
      }
      return null;
    };
    return node;
  };
  function box(type, parent, left, top, width, height) {
    const node = doc.createElement('div');
    node.className = type;
    node.getBoundingClientRect = () => ({ left, top, width, height });
    if (parent) parent.appendChild(node);
    return node;
  }
  const root = box('preview', null, 0, 0, 300, 200);
  const board = box('preview-ripple-board', root, 0, 40, 300, 160);
  const first = box('layout-key', board, 10, 50, 40, 30);
  const second = box('layout-key', board, 60, 50, 40, 30);
  const aux = box('layout-key', root, 5, 5, 30, 20);
  const control = doc.createElement('select');
  let color = 0x80204080;
  const attach = () => host.F5aPreviewRipple.attach(root, control, () => color);
  attach();
  function pointer(target, id) {
    const { left, top } = target.getBoundingClientRect();
    return { target, pointerId: id, button: 0, clientX: left + 2, clientY: top + 7 };
  }
  return { root, board, first, second, aux, host, doc, media, timers, writes, attach, control,
    down: (key, id) => root.emit('pointerdown', pointer(key, id)),
    mode: value => { control.value = value; control.emit('change'); },
    color: value => { color = value; },
    expire: () => { for (const timer of Array.from(timers.values())) timer.handle(); }
  };
}

test('none defaults to a static press; releasing a different target clears only the matching pointer', () => {
  const view = scene('unknown');
  assert.equal(view.control.value, 'none');
  view.attach();
  view.down(view.first, 1);
  view.down(view.first, 2);
  view.down(view.second, 3);
  assert.ok(view.first.classList.contains('preview-ripple-static'));
  assert.equal(view.first.querySelector('.preview-ripple-local'), null);
  view.host.emit('pointerup', { target: view.second, pointerId: 1 });
  assert.ok(view.first.classList.contains('pressed'));
  view.host.emit('pointercancel', { pointerId: 2 });
  assert.ok(!view.first.classList.contains('pressed'));
  assert.ok(view.second.classList.contains('pressed'));
  view.root.emit('dragstart');
  assert.ok(!view.second.classList.contains('pressed'));
  assert.equal(view.timers.size, 0);
  assert.deepEqual(view.writes, []);
});

test('key-only clips to the pressed cap, starts at the pointer, leaves no cross-key wave', () => {
  const view = scene('key-only');
  view.down(view.first, 1);
  const mask = view.first.querySelector('.preview-ripple-local');
  assert.equal(mask.parentElement, view.first);
  assert.equal(mask.getAttribute('aria-hidden'), 'true');
  const disk = mask.children[0];
  const radius = parseFloat(disk.style.width) / 2;
  assert.equal(parseFloat(disk.style.left) + radius, 2);
  assert.equal(parseFloat(disk.style.top) + radius, 7);
  assert.equal(view.root.querySelector('.preview-ripple-spread'), null);
  view.host.emit('pointerup', { pointerId: 1 });
  assert.ok(mask.classList.contains('preview-ripple-release'));
  view.expire();
  assert.equal(view.first.children.length, 0);
});

test('spread uses the key center and explicit alpha, caps at eight waves and excludes auxiliary panels', () => {
  const view = scene('spread');
  view.down(view.first, 0);
  const wave = view.board.querySelector('.preview-ripple-spread');
  assert.equal(wave.parentElement, view.board);
  const disk = wave.children[0];
  const radius = parseFloat(disk.style.width) / 2;
  assert.equal(parseFloat(disk.style.left) + radius, 30);
  assert.equal(parseFloat(disk.style.top) + radius, 25);
  assert.match(disk.style.background, /rgba\(32,64,128,0\.50196/);
  for (let id = 1; id <= 16; id++) {
    view.down(view.first, id);
    view.host.emit('pointerup', { pointerId: id });
  }
  assert.equal(view.board.querySelectorAll('.preview-ripple-spread').length, 8);
  view.host.emit('blur');
  assert.equal(view.board.querySelectorAll('.preview-ripple-spread').length, 0);
  view.down(view.aux, 2);
  assert.ok(view.aux.querySelector('.preview-ripple-local'));
  assert.equal(view.root.querySelector('.preview-ripple-spread'), null);
  view.color(0x00204080);
  view.down(view.first, 3);
  assert.ok(view.first.querySelector('.preview-ripple-local'));
  assert.equal(view.root.querySelector('.preview-ripple-spread'), null);
});

test('cancel, capture loss, leaving the key, dragging and rerender remove active layers immediately', () => {
  const view = scene('spread');
  const stops = [
    () => view.host.emit('pointercancel', { pointerId: 7 }),
    () => view.host.emit('lostpointercapture', { pointerId: 7 }),
    () => view.host.emit('pointermove', { pointerId: 7, clientX: 100, clientY: 54 }),
    () => view.root.emit('pointerleave', { pointerId: 7 }),
    () => view.root.emit('dragstart'),
    () => view.host.F5aPreviewRipple.reset(view.root),
    () => { view.doc.hidden = true; view.doc.emit('visibilitychange'); }
  ];
  for (const stop of stops) {
    view.down(view.first, 7);
    assert.ok(view.first.classList.contains('pressed'));
    stop();
    assert.ok(!view.first.classList.contains('pressed'));
    assert.equal(view.first.children.length, 0);
    assert.equal(view.root.querySelector('.preview-ripple-spread'), null);
    assert.equal(view.timers.size, 0);
  }
});

test('spread cuts out a translucent bordered cap while a fully transparent key leaves the gap open', () => {
  const view = scene('spread');
  view.second.classList.add('border-outline');
  view.second.style.setProperty('--preview-key-bg', 'rgba(240, 235, 230, 0.2)');
  view.down(view.first, 1);
  const wave = view.board.querySelector('.preview-ripple-spread');
  assert.match(wave.style.clipPath, /path\(evenodd, "M0 0H300V160H0Z M68 10H92A8 8/);
  view.host.emit('pointercancel', { pointerId: 1 });
  view.second.style.setProperty('--preview-key-bg', 'rgba(240, 235, 230, 0)');
  view.down(view.first, 2);
  assert.equal(view.board.querySelector('.preview-ripple-spread').style.clipPath, undefined);
});

test('mode selection is local-only; reduced motion and a disabled or hidden target do not animate', () => {
  const view = scene();
  view.mode('spread');
  assert.deepEqual(view.writes, [['f5a-editor-preview-ripple-mode', 'spread']]);
  view.down(view.first, 1);
  view.media.matches = true;
  view.media.emit('change');
  assert.equal(view.root.querySelector('.preview-ripple-local'), null);
  view.down(view.second, 2);
  assert.ok(view.second.classList.contains('preview-ripple-static'));
  assert.equal(view.root.querySelector('.preview-ripple-spread'), null);
  view.mode('key-only');
  assert.ok(!view.second.classList.contains('pressed'));
  assert.equal(view.root.dataset.rippleMode, 'key-only');
  view.first.classList.add('placeholder-key-ghost');
  view.down(view.first, 1);
  view.board.setAttribute('aria-hidden', 'true');
  view.down(view.second, 2);
  assert.ok(!view.first.classList.contains('pressed') && !view.second.classList.contains('pressed'));
});
