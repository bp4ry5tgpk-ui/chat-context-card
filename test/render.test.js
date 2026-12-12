import test from 'node:test';
import assert from 'node:assert/strict';

import { SECTIONS, EMPTY_FIELD, renderCard, renderPinLine, cardIsEmpty } from '../src/core/render.js';

const count = (haystack, needle) => haystack.split(needle).length - 1;

test('五段结构完整，空段写（未填写）', () => {
  const out = renderCard({ convId: 'abc12345', card: { goal: '目标 A' } });
  for (const s of SECTIONS) assert.ok(out.includes(`## ${s.title}`), s.title);
  assert.ok(out.includes('目标 A'));
  assert.equal(count(out, EMPTY_FIELD), SECTIONS.length - 1);
  assert.ok(out.endsWith('\n'));
  assert.ok(!/\n{3}/.test(out));
});

test('标题兜底：无标题时用会话短 id', () => {
  const out = renderCard({ convId: 'abcdef123456' });
  assert.ok(out.startsWith('# 上下文卡片 · 会话 abcdef12'));
});

test('附录开关', () => {
  const pins = [{ id: '1', role: 'user', turnIndex: 3, text: '钉 A' }];
  const on = renderCard({ pins });
  assert.ok(on.includes('## 附：钉住的原文（1 条，按时间）'));
  assert.ok(on.includes('- [用户 · #3] 钉 A'));

  const off = renderCard({ pins, includeAppendix: false });
  assert.ok(!off.includes('附：钉住的原文'));
  assert.ok(!off.includes('钉 A'));
});

test('钉子行：角色标签、序号、多行缩进', () => {
  assert.ok(renderPinLine({ role: 'assistant', text: 'x' }).startsWith('- [助手]'));
  assert.ok(renderPinLine({ role: 'selection', text: 'x' }).includes('选中片段'));
  assert.ok(!renderPinLine({ role: 'user', turnIndex: null, text: 'x' }).includes('#'));

  const multiline = renderPinLine({ role: 'user', text: '第一行\n第二行' }, { limit: 100 });
  assert.ok(multiline.includes('\n  '), '续行应缩进，保持为一条列表项');
  assert.equal(count(multiline, '\n- '), 0);
});

test('单钉受 pinLimit 限制', () => {
  const line = renderPinLine({ role: 'user', text: '字'.repeat(500) }, { limit: 60 });
  assert.ok(line.includes('…'));
  assert.ok([...line].length < 100);
  assert.ok(renderPinLine({ role: 'user', text: '' }) === '');
});

test('omitEmpty：空段整段不输出（给机器看的简版）', () => {
  const out = renderCard({ card: { goal: '离线优先', next: '补单测' }, omitEmpty: true });
  assert.ok(out.includes('## 目标'));
  assert.ok(out.includes('## 下一步'));
  assert.ok(!out.includes('## 已定决策'));
  assert.ok(!out.includes(EMPTY_FIELD));
  assert.ok(!/\n{3}/.test(out));
});

test('stamp 可选，默认不出现', () => {
  assert.ok(renderCard({ stamp: '2026-12-12 11:54' }).includes('> 生成于 2026-12-12 11:54'));
  assert.ok(!renderCard({}).includes('生成于'));
});

test('用户文本原样输出，不做 HTML 转义', () => {
  const payload = '<script>alert(1)</script> & </textarea>';
  const out = renderCard({ card: { goal: payload } });
  assert.ok(out.includes(payload));
  assert.ok(!out.includes('&lt;'));
});

test('cardIsEmpty', () => {
  assert.equal(cardIsEmpty({ card: {}, pins: [] }), true);
  assert.equal(cardIsEmpty({ card: { goal: 'x' }, pins: [] }), false);
  assert.equal(cardIsEmpty({ card: {}, pins: [{ text: 'y' }] }), false);
  assert.equal(cardIsEmpty({ card: { goal: '   ' }, pins: [{ text: '' }] }), true);
});

test('长对话渲染：5 条钉子 + 五段，字符数可控', () => {
  const pins = Array.from({ length: 5 }, (_, i) => ({
    id: `p${i}`,
    role: i % 2 ? 'assistant' : 'user',
    turnIndex: i * 2,
    text: `第 ${i} 条钉子的内容，`.repeat(20),
  }));
  const out = renderCard({
    convId: 'c1',
    title: '缓存层方案',
    card: { goal: '离线优先', decisions: 'IndexedDB', excluded: 'localStorage：配额不够', status: 'schema 定稿', next: '补单测' },
    pins,
    pinLimit: 120,
  });
  assert.ok(out.includes('## 附：钉住的原文（5 条，按时间）'));
  assert.ok([...out].length < 2000, `卡片过长：${[...out].length}`);
  assert.equal(count(out, '\n- ['), 5);
});
