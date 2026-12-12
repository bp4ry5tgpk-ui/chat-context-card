// 纯函数：字符计数 / 占比 / token 粗估。
// 口径（必须与 UI 文案一致）：
//   pinShare  = 钉住字符 / 对话字符        「钉住内容约占对话 X%」
//   saveShare = 1 - 卡片字符 / 对话字符    「粘进新对话能省 Y%」
// 分母只含 DOM 中已渲染的消息；为 0 时两者返回 null（UI 显示 —，不允许 NaN）。

import { normalizeText } from './keys.js';

const RE_CJK = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/u;
const RE_LATIN = /[A-Za-z]/;
const RE_DIGIT = /[0-9]/;

/** 码点计数（emoji 算 1；不是 UTF-16 长度）。 */
export function countChars(text) {
  const s = normalizeText(text);
  if (!s) return 0;
  let n = 0;
  for (const _ of s) n++;
  return n;
}

/** 粗估 token：中文≈1/字，英文≈4 字符/token，数字≈3 字符/token，其余符号×0.5；空白不计。 */
export function estimateTokens(text) {
  const s = normalizeText(text);
  const out = { tokens: 0, chars: 0, cjk: 0, latin: 0, digits: 0, other: 0 };
  if (!s) return out;
  for (const ch of s) {
    if (ch === ' ' || ch === '\n' || ch === '\t') continue;
    out.chars++;
    if (RE_CJK.test(ch)) out.cjk++;
    else if (RE_LATIN.test(ch)) out.latin++;
    else if (RE_DIGIT.test(ch)) out.digits++;
    else out.other++;
  }
  out.tokens = Math.round(out.cjk * 1 + out.latin / 4 + out.digits / 3 + out.other * 0.5);
  return out;
}

export function clamp01(x) {
  if (!Number.isFinite(x)) return 0;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** 百分比展示：null/NaN → '—'；其余四舍五入到整数。 */
export function pct(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  return `${Math.round(x * 100)}%`;
}

/** 按 msgKey 去重（选区钉子无 msgKey，按 id 去重）。 */
export function dedupePins(pins = []) {
  const seen = new Set();
  const out = [];
  for (const p of pins) {
    if (!p) continue;
    const key = p.msgKey ? `k:${p.msgKey}` : `i:${p.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export function computeStats({ messages = [], pins = [], cardText = '' } = {}) {
  const uniq = dedupePins(pins);

  let convChars = 0;
  let msgCount = 0;
  for (const m of messages) {
    const c = countChars(m && m.text);
    if (c > 0) {
      convChars += c;
      msgCount++;
    }
  }

  let pinChars = 0;
  for (const p of uniq) pinChars += countChars(p && p.text);

  const cardChars = countChars(cardText);
  const hasConv = convChars > 0;

  return {
    convChars,
    pinChars,
    cardChars,
    msgCount,
    pinCount: uniq.length,
    pinShare: hasConv ? pinChars / convChars : null,
    saveShare: hasConv ? clamp01(1 - cardChars / convChars) : null,
  };
}
