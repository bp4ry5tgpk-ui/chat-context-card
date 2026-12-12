// 纯函数：卡片结构化文本（Markdown），只做字符串拼接，绝不拼 HTML。
// 五段结构固定；空段保留标题 + 「（未填写）」，让粘到新对话里的结构稳定。

import { normalizeText, shortId } from './keys.js';
import { truncateSmart } from './truncate.js';

export const SECTIONS = Object.freeze([
  { key: 'goal', title: '目标' },
  { key: 'decisions', title: '已定决策' },
  { key: 'excluded', title: '已排除（含理由）' },
  { key: 'status', title: '当前状态' },
  { key: 'next', title: '下一步' },
]);

export const EMPTY_FIELD = '（未填写）';

const ROLE_LABEL = Object.freeze({
  user: '用户',
  assistant: '助手',
  selection: '选中片段',
  unknown: '片段',
});

/** 单条钉子 → 一行 markdown 列表项；多行文本缩进续行，保证仍是一条列表项。 */
export function renderPinLine(pin, { limit = 600 } = {}) {
  const text = normalizeText(pin && pin.text);
  if (!text) return '';
  const clipped = truncateSmart(text, Math.max(20, Math.floor(limit))).text;
  const body = clipped.replace(/\n/g, '\n  ');
  const role = ROLE_LABEL[(pin && pin.role) || 'unknown'] || ROLE_LABEL.unknown;
  const idx = pin && Number.isInteger(pin.turnIndex) && pin.turnIndex >= 0 ? ` · #${pin.turnIndex}` : '';
  return `- [${role}${idx}] ${body}`;
}

/**
 * @param {object} o
 * @param {string} [o.convId]  用于标题兜底
 * @param {string} [o.title]
 * @param {object} [o.card]    { goal, decisions, excluded, status, next }
 * @param {Array}  [o.pins]
 * @param {boolean}[o.includeAppendix=true]
 * @param {number} [o.pinLimit=600]
 * @param {string} [o.stamp]   预格式化的时间字符串（保持纯函数，不在 core 里取当前时间）
 */
export function renderCard({
  convId = '',
  title = '',
  card = {},
  pins = [],
  includeAppendix = true,
  omitEmpty = false,
  pinLimit = 600,
  stamp = '',
} = {}) {
  const heading = `# 上下文卡片 · ${normalizeText(title) || `会话 ${shortId(convId, 8) || '未命名'}`}`;
  const lines = [heading, ''];

  const stampText = normalizeText(stamp);
  if (stampText) lines.push(`> 生成于 ${stampText}`, '');

  for (const section of SECTIONS) {
    const value = normalizeText(card && card[section.key]);
    // 给机器看的简版：空段整段不输出，省掉「（未填写）」这种噪声
    if (omitEmpty && !value) continue;
    lines.push(`## ${section.title}`, value || EMPTY_FIELD, '');
  }

  const pinLines = (Array.isArray(pins) ? pins : [])
    .map((p) => renderPinLine(p, { limit: pinLimit }))
    .filter(Boolean);

  if (includeAppendix && pinLines.length > 0) {
    lines.push('---', `## 附：钉住的原文（${pinLines.length} 条，按时间）`, '', ...pinLines, '');
  }

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

/** 五段全空且无钉子 → 卡片没有信息量，UI 应禁用复制。 */
export function cardIsEmpty({ card = {}, pins = [] } = {}) {
  const hasField = SECTIONS.some((s) => normalizeText(card && card[s.key]).length > 0);
  const hasPin = (Array.isArray(pins) ? pins : []).some((p) => normalizeText(p && p.text).length > 0);
  return !hasField && !hasPin;
}
