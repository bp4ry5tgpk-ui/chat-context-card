import test from 'node:test';
import assert from 'node:assert/strict';

import { createStore, StoreError, KEYS } from '../src/store.js';
import { createMemoryBackend } from './helpers/memory-backend.js';
import { emptyConv, SCHEMA_VERSION } from '../src/core/schema.js';

function setup(storeOptions = {}) {
  const backend = createMemoryBackend();
  let t = 1000;
  const store = createStore(backend, { now: () => (t += 1), ...storeOptions });
  return { backend, store };
}

test('ensureMeta：只写一次', async () => {
  const { backend, store } = setup();
  const meta = await store.ensureMeta('0.1.0');
  assert.equal(meta.schema, SCHEMA_VERSION);
  assert.equal(meta.extVersion, '0.1.0');

  const writes = backend.stats.writes;
  assert.deepEqual(await store.ensureMeta('0.1.0'), meta);
  assert.equal(backend.stats.writes, writes, '第二次不应再写');
});

test('pin：建会话、落盘、进索引', async () => {
  const { store } = setup();
  const r = await store.pin({ convId: 'c1', text: 'hello', role: 'user' });
  assert.equal(r.added, true);

  const conv = await store.getConv('c1');
  assert.equal(conv.pins.length, 1);
  assert.equal(conv.pins[0].text, 'hello');
  assert.match(conv.pins[0].msgKey, /^u:[0-9a-f]{8}$/);

  const index = await store.listIndex();
  assert.equal(index.length, 1);
  assert.equal(index[0].id, 'c1');
  assert.equal(index[0].pins, 1);
});

test('pin：同一条消息重复钉被拒（按 msgKey）', async () => {
  const { store } = setup();
  await store.pin({ convId: 'c1', text: 'hello', role: 'user' });
  const dup = await store.pin({ convId: 'c1', text: '  hello ', role: 'user' });
  assert.equal(dup.added, false);
  assert.equal(dup.reason, 'duplicate');
  assert.equal((await store.getConv('c1')).pins.length, 1);
});

test('pin：同一文字、不同 messageId 的两条消息都能钉住', async () => {
  const { store } = setup();
  const a = await store.pin({ convId: 'c', text: '继续', role: 'user', messageId: '101' });
  const b = await store.pin({ convId: 'c', text: '继续', role: 'user', messageId: '205' });
  assert.equal(a.added, true);
  assert.equal(b.added, true);
  assert.equal((await store.getConv('c')).pins.length, 2);

  const dup = await store.pin({ convId: 'c', text: '继续', role: 'user', messageId: '101' });
  assert.equal(dup.added, false);
  assert.equal(dup.reason, 'duplicate');
});

test('pin：满 200 条拒绝', async () => {
  const { store } = setup();
  const pins = Array.from({ length: 200 }, (_, i) => ({
    id: `p${i}`,
    msgKey: `u:${i}`,
    text: `t${i}`,
    role: 'user',
    pinnedAt: i + 1,
  }));
  await store.saveConv({ ...emptyConv('big', 1), pins });

  const over = await store.pin({ convId: 'big', text: 'overflow', role: 'user' });
  assert.equal(over.added, false);
  assert.equal(over.reason, 'limit');
  assert.equal((await store.getConv('big')).pins.length, 200);
});

test('unpin：删除与找不到', async () => {
  const { store } = setup();
  const pinned = await store.pin({ convId: 'c', text: 'x', role: 'user' });
  const pinId = pinned.conv.pins[0].id;

  assert.equal((await store.unpin('c', pinId)).removed, true);
  assert.equal((await store.getConv('c')).pins.length, 0);
  assert.equal((await store.unpin('c', 'nope')).removed, false);
  assert.equal((await store.unpin('missing', pinId)).removed, false);
});

test('setField：落盘、未知字段拒绝', async () => {
  const { store } = setup();
  const r = await store.setField('c', 'goal', '第一段\n\n第二段');
  assert.equal(r.ok, true);
  assert.equal((await store.getConv('c')).card.goal, '第一段\n\n第二段');

  const bad = await store.setField('c', 'bogus', 'x');
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'unknown-field');
});

test('clearPins：清钉子但保留手填卡片', async () => {
  const { store } = setup();
  await store.setField('c', 'goal', '目标还在');
  await store.pin({ convId: 'c', text: 'x', role: 'user' });

  const conv = await store.clearPins('c');
  assert.equal(conv.pins.length, 0);
  assert.equal(conv.card.goal, '目标还在');
});

test('deleteConv：会话与索引一起清掉', async () => {
  const { store } = setup();
  await store.pin({ convId: 'c', text: 'x', role: 'user' });
  assert.equal((await store.deleteConv('c')).removed, true);
  assert.equal(await store.getConv('c'), null);
  assert.deepEqual(await store.listIndex(), []);
});

test('配额错误映射成 code=quota', async () => {
  const backend = createMemoryBackend({ failOnSet: () => true });
  const store = createStore(backend);
  await assert.rejects(
    () => store.pin({ convId: 'c', text: 'x' }),
    (err) => err instanceof StoreError && err.code === 'quota',
  );
});

