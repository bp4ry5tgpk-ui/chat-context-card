// 纯函数：存储 schema —— 建记录、校验、迁移、裁剪、上限。
// 不含任何 IO；store.js 负责落盘，这里只负责"数据长什么样、能存多少"。

import { normalizeText, newId, messageKey } from './keys.js';
import { countChars } from './estimate.js';
import { truncateSmart } from './truncate.js';
import { SECTIONS } from './render.js';

export const SCHEMA_VERSION = 1;

export const LIMITS = Object.freeze({
  maxPinsPerConv: 200,
  maxPinChars: 4000,
  maxFieldChars: 8000,
  maxTitleChars: 200,
  maxIndexEntries: 50,
});

const ROLES = ['user', 'assistant', 'selection', 'unknown'];

/** 用户手填字段的归一化：保留所有换行（编辑时不能跳），只清 CR/零宽/首尾空白。 */
function normalizeField(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .trim();
}

function capField(value) {
  const norm = normalizeField(value);
  if (!norm) return '';
  return truncateSmart(norm, LIMITS.maxFieldChars).text;
}

function num(v) {
  return Number.isFinite(v) ? v : 0;
}

/** 时间戳允许为 0（测试与导入数据都可能出现），只把非有限值当缺失。 */
function timeOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

export function emptyCard() {
  const card = {};
  for (const s of SECTIONS) card[s.key] = '';
  return card;
}

export function emptyConv(id = '', now = Date.now()) {
  return {
    schema: SCHEMA_VERSION,
    id: String(id || ''),
    url: '',
    title: '',
    createdAt: now,
    updatedAt: now,
    pins: [],
    card: emptyCard(),
    stats: { convChars: 0, msgCount: 0, computedAt: 0 },
  };
}

export function makePin({
  text,
  role = 'unknown',
  turnIndex = null,
  msgKey = null,
  messageId = null,
  source = 'message',
  id = null,
  pinnedAt = Date.now(),
  rand = Math.random,
} = {}) {
  const norm = normalizeText(text);
  const clipped = truncateSmart(norm, LIMITS.maxPinChars);
  // msgKey 用「完整原文」算，而不是截断后的文本：DOM 里那条消息是完整的。
  const derivedKey = source === 'selection' ? null : messageKey(role, norm);
  return {
    id: id || newId('p_', rand),
    // messageId 来自 DOM 的 data-virtual-list-item-key，是最稳的身份；
    // msgKey 是文本哈希，作为它缺失或失效时的退路。
    messageId: typeof messageId === 'string' && messageId ? messageId.slice(0, 80) : null,
    msgKey: typeof msgKey === 'string' && msgKey ? msgKey : derivedKey,
    source: source === 'selection' ? 'selection' : 'message',
    role: ROLES.includes(role) ? role : 'unknown',
    turnIndex: Number.isInteger(turnIndex) ? turnIndex : null,
    text: clipped.text,
    truncated: clipped.truncated,
    originalLength: clipped.originalLength,
    pinnedAt,
  };
}

/** 裁剪到合法形状与上限；返回丢弃数量，供 UI 提示。 */
export function pruneConv(conv, { now = Date.now() } = {}) {
  const src = conv && typeof conv === 'object' ? conv : {};
  const out = { ...emptyConv(src.id || '', now) };

  out.schema = SCHEMA_VERSION;
  out.url = typeof src.url === 'string' ? src.url : '';
  out.title = typeof src.title === 'string' ? src.title.slice(0, LIMITS.maxTitleChars) : '';
  out.createdAt = timeOr(src.createdAt, now);
  out.updatedAt = timeOr(src.updatedAt, out.createdAt);

  const card = {};
  for (const s of SECTIONS) card[s.key] = capField(src.card && src.card[s.key]);
  out.card = card;

  const seen = new Set();
  let pins = (Array.isArray(src.pins) ? src.pins : [])
    .filter((p) => p && typeof p === 'object' && normalizeText(p.text))
    .map((p) => {
      const clipped = truncateSmart(normalizeText(p.text), LIMITS.maxPinChars);
      const pin = {
        id: typeof p.id === 'string' && p.id ? p.id : newId('p_'),
        messageId: typeof p.messageId === 'string' && p.messageId ? p.messageId.slice(0, 80) : null,
        msgKey: typeof p.msgKey === 'string' && p.msgKey ? p.msgKey : null,
        source: p.source === 'selection' ? 'selection' : 'message',
        role: ROLES.includes(p.role) ? p.role : 'unknown',
        turnIndex: Number.isInteger(p.turnIndex) ? p.turnIndex : null,
        text: clipped.text,
        truncated: Boolean(p.truncated) || clipped.truncated,
        pinnedAt: timeOr(p.pinnedAt, now),
      };
      if (Number.isInteger(p.originalLength)) pin.originalLength = p.originalLength;
      return pin;
    })
    .filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    })
    .sort((a, b) => a.pinnedAt - b.pinnedAt);

  let dropped = 0;
  if (pins.length > LIMITS.maxPinsPerConv) {
    dropped = pins.length - LIMITS.maxPinsPerConv;
    pins = pins.slice(-LIMITS.maxPinsPerConv);
  }
  out.pins = pins;

  out.stats = {
    convChars: num(src.stats && src.stats.convChars),
    msgCount: num(src.stats && src.stats.msgCount),
    computedAt: num(src.stats && src.stats.computedAt),
  };

  return { conv: out, dropped };
}

/** 防御式重建：垃圾输入 → 干净记录；旧字段 key 映射到 msgKey。 */
export function sanitizeConv(raw, { id = '', now = Date.now() } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const pins = Array.isArray(src.pins)
    ? src.pins.map((p) => (p && typeof p === 'object' && !p.msgKey && typeof p.key === 'string' ? { ...p, msgKey: p.key } : p))
    : [];
  return pruneConv({ ...src, id: id || src.id || '', pins }, { now }).conv;
}

