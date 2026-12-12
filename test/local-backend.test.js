import test from 'node:test';
import assert from 'node:assert/strict';

import { createLocalBackend } from '../dsh-plugin/src/local-backend.js';
import { createStore, KEYS } from '../src/store.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('local backend：写入/读取/删除', async () => {
  const storage = fakeStorage();
  const backend = createLocalBackend(storage);

  await backend.set({ 'ccc:a': { x: 1 }, 'ccc:b': [1, 2] });
  assert.deepEqual(await backend.get(['ccc:a', 'ccc:b', 'ccc:missing']), {
    'ccc:a': { x: 1 },
    'ccc:b': [1, 2],
  });

  await backend.remove(['ccc:a']);
  assert.deepEqual(await backend.get(['ccc:a']), {});
});

test('local backend：脏 JSON 当作不存在，不抛错', async () => {
  const storage = fakeStorage({ 'ccc:bad': '{not json' });
  const backend = createLocalBackend(storage);
  assert.deepEqual(await backend.get(['ccc:bad']), {});
});

test('storage 事件经 store 过滤后只转发 ccc:*', async () => {
  const storage = fakeStorage();
  const listeners = new Set();
  const windowRef = {
    addEventListener: (type, fn) => {
      if (type === 'storage') listeners.add(fn);
    },
    removeEventListener: (type, fn) => listeners.delete(fn),
  };
  const backend = createLocalBackend(storage, { windowRef });
  const store = createStore(backend);

  const seen = [];
  const off = store.onChange((changes) => seen.push(changes));

  for (const fn of listeners) {
    fn({ key: 'ccc:conv:c1', newValue: '{"id":"c1"}', storageArea: storage });
    fn({ key: 'unrelated', newValue: '1', storageArea: storage });
  }
  assert.equal(seen.length, 1, '非 ccc: 前缀的键不应触发回调');
  assert.ok(KEYS.conv('c1') in seen[0]);
  assert.deepEqual(seen[0][KEYS.conv('c1')].newValue, { id: 'c1' });

  off();
  assert.equal(listeners.size, 0);
});

test('local backend：onChange 透传事件，坏 JSON 变 undefined', async () => {
  const storage = fakeStorage();
  const listeners = new Set();
  const windowRef = {
    addEventListener: (_type, fn) => listeners.add(fn),
    removeEventListener: (_type, fn) => listeners.delete(fn),
  };
  const backend = createLocalBackend(storage, { windowRef });
  const changes = [];
  backend.onChange((value) => changes.push(value));

  for (const fn of listeners) fn({ key: 'ccc:x', newValue: '{broken', storageArea: storage });
  assert.equal(changes.length, 1);
  assert.equal(changes[0]['ccc:x'].newValue, undefined);
});

test('local backend：配额错误能映射成 code=quota', async () => {
  const storage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("Failed to execute 'setItem': quota exceeded");
    },
    removeItem: () => {},
  };
  const backend = createLocalBackend(storage);
  const store = createStore(backend);
  await assert.rejects(
    () => store.pin({ convId: 'c', text: 'x', role: 'user' }),
    (err) => err.code === 'quota',
  );
});

test('store.js 在 localStorage backend 上完整可用（钉子跨实例还在）', async () => {
  const storage = fakeStorage();
  const store = createStore(createLocalBackend(storage));

  await store.setField('c1', 'goal', '离线优先缓存');
  const pinned = await store.pin({ convId: 'c1', text: '用 IndexedDB 存七天', role: 'user', messageId: '42' });
  assert.equal(pinned.added, true);

  // 重新构造一次（等价于页面重载）：数据在 localStorage 里
  const reopened = createStore(createLocalBackend(storage));
  const conv = await reopened.getConv('c1');
  assert.equal(conv.pins.length, 1);
  assert.equal(conv.pins[0].messageId, '42');
  assert.equal(conv.card.goal, '离线优先缓存');

  const index = await reopened.listIndex();
  assert.equal(index.length, 1);
});
