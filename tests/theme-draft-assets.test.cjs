const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./dom-app-harness.cjs');

function fakeIndexedDb(records = new Map()) {
  const db = {
    createObjectStore() {}, close() {}, failWrites: false,
    transaction() {
      const staged = new Map(records);
      let aborted = false;
      let finished = false;
      const tx = {
        error: null,
        abort() { aborted = true; queueMicrotask(() => tx.onabort?.()); },
        objectStore() { return {
          getAll() {
            const request = {};
            queueMicrotask(() => {
              request.result = [...staged.values()];
              request.onsuccess?.();
              queueMicrotask(finish);
            });
            return request;
          },
          get(id) {
            const request = {};
            queueMicrotask(() => { request.result = staged.get(id); request.onsuccess?.(); queueMicrotask(finish); });
            return request;
          },
          put(record) {
            if (db.failWrites) { tx.error = new Error('QuotaExceededError'); tx.abort(); }
            else staged.set(record.id, record);
          },
          delete(id) { staged.delete(id); },
        }; },
      };
      function finish() {
        if (aborted || finished) return;
        finished = true;
        records.clear();
        for (const [id, record] of staged) records.set(id, record);
        tx.oncomplete?.();
      }
      return tx;
    },
  };
  return { records, db, open() {
    const request = {};
    queueMicrotask(() => { request.result = db; request.onsuccess?.(); });
    return request;
  } };
}
const mb = 1024 * 1024;
function sizedBlob(size) {
  const blob = new Blob(['payload']);
  Object.defineProperty(blob, 'size', { value: size });
  return blob;
}
function load(records) {
  const indexedDB = fakeIndexedDb(records);
  return { indexedDB, api: loadScript('draft-assets.js', { window: { indexedDB } }).window.F5aDraftAssets };
}

test('真实draft-assets模块允许空主题附件与64MiB字体，背景仍限制20MiB', async () => {
  const { api, indexedDB } = load();
  await api.saveThemeResource('empty', new Blob([]), []);
  await api.saveThemeResource('font', sizedBlob(64 * mb), ['empty']);
  assert.equal(indexedDB.records.get('font').kind, 'theme-resource');
  assert.equal((await api.load(['empty'])).get('empty').size, 0);
  await assert.rejects(api.saveThemeResource('too-big', sizedBlob(64 * mb + 1), ['font']), /64 MB/);
  await assert.rejects(api.save('image', sizedBlob(20 * mb + 1), []), /20 MB/);
  await assert.rejects(api.save('empty-image', new Blob([]), []), /为空/);
});

test('资源缓存按256MiB预算保护保留记录，旧背景仍按64MiB预算计算', async () => {
  const { api, indexedDB } = load();
  for (let index = 0; index < 4; index++) {
    await api.saveThemeResource('resource-' + index, sizedBlob(64 * mb), [...indexedDB.records.keys()]);
  }
  const retained = [...indexedDB.records.keys()];
  await assert.rejects(api.saveThemeResource('overflow', new Blob(['x']), retained), /总缓存超过 256 MB/);
  assert.deepEqual([...indexedDB.records.keys()], retained, '超限事务不能逐出仍引用的文件');
  await api.saveThemeResource('replacement', new Blob(['small']), ['resource-0']);
  assert.deepEqual([...indexedDB.records.keys()], ['resource-0', 'replacement'], '只能回收未引用旧资源');
  const old = new Map([
    ['old-a', { id: 'old-a', blob: sizedBlob(20 * mb) }],
    ['old-b', { id: 'old-b', blob: sizedBlob(20 * mb) }],
    ['old-c', { id: 'old-c', blob: sizedBlob(20 * mb) }],
  ]);
  const legacy = load(old);
  await assert.rejects(legacy.api.save('next', sizedBlob(5 * mb), [...old.keys()]), /背景图片草稿超过 64 MB/);
  await legacy.api.saveThemeResource('font', sizedBlob(64 * mb), [...old.keys()]);
  assert.equal(old.size, 4, '主题资源不错误消耗背景专用64MiB预算');
});

test('真实存储quota失败传播且事务回滚不丢旧主题资源', async () => {
  const { api, indexedDB } = load();
  await api.saveThemeResource('saved', new Blob(['original']), []);
  indexedDB.db.failWrites = true;
  await assert.rejects(api.saveThemeResource('new', new Blob(['new']), []), /QuotaExceededError/);
  assert.equal(await indexedDB.records.get('saved').blob.text(), 'original');
  assert.equal(indexedDB.records.has('new'), false);
});