test('其他写入异常映射成 code=unknown', async () => {
  const backend = createMemoryBackend({
    failOnSet: () => {
      throw new Error('boom');
    },
  });
  const store = createStore(backend);
  await assert.rejects(
    () => store.pin({ convId: 'c', text: 'x' }),
    (err) => err instanceof StoreError && err.code === 'unknown' && /boom/.test(err.message),
  );
});

test('记录过大拒绝写入', async () => {
  const { store } = setup({ maxConvChars: 100 });
  await assert.rejects(
    () => store.pin({ convId: 'c', text: 'x'.repeat(500) }),
    (err) => err instanceof StoreError && err.code === 'too-large',
  );
});

test('onChange：只转发 ccc:* 的变更，退订后不再回调', async () => {
  const { backend, store } = setup();
  const calls = [];
  const off = store.onChange((changes) => calls.push(changes));

  await store.pin({ convId: 'c', text: 'a', role: 'user' });
  await store.saveUi({ open: true });
  await backend.set({ 'other:key': 1 });

  assert.ok(calls.length >= 2, `calls=${calls.length}`);
  assert.ok(calls.every((ch) => Object.keys(ch).every((k) => k.startsWith('ccc:'))));
  assert.ok(calls.some((ch) => KEYS.conv('c') in ch));

  off();
  const before = calls.length;
  await store.saveUi({ open: false });
  assert.equal(calls.length, before);
});

test('并发 pin 不丢写（读-改-写串行化）', async () => {
  const { store } = setup();
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => store.pin({ convId: 'c', text: `消息 ${i}`, role: 'user' })),
  );
  assert.ok(results.every((r) => r.added));
  const conv = await store.getConv('c');
  assert.equal(conv.pins.length, 8);
});

test('刷新语义：换一个 store 实例读同一个 backend，钉子还在（A3 存储层）', async () => {
  const { backend, store } = setup();
  await store.pin({ convId: 'c', text: '一', role: 'user' });
  await store.pin({ convId: 'c', text: '二', role: 'assistant' });
  await store.setField('c', 'goal', '目标');

  const reopened = createStore(backend);
  const conv = await reopened.getConv('c');
  assert.equal(conv.pins.length, 2);
  assert.deepEqual(conv.pins.map((p) => p.text), ['一', '二']);
  assert.equal(conv.card.goal, '目标');
});

test('读到 v0 记录时自动迁移并落盘', async () => {
  const { backend, store } = setup();
  await backend.set({
    [KEYS.conv('old')]: {
      id: 'old',
      pins: [{ id: 'p1', key: 'u:abc', text: '历史', role: 'user', pinnedAt: 1 }],
      card: { goal: 'g' },
    },
  });

  const conv = await store.getConv('old');
  assert.equal(conv.schema, SCHEMA_VERSION);
  assert.equal(conv.pins[0].msgKey, 'u:abc');
  assert.equal(backend.data.get(KEYS.conv('old')).schema, SCHEMA_VERSION);
});

test('索引最多 50 条', async () => {
  const { store } = setup();
  for (let i = 0; i < 60; i++) {
    await store.saveConv({ ...emptyConv(`c${i}`, i + 1), updatedAt: i + 1 });
  }
  const index = await store.listIndex();
  assert.equal(index.length, 50);
  assert.equal(index[0].id, 'c59');
});

test('UI 状态：默认值、宽度与截断档位夹取', async () => {
  const { store } = setup();
  assert.deepEqual(await store.getUi(), {
    open: false,
    width: 380,
    lastConvId: '',
    includeAppendix: true,
    pinLimit: 600,
  });

  const ui = await store.saveUi({ open: true, width: 9999, pinLimit: 999 });
  assert.equal(ui.width, 640);
  assert.equal(ui.pinLimit, 600);
  assert.equal(ui.open, true);
  assert.equal((await store.saveUi({ width: 200 })).width, 320);
  assert.equal((await store.saveUi({ pinLimit: 0 })).pinLimit, 0, '0 = 全文，是合法档位');
});

test('上次卡片：存取与空文本拒绝', async () => {
  const { store } = setup();
  assert.equal(await store.getLastCard(), null);

  const rec = await store.saveLastCard({ convId: 'c', title: '缓存层', text: '# 卡片\n## 目标' });
  assert.equal(rec.text, '# 卡片\n## 目标');
  assert.equal((await store.getLastCard()).convId, 'c');
  assert.equal(await store.saveLastCard({ text: '   ' }), null);
});

test('setTitle / updateStats / 空 id 防护', async () => {
  const { store } = setup();
  assert.equal(await store.getConv(''), null);
  assert.equal(await store.setTitle('missing', 'x'), null);

  await store.pin({ convId: 'c', text: 'x', role: 'user' });
  const titled = await store.setTitle('c', '新标题');
  assert.equal(titled.title, '新标题');

  const withStats = await store.updateStats('c', { convChars: 120, msgCount: 3 });
  assert.equal(withStats.stats.convChars, 120);
  assert.equal(withStats.stats.msgCount, 3);
});

test('跨标签页：另一个 store 写入后本 store 能读到并收到通知', async () => {
  const { backend, store } = setup();
  const seen = [];
  store.onChange((changes) => seen.push(Object.keys(changes)));

  const other = createStore(backend);
  await other.pin({ convId: 'c', text: '别的标签页钉的', role: 'user' });

  assert.equal((await store.getConv('c')).pins.length, 1);
  assert.ok(seen.flat().includes(KEYS.conv('c')));
});
