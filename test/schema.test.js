import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCHEMA_VERSION,
  LIMITS,
  emptyConv,
  emptyCard,
  makePin,
  pruneConv,
  sanitizeConv,
  migrate,
  validateConv,
  addPin,
  removePin,
  setCardField,
  setStats,
  toIndexEntry,
  pruneIndex,
  approxSize,
} from '../src/core/schema.js';
import { SECTIONS } from '../src/core/render.js';

test('emptyConv：形状完整可校验', () => {
  const conv = emptyConv('c1', 1000);
  assert.equal(conv.schema, SCHEMA_VERSION);
  assert.equal(conv.id, 'c1');
  assert.equal(conv.createdAt, 1000);
  assert.deepEqual(conv.pins, []);
  assert.deepEqual(Object.keys(conv.card).sort(), SECTIONS.map((s) => s.key).sort());
  assert.equal(validateConv(conv).ok, true);
  assert.ok(approxSize(conv) > 0);
});

test('makePin：超长截断到 4000，msgKey 由角色+文本决定', () => {
  const pin = makePin({ text: '字'.repeat(5000), role: 'user', id: 'p_x', pinnedAt: 1 });
  assert.equal(pin.id, 'p_x');
  assert.equal(pin.truncated, true);
  assert.equal(pin.originalLength, 5000);
  assert.ok([...pin.text].length <= LIMITS.maxPinChars);
  assert.match(pin.msgKey, /^u:[0-9a-f]{8}$/);

  const same = makePin({ text: '你好', role: 'assistant' });
  assert.equal(same.msgKey, makePin({ text: '  你好 ', role: 'assistant' }).msgKey);
  assert.notEqual(same.msgKey, makePin({ text: '你好', role: 'user' }).msgKey);
});

test('makePin：选区钉没有 msgKey', () => {
  const pin = makePin({ text: 'abc', role: 'selection', source: 'selection' });
  assert.equal(pin.source, 'selection');
  assert.equal(pin.msgKey, null);
  assert.equal(pin.role, 'selection');
});

test('makePin：未知角色降级为 unknown', () => {
  assert.equal(makePin({ text: 'x', role: 'system' }).role, 'unknown');
});

test('addPin：重复 msgKey 拒绝', () => {
  const p1 = makePin({ text: 'hello', role: 'user', id: 'p1', pinnedAt: 1 });
  const first = addPin(emptyConv('c1', 1), p1, { now: 2 });
  assert.equal(first.added, true);

  const dup = addPin(first.conv, makePin({ text: 'hello', role: 'user', id: 'p2', pinnedAt: 3 }), { now: 3 });
  assert.equal(dup.added, false);
  assert.equal(dup.reason, 'duplicate');
  assert.equal(dup.conv.pins.length, 1);
});

test('addPin：同一段文字的两条消息可以各钉一次（靠 messageId 区分）', () => {
  let conv = emptyConv('c1', 1);
  const first = addPin(conv, makePin({ text: '再次确认一下', role: 'user', messageId: 'm1', id: 'p1', pinnedAt: 1 }), { now: 1 });
  assert.equal(first.added, true);

  const second = addPin(
    first.conv,
    makePin({ text: '再次确认一下', role: 'user', messageId: 'm2', id: 'p2', pinnedAt: 2 }),
    { now: 2 },
  );
  assert.equal(second.added, true, '文字相同但 messageId 不同，应视为两条消息');
  assert.equal(second.conv.pins.length, 2);

  const dup = addPin(
    second.conv,
    makePin({ text: '再次确认一下', role: 'user', messageId: 'm1', id: 'p3', pinnedAt: 3 }),
    { now: 3 },
  );
  assert.equal(dup.added, false);
  assert.equal(dup.reason, 'duplicate');
});

test('makePin / pruneConv 保留 messageId', () => {
  const pin = makePin({ text: 'x', role: 'user', messageId: '12345' });
  assert.equal(pin.messageId, '12345');
  const { conv } = pruneConv({ ...emptyConv('c', 1), pins: [pin] });
  assert.equal(conv.pins[0].messageId, '12345');
  assert.equal(validateConv(conv).ok, true);
});

test('addPin：满 200 条拒绝', () => {
  let conv = emptyConv('c1', 1);
  for (let i = 0; i < LIMITS.maxPinsPerConv; i++) {
    const r = addPin(conv, makePin({ text: `t${i}`, role: 'user', id: `p${i}`, pinnedAt: i + 1 }), { now: i + 1 });
    conv = r.conv;
  }
  assert.equal(conv.pins.length, 200);
  const over = addPin(conv, makePin({ text: 'xx', role: 'user', id: 'px', pinnedAt: 999 }), { now: 999 });
  assert.equal(over.added, false);
  assert.equal(over.reason, 'limit');
});

test('addPin：按 pinnedAt 排序；removePin 精确删除', () => {
  let conv = emptyConv('c1', 1);
  conv = addPin(conv, makePin({ text: 'late', role: 'user', id: 'p2', pinnedAt: 50 }), { now: 50 }).conv;
  conv = addPin(conv, makePin({ text: 'early', role: 'user', id: 'p1', pinnedAt: 10 }), { now: 50 }).conv;
  assert.deepEqual(conv.pins.map((p) => p.id), ['p1', 'p2']);

  const removed = removePin(conv, 'p1', { now: 60 });
  assert.equal(removed.removed, true);
  assert.deepEqual(removed.conv.pins.map((p) => p.id), ['p2']);

  const missing = removePin(conv, 'nope', { now: 60 });
  assert.equal(missing.removed, false);
});

