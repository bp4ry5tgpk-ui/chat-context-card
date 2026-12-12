import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { truncateSmart } from '../src/core/truncate.js';

const zh = readFileSync(new URL('./fixtures/zh.txt', import.meta.url), 'utf8');
const codeText = readFileSync(new URL('./fixtures/code.txt', import.meta.url), 'utf8');

const noLoneSurrogate = (s) =>
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(s) && !/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

test('短文本原样返回', () => {
  const r = truncateSmart('abc', 10);
  assert.deepEqual(r, { text: 'abc', truncated: false, originalLength: 3 });
});

test('超长：长度不超上限、带省略号、报告原长度', () => {
  const r = truncateSmart('a'.repeat(1000), 100);
  assert.equal([...r.text].length, 100);
  assert.ok(r.text.includes('…'));
  assert.equal(r.truncated, true);
  assert.equal(r.originalLength, 1000);
});

test('emoji 不会被切成半个代理对', () => {
  const r = truncateSmart('😀'.repeat(200), 51);
  assert.ok(noLoneSurrogate(r.text));
  assert.ok([...r.text].length <= 51);
});

test('幂等', () => {
  const once = truncateSmart(zh, 120).text;
  const twice = truncateSmart(once, 120);
  assert.equal(twice.text, once);
  assert.equal(twice.truncated, false);
});

test('保头保尾：开头与结尾都还在', () => {
  const src = `开头段落。\n\n${'中间内容。'.repeat(200)}\n\n结尾段落。`;
  const r = truncateSmart(src, 150);
  assert.ok(r.text.startsWith('开头段落'));
  assert.ok(r.text.includes('结尾段落'));
  assert.ok([...r.text].length <= 150);
});

test('截断落在代码围栏内时补收尾围栏', () => {
  const src = `说明\n\n\`\`\`py\n${'print(1)\n'.repeat(100)}\`\`\`\n结束`;
  const r = truncateSmart(src, 120);
  assert.equal((r.text.match(/```/g) || []).length, 2);
});

test('中文：切点尽量落在句末', () => {
  const r = truncateSmart('这是一句话。'.repeat(50), 60);
  assert.ok(r.text.startsWith('这是一句话。'));
  assert.ok(r.text.includes('。…'));
});

test('边界：0 / 1 / 负数 / 小数 / 空串', () => {
  assert.equal(truncateSmart('abc', 0).text, '');
  assert.equal(truncateSmart('abc', 0).truncated, true);
  assert.equal(truncateSmart('abc', 1).text, '…');
  assert.equal(truncateSmart('abc', -5).text, '');
  assert.equal(truncateSmart('', 0).truncated, false);
  assert.equal(truncateSmart('abc', 3.7).text, 'abc');
  assert.equal(truncateSmart(null, 5).text, '');
});

test('长文本 + 小上限：始终不超限、不产生孤立代理项', () => {
  for (const max of [2, 3, 8, 20, 64, 257]) {
    const r = truncateSmart(codeText, max);
    assert.ok([...r.text].length <= max, `max=${max} 实际=${[...r.text].length}`);
    assert.ok(noLoneSurrogate(r.text), `max=${max}`);
  }
});
