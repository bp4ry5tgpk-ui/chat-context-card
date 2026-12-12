import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { countChars, estimateTokens, computeStats, clamp01, pct, dedupePins } from '../src/core/estimate.js';

const fx = (name) => readFileSync(new URL(`./fixtures/${name}.txt`, import.meta.url), 'utf8');
const zh = fx('zh');
const en = fx('en');
const mix = fx('mix');
const code = fx('code');
const long = fx('long');

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('countChars 按码点计数（emoji 算 1）', () => {
  assert.equal(countChars('😀'), 1);
  assert.equal(countChars('a😀中'), 3);
  assert.equal(countChars(''), 0);
  assert.equal(countChars('  \n  '), 0);
  assert.equal(countChars('\u200B'), 0);
  // 代理对长度是 2，码点长度是 1
  assert.equal('😀'.length, 2);
  assert.equal(countChars('😀😀'), 2);
});

test('estimateTokens：纯中文接近字数，纯英文约 4 字符/token', () => {
  const zt = estimateTokens(zh);
  const zc = countChars(zh);
  assert.ok(zt.cjk > 200, `cjk=${zt.cjk}`);
  assert.ok(zt.tokens <= zc * 1.1, `zh tokens=${zt.tokens} chars=${zc}`);

  const et = estimateTokens(en);
  const ec = countChars(en);
  assert.ok(et.cjk === 0);
  assert.ok(et.tokens >= ec / 6 && et.tokens <= ec / 3, `en tokens=${et.tokens} chars=${ec}`);

  const mt = estimateTokens(mix);
  const mc = countChars(mix);
  assert.ok(mt.tokens > 0 && mt.tokens <= mc * 1.1);

  const ct = estimateTokens(code);
  assert.ok(ct.tokens > 0);

  assert.deepEqual(estimateTokens(''), { tokens: 0, chars: 0, cjk: 0, latin: 0, digits: 0, other: 0 });
});

test('超长样本：计数正确、耗时可控', () => {
  const t0 = performance.now();
  const chars = countChars(long);
  const tokens = estimateTokens(long).tokens;
  const ms = performance.now() - t0;
  assert.ok(chars > 10000, `chars=${chars}`);
  assert.ok(tokens > 3000, `tokens=${tokens}`);
  assert.ok(ms < 500, `耗时 ${ms.toFixed(1)}ms`);
});

test('computeStats：空对话不产生 NaN', () => {
  const s = computeStats({ messages: [], pins: [], cardText: '' });
  assert.equal(s.convChars, 0);
  assert.equal(s.pinChars, 0);
  assert.equal(s.msgCount, 0);
  assert.equal(s.pinCount, 0);
  assert.equal(s.pinShare, null);
  assert.equal(s.saveShare, null);
  assert.ok(!Number.isNaN(s.pinShare));
  assert.equal(pct(s.pinShare), '—');
  assert.equal(pct(s.saveShare), '—');
});

test('computeStats：基本占比', () => {
  const s = computeStats({
    messages: [{ text: 'abc' }, { text: 'de' }],
    pins: [{ id: 'p1', msgKey: 'u:1', text: 'ab' }],
    cardText: 'ab',
  });
  assert.equal(s.convChars, 5);
  assert.equal(s.msgCount, 2);
  assert.equal(s.pinChars, 2);
  assert.equal(s.cardChars, 2);
  assert.ok(near(s.pinShare, 0.4));
  assert.ok(near(s.saveShare, 0.6));
  assert.equal(pct(s.pinShare), '40%');
  assert.equal(pct(s.saveShare), '60%');
});

test('computeStats：全钉 = 100%；卡片比对话还长时省 0%', () => {
  const all = computeStats({
    messages: [{ text: 'abc' }],
    pins: [{ id: 'p1', msgKey: 'u:1', text: 'abc' }],
    cardText: '',
  });
  assert.equal(all.pinShare, 1);

  const bigger = computeStats({ messages: [{ text: 'a' }], pins: [], cardText: 'abcdefgh' });
  assert.equal(bigger.saveShare, 0);
});

test('computeStats：按 msgKey 去重，选区钉按 id 去重', () => {
  const dup = computeStats({
    messages: [{ text: 'abcdef' }],
    pins: [
      { id: 'a', msgKey: 'u:1', text: 'abc' },
      { id: 'b', msgKey: 'u:1', text: 'abc' },
    ],
    cardText: '',
  });
  assert.equal(dup.pinCount, 1);
  assert.equal(dup.pinChars, 3);

  const sel = computeStats({
    messages: [{ text: 'abcdef' }],
    pins: [
      { id: 's1', msgKey: null, text: 'ab' },
      { id: 's2', msgKey: null, text: 'cd' },
      { id: 's1', msgKey: null, text: 'ab' },
    ],
    cardText: '',
  });
  assert.equal(sel.pinCount, 2);
  assert.equal(sel.pinChars, 4);
});

test('dedupePins 容错', () => {
  assert.deepEqual(dedupePins([]), []);
  assert.deepEqual(dedupePins([null, undefined]), []);
  assert.equal(dedupePins([{ id: 'x' }, { id: 'x' }]).length, 1);
});

test('clamp01 / pct 边界', () => {
  assert.equal(clamp01(2), 1);
  assert.equal(clamp01(-1), 0);
  assert.equal(clamp01(NaN), 0);
  assert.equal(pct(null), '—');
  assert.equal(pct(0), '0%');
  assert.equal(pct(0.234), '23%');
  assert.equal(pct(0.995), '100%');
  assert.equal(pct(1), '100%');
});