test('setCardField：保留空行、拒绝未知字段、超长截断', () => {
  const c = emptyConv('c1', 1);
  const r = setCardField(c, 'goal', '第一行\n\n第三行');
  assert.equal(r.ok, true);
  assert.equal(r.conv.card.goal, '第一行\n\n第三行');
  assert.equal(r.conv.card.status, '');

  assert.equal(setCardField(c, 'nope', 'x').ok, false);

  const big = setCardField(c, 'next', 'x'.repeat(9000));
  assert.equal(big.truncated, true);
  assert.ok([...big.conv.card.next].length <= LIMITS.maxFieldChars);
});

test('setCardField：清空', () => {
  const filled = setCardField(emptyConv('c1', 1), 'goal', 'abc').conv;
  assert.equal(setCardField(filled, 'goal', '   ').conv.card.goal, '');
});

test('setStats：只保留三个数字', () => {
  const c = setStats(emptyConv('c1', 1), { convChars: 123, msgCount: 7, junk: 'x' }, { now: 9 });
  assert.deepEqual(c.stats, { convChars: 123, msgCount: 7, computedAt: 9 });
  assert.equal(setStats(c, {}).stats.convChars, 0);
});

test('pruneConv：垃圾输入 → 干净记录', () => {
  const { conv, dropped } = pruneConv({
    id: 'c',
    pins: [
      { id: '1', text: 'a' },
      { id: '1', text: 'b' },
      null,
      { id: '2', text: '   ' },
      { id: '3', text: 'c' },
    ],
    card: { goal: 123 },
  });
  assert.equal(conv.pins.length, 2);
  assert.deepEqual(conv.pins.map((p) => p.id), ['1', '3']);
  assert.equal(conv.card.goal, '');
  assert.equal(dropped, 0);
  assert.equal(validateConv(conv).ok, true);
});

test('pruneConv：超过 200 条保留最新的，报告丢弃数', () => {
  const pins = Array.from({ length: 205 }, (_, i) => ({ id: `p${i}`, text: `t${i}`, role: 'user', pinnedAt: i }));
  const { conv, dropped } = pruneConv({ id: 'c', pins });
  assert.equal(conv.pins.length, LIMITS.maxPinsPerConv);
  assert.equal(dropped, 5);
  assert.equal(conv.pins[0].text, 't5');
  assert.equal(conv.pins.at(-1).text, 't204');
});

test('pruneConv：无输入也能建合法记录', () => {
  const { conv } = pruneConv(null, { now: 7 });
  assert.equal(conv.schema, SCHEMA_VERSION);
  assert.equal(conv.createdAt, 7);
  assert.equal(validateConv(conv).ok, true);
});

test('validateConv：逐项报错', () => {
  const good = emptyConv('c1', 1000);
  assert.equal(validateConv(null).ok, false);
  assert.equal(validateConv([]).ok, false);
  assert.ok(validateConv({ ...good, schema: 0 }).errors.includes('schema'));
  assert.ok(validateConv({ ...good, id: 5 }).errors.includes('id'));
  assert.ok(validateConv({ ...good, pins: null }).errors.includes('pins'));
  assert.ok(validateConv({ ...good, card: { ...good.card, goal: null } }).errors.includes('card.goal'));

  const badPin = {
    ...good,
    pins: [{ id: 'p', text: '', msgKey: null, pinnedAt: 1, role: 'user' }],
  };
  assert.ok(validateConv(badPin).errors.includes('pins[0].text'));
});

test('migrate：v0 → v1，key 映射到 msgKey，幂等', () => {
  const v0 = {
    id: 'c1',
    pins: [{ id: 'p1', key: 'u:abc12345', text: 'hi', role: 'user', pinnedAt: 1 }],
    card: { goal: 'g' },
  };
  const m = migrate(v0, { now: 10 });
  assert.equal(m.from, 0);
  assert.equal(m.to, SCHEMA_VERSION);
  assert.equal(m.conv.pins[0].msgKey, 'u:abc12345');
  assert.equal(m.conv.card.goal, 'g');
  assert.equal(m.conv.card.status, '');
  assert.equal(m.conv.id, 'c1');

  const again = migrate(m.conv, { now: 10 });
  assert.equal(again.from, SCHEMA_VERSION);
  assert.deepEqual(again.conv, m.conv);
});

test('migrate：null / 垃圾输入建新记录', () => {
  const m = migrate(null, { id: 'c9', now: 5 });
  assert.equal(m.conv.id, 'c9');
  assert.equal(m.from, 0);
  assert.equal(validateConv(m.conv).ok, true);
});

test('sanitizeConv：丢弃空文本与非对象钉子', () => {
  const c = sanitizeConv({ pins: [{ text: '' }, 'x', null, { text: 'ok' }], card: null });
  assert.equal(c.pins.length, 1);
  assert.equal(c.pins[0].text, 'ok');
});

test('索引：toIndexEntry / pruneIndex', () => {
  const e = toIndexEntry({ id: 'a', title: 'A', updatedAt: 2, pins: [{ text: 'abc' }, { text: 'de' }] });
  assert.deepEqual(e, { id: 'a', title: 'A', updatedAt: 2, pins: 2, chars: 5 });

  const idx = pruneIndex([
    { id: 'a', updatedAt: 1 },
    { id: 'a', updatedAt: 5 },
    { id: 'b', updatedAt: 3 },
    { id: '', updatedAt: 9 },
    null,
  ]);
  assert.deepEqual(idx.map((x) => x.id), ['a', 'b']);
  assert.equal(idx[0].updatedAt, 5);

  const many = Array.from({ length: 60 }, (_, i) => ({ id: `c${i}`, updatedAt: i }));
  assert.equal(pruneIndex(many).length, LIMITS.maxIndexEntries);
});

test('emptyCard 与 SECTIONS 对齐', () => {
  assert.deepEqual(Object.keys(emptyCard()), SECTIONS.map((s) => s.key));
});