/**
 * 版本迁移：目前只有 v1；v0（无 schema 字段）走 sanitize 重建。
 * @returns {{conv: object, from: number, to: number}}
 */
export function migrate(raw, { id = '', now = Date.now() } = {}) {
  const from = raw && Number.isInteger(raw.schema) ? raw.schema : 0;
  return { conv: sanitizeConv(raw, { id, now }), from, to: SCHEMA_VERSION };
}

/** @returns {{conv: object, ok: boolean, errors: string[]}} */
export function validateConv(obj) {
  const errors = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, errors: ['not-an-object'] };
  }
  if (obj.schema !== SCHEMA_VERSION) errors.push('schema');
  if (typeof obj.id !== 'string') errors.push('id');
  if (typeof obj.url !== 'string') errors.push('url');
  if (!Number.isFinite(obj.createdAt)) errors.push('createdAt');
  if (!Number.isFinite(obj.updatedAt)) errors.push('updatedAt');

  if (!Array.isArray(obj.pins)) {
    errors.push('pins');
  } else {
    obj.pins.forEach((p, i) => {
      if (!p || typeof p !== 'object') {
        errors.push(`pins[${i}]`);
        return;
      }
      if (typeof p.id !== 'string' || !p.id) errors.push(`pins[${i}].id`);
      if (typeof p.text !== 'string' || !p.text) errors.push(`pins[${i}].text`);
      if (p.messageId !== null && typeof p.messageId !== 'string') errors.push(`pins[${i}].messageId`);
      if (p.msgKey !== null && typeof p.msgKey !== 'string') errors.push(`pins[${i}].msgKey`);
      if (!Number.isFinite(p.pinnedAt)) errors.push(`pins[${i}].pinnedAt`);
      if (!ROLES.includes(p.role)) errors.push(`pins[${i}].role`);
    });
  }

  if (!obj.card || typeof obj.card !== 'object') {
    errors.push('card');
  } else {
    for (const s of SECTIONS) {
      if (typeof obj.card[s.key] !== 'string') errors.push(`card.${s.key}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/** 加钉：同一条消息（messageId 优先，其次 msgKey）视为重复；满 200 条拒绝。 */
export function addPin(conv, pin, { now = Date.now() } = {}) {
  const base = conv && Array.isArray(conv.pins) ? conv : pruneConv(conv || {}, { now }).conv;
  const pins = base.pins;
  const sameMessage = (p) =>
    Boolean(pin) &&
    ((pin.messageId && p && p.messageId === pin.messageId) ||
      (!pin.messageId && pin.msgKey && p && p.msgKey === pin.msgKey));
  if (pins.some(sameMessage)) {
    return { conv: base, added: false, reason: 'duplicate' };
  }
  if (pins.length >= LIMITS.maxPinsPerConv) {
    return { conv: base, added: false, reason: 'limit' };
  }
  const next = {
    ...base,
    pins: [...pins, pin].sort((a, b) => a.pinnedAt - b.pinnedAt),
    updatedAt: now,
  };
  return { conv: next, added: true, reason: null };
}

export function removePin(conv, pinId, { now = Date.now() } = {}) {
  const base = conv && Array.isArray(conv.pins) ? conv : pruneConv(conv || {}, { now }).conv;
  const pins = base.pins.filter((p) => p && p.id !== pinId);
  return { conv: { ...base, pins, updatedAt: now }, removed: pins.length !== base.pins.length };
}

export const CARD_KEYS = Object.freeze(SECTIONS.map((s) => s.key));

/** 写入手填段；超长会被截断（返回 truncated 供 UI 提示）。 */
export function setCardField(conv, key, value, { now = Date.now() } = {}) {
  const base = conv && conv.card ? conv : pruneConv(conv || {}, { now }).conv;
  if (!CARD_KEYS.includes(key)) return { conv: base, ok: false, reason: 'unknown-field', truncated: false };
  const norm = normalizeField(value);
  const clipped = truncateSmart(norm, LIMITS.maxFieldChars);
  const next = {
    ...base,
    card: { ...base.card, [key]: clipped.text },
    updatedAt: now,
  };
  return { conv: next, ok: true, reason: null, truncated: clipped.truncated };
}

export function setStats(conv, stats, { now = Date.now() } = {}) {
  const base = conv && conv.card ? conv : pruneConv(conv || {}, { now }).conv;
  return {
    ...base,
    stats: {
      convChars: num(stats && stats.convChars),
      msgCount: num(stats && stats.msgCount),
      computedAt: now,
    },
  };
}

/** 索引条目（侧栏"上次卡片"与最近列表用）。 */
export function toIndexEntry(conv) {
  const pins = Array.isArray(conv && conv.pins) ? conv.pins : [];
  let chars = 0;
  for (const p of pins) chars += countChars(p && p.text);
  return {
    id: String((conv && conv.id) || ''),
    title: String((conv && conv.title) || ''),
    updatedAt: num(conv && conv.updatedAt),
    pins: pins.length,
    chars,
  };
}

export function pruneIndex(list, { max = LIMITS.maxIndexEntries } = {}) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && e.id)
    .sort((a, b) => num(b.updatedAt) - num(a.updatedAt))
    .filter((e) => {
      if (seen.has(e.id)) return false;
      seen.add(e.id);
      return true;
    })
    .slice(0, max);
}

/** 记录体积的粗略代理（UTF-16 字符数），用于配额预警。 */
export function approxSize(conv) {
  try {
    return JSON.stringify(conv).length;
  } catch {
    return 0;
  }
}
