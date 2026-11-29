const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./dom-app-harness.cjs');

test('离线编辑时布局连接按钮不绑定请求，也不会显示保存成功', () => {
  let calls = 0;
  const { api, registry } = loadApp({ fetch: async () => { calls++; throw new Error('unexpected'); } });
  api.setupImeBridgeActions();
  for (const id of ['layout-ime-load', 'layout-ime-save']) {
    const button = registry.get(id);
    assert.equal(button.disabled, true);
    assert.equal(button.handlers.click?.length || 0, 0);
  }
  assert.equal(calls, 0);
  assert.equal(registry.get('layout-ime-feedback').textContent, '');
});

test('手动读写在连接卡内报告同一结果，不碰二维码提示、不展开 JSON、不重复发送', async () => {
  const calls = [];
  const fixture = { default: [[{ type: 'AlphabetKey', main: 'a', alt: '1' }]] };
  let online = true;
  const { api, registry } = loadApp({ imeApiBase: 'http://127.0.0.1:18080', fetch: async (url, options) => {
    calls.push({ url, method: options.method || 'GET' });
    if (!online) throw new Error('连接中断');
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ json: JSON.stringify(fixture), profile: 'demo' }) };
  } });
  api.setupImeBridgeActions();
  registry.get('layout-ime-profile').value = 'demo';
  registry.get('layout-json-card').open = false;
  registry.get('layout-qr-meta').textContent = '原有二维码提示';
  const feedback = registry.get('layout-ime-feedback');
  async function perform(id, method, message, status) {
    const previous = calls.length;
    await registry.get(id).handlers.click[0]();
    assert.equal(calls.length, previous + 1);
    assert.equal(calls.at(-1).method, method);
    assert.equal(calls.at(-1).url, 'http://127.0.0.1:18080/api/v1/layout' + (method === 'GET' ? '?profile=demo' : ''));
    assert.equal(feedback.textContent, message);
    assert.equal(registry.get('layout-json-status').textContent, message);
    assert.ok(feedback.classList.contains(status));
    assert.equal(registry.get('layout-json-card').open, false);
    assert.equal(registry.get('layout-qr-meta').textContent, '原有二维码提示');
  }
  await perform('layout-ime-load', 'GET', '已从 IME 读取布局', 'ok');
  await perform('layout-ime-save', 'PUT', '布局已保存到 IME（demo）', 'ok');
  online = false;
  await perform('layout-ime-load', 'GET', '读取失败：连接中断', 'err');
  await perform('layout-ime-save', 'PUT', '保存失败：连接中断', 'err');
});
