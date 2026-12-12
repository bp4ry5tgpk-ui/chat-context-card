/* eslint-disable */
/* 由 tools/build-client.mjs 生成，不要手改。源文件：src/core/*、src/store.js、dsh-plugin/src/*。 */
window.__ModuleLoader__.load({
  id: 'dsh-context-card',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    
// ---- from src/core/keys.js ----
// 纯函数：ID / 哈希 / 文本归一化。
// 约束：不碰 DOM、不碰扩展 API（由 test/redline.test.js 静态扫描守住）。

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;

/**
 * 归一化文本：NFC、统一换行、去零宽、NBSP→空格、行尾空白、连续空行≤2、首尾 trim。
 * 幂等：normalizeText(normalizeText(x)) === normalizeText(x)
 */
function normalizeText(input) {
  if (typeof input !== 'string') {
    if (input === null || input === undefined) return '';
    input = String(input);
  }
  return input
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(ZERO_WIDTH, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** FNV-1a 32 位，返回 8 位小写十六进制。同一文本在任何环境结果一致。 */
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const ROLE_CODES = Object.freeze({
  user: 'u',
  assistant: 'a',
  selection: 's',
  unknown: 'x',
});

/**
 * 消息键：角色码 + ':' + 归一化文本哈希。
 * 不含序号（序号会随重新渲染变化），刷新后靠它重新定位钉子。
 */
function messageKey(role, text) {
  const body = normalizeText(text);
  if (!body) return null;
  const code = ROLE_CODES[role] || ROLE_CODES.unknown;
  return `${code}:${fnv1a(body)}`;
}

const CONV_PATTERNS = [
  /\/a\/chat\/s\/([0-9a-zA-Z_-]{4,})/,
  /\/chat\/s\/([0-9a-zA-Z_-]{4,})/,
  /\/a\/chat\/([0-9a-zA-Z_-]{4,})/,
];

/**
 * 从 URL 或 pathname 解析会话 id。
 * 命中 → { kind: 'conversation', id }；否则 → { kind: 'draft', id: null }（新对话页）。
 */
function parseConversationId(href) {
  let path = String(href || '');
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch {
    // 非法 URL：当作 pathname 继续
  }
  path = path.split(/[?#]/)[0];
  for (const re of CONV_PATTERNS) {
    const m = re.exec(path);
    if (m) return { kind: 'conversation', id: m[1], path };
  }
  return { kind: 'draft', id: null, path };
}

/** 是否新对话页（路径为 / 或空）。 */
function isNewChatPath(pathname) {
  const p = String(pathname || '').split(/[?#]/)[0].replace(/\/+$/, '');
  return p === '';
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 生成短 id，rand 可注入以便测试。 */
function newId(prefix = 'p_', rand = Math.random, len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) {
    s += ALPHABET[Math.floor(rand() * ALPHABET.length) % ALPHABET.length];
  }
  return prefix + s;
}

/** 新对话的临时会话键（拿到真 id 前用）。 */
function draftId(rand = Math.random) {
  return 'draft-' + newId('', rand, 8);
}

function shortId(id, n = 8) {
  const s = String(id || '');
  return s.length <= n ? s : s.slice(0, n);
}

// ---- from src/core/truncate.js ----
// 纯函数：截断。保头 70% / 保尾 30%，优先在段落/句子边界切；
// 不切断代理对（全程按码点数组操作）；截断在代码围栏内则补收尾围栏；幂等。

const MARKER = '…';
const FENCE = '```';

const HEAD_STOPS = new Set(['\n', '。', '！', '？', '；', '，', ',', '.', '!', '?', ';', ' ']);

function countFences(s) {
  let n = 0;
  let i = 0;
  while ((i = s.indexOf(FENCE, i)) !== -1) {
    n++;
    i += FENCE.length;
  }
  return n;
}

/** 从 budget 往前找更好的切点，最多回退 40%。 */
function snapHeadEnd(cp, budget) {
  const lo = Math.max(1, Math.floor(budget * 0.6));
  for (let i = budget; i > lo; i--) {
    if (HEAD_STOPS.has(cp[i - 1])) return i;
  }
  return budget;
}

/** 从 start 往后找句子/换行/空格边界，最多推进 40% 的剩余长度。 */
function snapTailStart(cp, start) {
  const len = cp.length;
  if (start >= len) return len;
  const hi = Math.min(len - 1, start + Math.max(1, Math.floor((len - start) * 0.4)));
  for (let i = start; i < hi; i++) {
    const ch = cp[i];
    if (ch === '\n' || ch === ' ') return i + 1;
    if ('。！？.!?'.includes(ch)) {
      const next = cp[i + 1];
      if (next === undefined || next === ' ' || next === '\n') return i + 1;
    }
  }
  return start;
}

/**
 * @param {string} text
 * @param {number} max 最大码点数（含省略号）
 * @returns {{text: string, truncated: boolean, originalLength: number}}
 */
function truncateSmart(text, max) {
  const src = typeof text === 'string' ? text : text === null || text === undefined ? '' : String(text);
  const cp = Array.from(src);
  const len = cp.length;
  const limit = Math.floor(Number(max));

  if (!Number.isFinite(limit) || limit <= 0) {
    return { text: '', truncated: len > 0, originalLength: len };
  }
  if (len <= limit) {
    return { text: src, truncated: false, originalLength: len };
  }
  if (limit === 1) {
    return { text: MARKER, truncated: true, originalLength: len };
  }

  const budget = limit - 1;
  const headBudget = Math.max(1, Math.floor(budget * 0.7));
  const tailBudget = budget - headBudget;

  const headCut = snapHeadEnd(cp, headBudget);
  const headText = cp.slice(0, headCut).join('').replace(/\s+$/, '');

  if (countFences(headText) % 2 === 1) {
    const closed = Array.from(`${headText}\n${FENCE}${MARKER}`).slice(0, limit);
    return { text: closed.join(''), truncated: true, originalLength: len };
  }

  const tailStart = snapTailStart(cp, len - tailBudget);
  const tailText = cp
    .slice(tailStart)
    .join('')
    .replace(/^\s+/, '')
    .replace(/\s+$/, '');

  const out = Array.from(`${headText}${MARKER}${tailText}`).slice(0, limit);
  return { text: out.join(''), truncated: true, originalLength: len };
}

// ---- from src/core/estimate.js ----
// 纯函数：字符计数 / 占比 / token 粗估。
// 口径（必须与 UI 文案一致）：
//   pinShare  = 钉住字符 / 对话字符        「钉住内容约占对话 X%」
//   saveShare = 1 - 卡片字符 / 对话字符    「粘进新对话能省 Y%」
// 分母只含 DOM 中已渲染的消息；为 0 时两者返回 null（UI 显示 —，不允许 NaN）。



const RE_CJK = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/u;
const RE_LATIN = /[A-Za-z]/;
const RE_DIGIT = /[0-9]/;

/** 码点计数（emoji 算 1；不是 UTF-16 长度）。 */
function countChars(text) {
  const s = normalizeText(text);
  if (!s) return 0;
  let n = 0;
  for (const _ of s) n++;
  return n;
}

/** 粗估 token：中文≈1/字，英文≈4 字符/token，数字≈3 字符/token，其余符号×0.5；空白不计。 */
function estimateTokens(text) {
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

function clamp01(x) {
  if (!Number.isFinite(x)) return 0;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** 百分比展示：null/NaN → '—'；其余四舍五入到整数。 */
function pct(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  return `${Math.round(x * 100)}%`;
}

/** 按 msgKey 去重（选区钉子无 msgKey，按 id 去重）。 */
function dedupePins(pins = []) {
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

function computeStats({ messages = [], pins = [], cardText = '' } = {}) {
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

// ---- from src/core/render.js ----
// 纯函数：卡片结构化文本（Markdown），只做字符串拼接，绝不拼 HTML。
// 五段结构固定；空段保留标题 + 「（未填写）」，让粘到新对话里的结构稳定。




const SECTIONS = Object.freeze([
  { key: 'goal', title: '目标' },
  { key: 'decisions', title: '已定决策' },
  { key: 'excluded', title: '已排除（含理由）' },
  { key: 'status', title: '当前状态' },
  { key: 'next', title: '下一步' },
]);

const EMPTY_FIELD = '（未填写）';

const ROLE_LABEL = Object.freeze({
  user: '用户',
  assistant: '助手',
  selection: '选中片段',
  unknown: '片段',
});

/** 单条钉子 → 一行 markdown 列表项；多行文本缩进续行，保证仍是一条列表项。 */
function renderPinLine(pin, { limit = 600 } = {}) {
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
function renderCard({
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
function cardIsEmpty({ card = {}, pins = [] } = {}) {
  const hasField = SECTIONS.some((s) => normalizeText(card && card[s.key]).length > 0);
  const hasPin = (Array.isArray(pins) ? pins : []).some((p) => normalizeText(p && p.text).length > 0);
  return !hasField && !hasPin;
}

// ---- from src/core/schema.js ----
// 纯函数：存储 schema —— 建记录、校验、迁移、裁剪、上限。
// 不含任何 IO；store.js 负责落盘，这里只负责"数据长什么样、能存多少"。






const SCHEMA_VERSION = 1;

const LIMITS = Object.freeze({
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

function emptyCard() {
  const card = {};
  for (const s of SECTIONS) card[s.key] = '';
  return card;
}

function emptyConv(id = '', now = Date.now()) {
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

function makePin({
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
function pruneConv(conv, { now = Date.now() } = {}) {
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
function sanitizeConv(raw, { id = '', now = Date.now() } = {}) {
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
function migrate(raw, { id = '', now = Date.now() } = {}) {
  const from = raw && Number.isInteger(raw.schema) ? raw.schema : 0;
  return { conv: sanitizeConv(raw, { id, now }), from, to: SCHEMA_VERSION };
}

/** @returns {{conv: object, ok: boolean, errors: string[]}} */
function validateConv(obj) {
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
function addPin(conv, pin, { now = Date.now() } = {}) {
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

function removePin(conv, pinId, { now = Date.now() } = {}) {
  const base = conv && Array.isArray(conv.pins) ? conv : pruneConv(conv || {}, { now }).conv;
  const pins = base.pins.filter((p) => p && p.id !== pinId);
  return { conv: { ...base, pins, updatedAt: now }, removed: pins.length !== base.pins.length };
}

const CARD_KEYS = Object.freeze(SECTIONS.map((s) => s.key));

/** 写入手填段；超长会被截断（返回 truncated 供 UI 提示）。 */
function setCardField(conv, key, value, { now = Date.now() } = {}) {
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

function setStats(conv, stats, { now = Date.now() } = {}) {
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
function toIndexEntry(conv) {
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

function pruneIndex(list, { max = LIMITS.maxIndexEntries } = {}) {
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
function approxSize(conv) {
  try {
    return JSON.stringify(conv).length;
  } catch {
    return 0;
  }
}

// ---- from src/store.js ----
// 唯一接触 chrome.storage 的模块。
// backend 可注入（见 test/helpers/memory-backend.js），因此 node 里能完整测存储语义：
// 读-改-写串行化、索引维护、配额与超大错误、跨标签页变更通知。



const KEYS = Object.freeze({
  meta: 'ccc:meta',
  index: 'ccc:index',
  ui: 'ccc:ui',
  lastCard: 'ccc:lastCard',
  conv: (id) => `ccc:conv:${id}`,
});

/** 单钉进卡片的长度档位：0 = 全文。 */
const PIN_LIMITS = Object.freeze([300, 600, 1200, 0]);

const DEFAULT_UI = Object.freeze({
  open: false,
  width: 380,
  lastConvId: '',
  includeAppendix: true,
  pinLimit: 600,
});

class StoreError extends Error {
  constructor(code, message, cause) {
    super(message);
    this.name = 'StoreError';
    this.code = code;
    if (cause) this.cause = cause;
  }
}

function toStoreError(err) {
  if (err instanceof StoreError) return err;
  const msg = String((err && err.message) || err);
  if (/quota|QUOTA_BYTES/i.test(msg)) return new StoreError('quota', `本地存储已满：${msg}`, err);
  if (/unavailable|not available|undefined is not/i.test(msg)) {
    return new StoreError('unavailable', `存储不可用：${msg}`, err);
  }
  return new StoreError('unknown', msg, err);
}

function sanitizeUi(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const width = Number.isFinite(src.width) ? Math.min(640, Math.max(320, Math.round(src.width))) : DEFAULT_UI.width;
  const pinLimit = PIN_LIMITS.includes(src.pinLimit) ? src.pinLimit : DEFAULT_UI.pinLimit;
  return {
    open: Boolean(src.open),
    width,
    lastConvId: typeof src.lastConvId === 'string' ? src.lastConvId : '',
    includeAppendix: src.includeAppendix === undefined ? true : Boolean(src.includeAppendix),
    pinLimit,
  };
}

/** chrome.storage.local 的真后端；必须显式调用，import 时不触碰任何扩展 API。 */
function chromeBackend(api = typeof chrome !== 'undefined' ? chrome : undefined) {
  const area = api && api.storage && api.storage.local;
  if (!area) throw new StoreError('unavailable', '找不到 chrome.storage.local（是否在扩展环境之外运行？）');

  const run = (thunk) => {
    let p;
    try {
      p = thunk();
    } catch (err) {
      throw toStoreError(err);
    }
    return Promise.resolve(p).catch((err) => {
      throw toStoreError(err);
    });
  };

  return {
    get: (keys) => run(() => area.get(keys)).then((v) => v || {}),
    set: (obj) => run(() => area.set(obj)),
    remove: (keys) => run(() => area.remove(keys)),
    onChange(cb) {
      if (!api.storage || !api.storage.onChanged) return () => {};
      const listener = (changes, areaName) => {
        if (areaName && areaName !== 'local') return;
        cb(changes || {});
      };
      api.storage.onChanged.addListener(listener);
      return () => api.storage.onChanged.removeListener(listener);
    },
  };
}

function createStore(backend = null, options = {}) {
  const be = backend || chromeBackend();
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const maxConvChars = Number.isFinite(options.maxConvChars) ? options.maxConvChars : 1_000_000;

  // 同一个 key 的读-改-写必须串行，否则并发 pin 会互相覆盖。
  const queues = new Map();
  function serial(key, task) {
    const prev = queues.get(key) || Promise.resolve();
    const run = prev.catch(() => {}).then(task);
    queues.set(
      key,
      run.then(
        () => {},
        () => {},
      ),
    );
    return run;
  }

  const read = (keys) => be.get(keys).then((v) => v || {});
  async function write(obj) {
    try {
      await be.set(obj);
    } catch (err) {
      throw toStoreError(err);
    }
  }
  async function drop(keys) {
    try {
      await be.remove(keys);
    } catch (err) {
      throw toStoreError(err);
    }
  }

  async function updateIndex(conv) {
    return serial('index', async () => {
      const data = await read([KEYS.index]);
      const list = Array.isArray(data[KEYS.index]) ? data[KEYS.index] : [];
      const next = pruneIndex([toIndexEntry(conv), ...list]);
      await write({ [KEYS.index]: next });
      return next;
    });
  }

  async function writeConv(conv) {
    const { conv: clean, dropped } = pruneConv(conv, { now: now() });
    const size = approxSize(clean);
    if (size > maxConvChars) {
      throw new StoreError('too-large', `会话记录过大（${size} > ${maxConvChars} 字符），已拒绝写入`);
    }
    await write({ [KEYS.conv(clean.id)]: clean });
    await updateIndex(clean);
    return { conv: clean, dropped };
  }

  async function readConv(id) {
    const key = KEYS.conv(id);
    const data = await read([key]);
    const raw = data[key];
    if (!raw) return null;
    const { conv, from } = migrate(raw, { id, now: now() });
    if (from !== SCHEMA_VERSION) await writeConv(conv); // 旧版本读到时顺手升级
    return conv;
  }

  return {
    backend: be,

    async ensureMeta(extVersion = '') {
      const { [KEYS.meta]: meta } = await read([KEYS.meta]);
      if (meta && meta.schema === SCHEMA_VERSION) return meta;
      const next = {
        schema: SCHEMA_VERSION,
        installedAt: meta && Number.isFinite(meta.installedAt) ? meta.installedAt : now(),
        updatedAt: now(),
        extVersion: String(extVersion || ''),
      };
      await write({ [KEYS.meta]: next });
      return next;
    },

    getConv: (id) => (id ? readConv(String(id)) : Promise.resolve(null)),

    async saveConv(conv) {
      if (!conv || !conv.id) throw new StoreError('bad-input', 'saveConv 需要 conv.id');
      return serial(`conv:${conv.id}`, () => writeConv(conv));
    },

    async pin({ convId, text, role = 'unknown', turnIndex = null, msgKey = null, messageId = null, source = 'message' } = {}) {
      const id = String(convId || '');
      if (!id) throw new StoreError('bad-input', 'pin 需要 convId');
      return serial(`conv:${id}`, async () => {
        const base = (await readConv(id)) || emptyConv(id, now());
        const pin = makePin({ text, role, turnIndex, msgKey, messageId, source, pinnedAt: now() });
        const result = addPin(base, pin, { now: now() });
        if (!result.added) return { conv: result.conv, added: false, reason: result.reason, pin: null };
        const written = await writeConv(result.conv);
        return { conv: written.conv, added: true, reason: null, pin };
      });
    },

    async unpin(convId, pinId) {
      const id = String(convId || '');
      if (!id || !pinId) return { conv: null, removed: false };
      return serial(`conv:${id}`, async () => {
        const conv = await readConv(id);
        if (!conv) return { conv: null, removed: false };
        const r = removePin(conv, pinId, { now: now() });
        if (!r.removed) return { conv, removed: false };
        const written = await writeConv(r.conv);
        return { conv: written.conv, removed: true };
      });
    },

    async setField(convId, key, value) {
      const id = String(convId || '');
      if (!id) throw new StoreError('bad-input', 'setField 需要 convId');
      return serial(`conv:${id}`, async () => {
        const base = (await readConv(id)) || emptyConv(id, now());
        const r = setCardField(base, key, value, { now: now() });
        if (!r.ok) return { conv: base, ok: false, reason: r.reason, truncated: false };
        const written = await writeConv(r.conv);
        return { conv: written.conv, ok: true, reason: null, truncated: r.truncated };
      });
    },

    async updateStats(convId, stats) {
      const id = String(convId || '');
      if (!id) return null;
      return serial(`conv:${id}`, async () => {
        const base = await readConv(id);
        if (!base) return null;
        const next = setStats(base, stats, { now: now() });
        const written = await writeConv(next);
        return written.conv;
      });
    },

    async setTitle(convId, title) {
      const id = String(convId || '');
      if (!id) return null;
      return serial(`conv:${id}`, async () => {
        const base = await readConv(id);
        if (!base) return null;
        const written = await writeConv({ ...base, title: String(title || '').slice(0, LIMITS.maxTitleChars), updatedAt: now() });
        return written.conv;
      });
    },

    /** 清空钉子但保留手填卡片。 */
    async clearPins(convId) {
      const id = String(convId || '');
      if (!id) return null;
      return serial(`conv:${id}`, async () => {
        const base = await readConv(id);
        if (!base) return null;
        const written = await writeConv({ ...base, pins: [], updatedAt: now() });
        return written.conv;
      });
    },

    async deleteConv(convId) {
      const id = String(convId || '');
      if (!id) return { removed: false };
      return serial(`conv:${id}`, async () => {
        await drop([KEYS.conv(id)]);
        await serial('index', async () => {
          const data = await read([KEYS.index]);
          const list = Array.isArray(data[KEYS.index]) ? data[KEYS.index] : [];
          await write({ [KEYS.index]: list.filter((e) => e && e.id !== id) });
        });
        return { removed: true };
      });
    },

    async listIndex() {
      const data = await read([KEYS.index]);
      return pruneIndex(Array.isArray(data[KEYS.index]) ? data[KEYS.index] : []);
    },

    async getUi() {
      const data = await read([KEYS.ui]);
      return sanitizeUi(data[KEYS.ui]);
    },

    async saveUi(patch) {
      return serial('ui', async () => {
        const current = sanitizeUi((await read([KEYS.ui]))[KEYS.ui]);
        const next = sanitizeUi({ ...current, ...(patch || {}) });
        await write({ [KEYS.ui]: next });
        return next;
      });
    },

    async getLastCard() {
      const data = await read([KEYS.lastCard]);
      const v = data[KEYS.lastCard];
      return v && typeof v.text === 'string' && v.text.trim() ? v : null;
    },

    async saveLastCard({ convId = '', title = '', text = '' } = {}) {
      const body = String(text || '');
      if (!body.trim()) return null;
      const rec = {
        convId: String(convId || ''),
        title: String(title || '').slice(0, LIMITS.maxTitleChars),
        text: body.slice(0, 20000),
        savedAt: now(),
      };
      await write({ [KEYS.lastCard]: rec });
      return rec;
    },

    /** 只把 ccc:* 的变更交给调用方；跨标签页同步靠它。 */
    onChange(cb) {
      if (!be.onChange || typeof cb !== 'function') return () => {};
      return be.onChange((changes) => {
        const filtered = {};
        for (const [key, value] of Object.entries(changes || {})) {
          if (typeof key === 'string' && key.startsWith('ccc:')) filtered[key] = value;
        }
        if (Object.keys(filtered).length === 0) return;
        try {
          cb(filtered);
        } catch {
          // 监听方抛错不能影响存储层
        }
      });
    },
  };
}

// ---- from dsh-plugin/src/local-backend.js ----
// 把 localStorage 适配成 store.js 需要的 backend 契约：
//   { get(keys), set(obj), remove(keys), onChange(cb) }
// 浏览器里由 client.js 用真实 localStorage 构造；node 测试里喂一个假 storage。

function parse(raw) {
  if (raw === null || raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined; // 坏数据当作不存在，绝不因为一条脏记录白屏
  }
}

/**
 * @param {{getItem(k:string):string|null, setItem(k:string,v:string):void, removeItem(k:string):void}} storage
 * @param {{windowRef?: object}} [options] windowRef 用于监听跨标签页 storage 事件
 */
function createLocalBackend(storage, { windowRef = null } = {}) {
  if (!storage || typeof storage.getItem !== 'function') {
    throw new Error('localStorage 不可用');
  }

  const get = (keys) => {
    const out = {};
    for (const key of keys) {
      const value = parse(storage.getItem(key));
      if (value !== undefined) out[key] = value;
    }
    return out;
  };

  const set = (obj) => {
    for (const [key, value] of Object.entries(obj)) {
      storage.setItem(key, JSON.stringify(value));
    }
  };

  const remove = (keys) => {
    for (const key of keys) storage.removeItem(key);
  };

  const onChange = (cb) => {
    if (!windowRef || typeof windowRef.addEventListener !== 'function') return () => {};
    const handler = (event) => {
      if (!event || !event.key) return;
      if (event.storageArea && event.storageArea !== storage) return;
      cb({ [event.key]: { newValue: parse(event.newValue) } });
    };
    windowRef.addEventListener('storage', handler);
    return () => windowRef.removeEventListener('storage', handler);
  };

  // store.js 用 await 调这些方法，同步返回也可以；包成 Promise 让契约更稳定。
  return {
    get: async (keys) => get(keys),
    set: async (obj) => set(obj),
    remove: async (keys) => remove(keys),
    onChange,
  };
}

/** 内存 backend：localStorage 不可用时的兜底（本次页面生命周期内有效）。 */
function createMemoryBackend(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    get: async (keys) => {
      const out = {};
      for (const key of keys) if (data.has(key)) out[key] = JSON.parse(JSON.stringify(data.get(key)));
      return out;
    },
    set: async (obj) => {
      for (const [key, value] of Object.entries(obj)) data.set(key, JSON.parse(JSON.stringify(value)));
    },
    remove: async (keys) => {
      for (const key of keys) data.delete(key);
    },
    onChange: () => () => {},
  };
}


    const CORE = { normalizeText, fnv1a, messageKey, parseConversationId, isNewChatPath, newId, draftId, shortId, truncateSmart, countChars, estimateTokens, computeStats, clamp01, pct, dedupePins, SECTIONS, EMPTY_FIELD, renderCard, renderPinLine, cardIsEmpty, SCHEMA_VERSION, LIMITS, CARD_KEYS, emptyConv, emptyCard, makePin, pruneConv, sanitizeConv, migrate, validateConv, addPin, removePin, setCardField, setStats, toIndexEntry, pruneIndex, approxSize, createStore, StoreError, KEYS, PIN_LIMITS, createLocalBackend, createMemoryBackend };

    // 存储：localStorage；不可用（隐私模式等）时退到内存，本次会话内仍可用。
    function makeStore(win) {
      try {
        return createStore(createLocalBackend(win.localStorage, { windowRef: win }));
      } catch (err) {
        return createStore(createMemoryBackend());
      }
    }

    // 侧栏面板的 UI（React），零 import：由 tools/build-client.mjs 内联进 client.js。
// 设计约束：
//  · 消息数据来自 useConversation(selector)，不碰 DOM（除了「定位」时只读 Chat 的行锚点）
//  · 钉子与五段手填都走 core/store（纯函数 + 可替换 backend）
//  · 颜色/边框一律用宿主主题 token（--dsw-alias-*），自带 fallback，深色浅色都不炸
//  · 组件级样式以 <style> 元素随组件挂载/卸载，不污染全局

function createUi({ core, React, store }) {
  const { useCallback, useEffect, useMemo, useRef, useState } = React;
  const h = React.createElement;

  const { SECTIONS, EMPTY_FIELD, renderCard, computeStats, pct, normalizeText, messageKey, truncateSmart, emptyConv, clamp01 } = core;

  const ROLE_LABEL = { user: '我', assistant: 'AI' };

  const CSS = `
.ccc-root{display:flex;flex-direction:column;gap:12px;padding:14px 14px 20px;height:100%;box-sizing:border-box;overflow-y:auto;font-size:13px;line-height:1.55;color:var(--dsw-alias-label-primary,#1f2328);font-family:inherit}
.ccc-root *{box-sizing:border-box}
.ccc-head{display:flex;align-items:center;gap:8px;margin:0}
.ccc-title{font-size:15px;font-weight:600;margin:0}
.ccc-badge{font-size:11px;font-weight:500;padding:1px 7px;border-radius:999px;background:var(--dsw-alias-bg-tertiary,rgba(127,127,127,.16));color:var(--dsw-alias-label-secondary,#57606a)}
.ccc-card{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));border-radius:10px;padding:9px 11px;display:flex;flex-direction:column;gap:7px;background:var(--dsw-alias-bg-secondary,rgba(127,127,127,.06))}
.ccc-stat{display:flex;justify-content:space-between;gap:10px;font-size:12px;color:var(--dsw-alias-label-secondary,#57606a)}
.ccc-stat b{font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.ccc-bar{height:4px;border-radius:2px;background:var(--dsw-alias-bg-tertiary,rgba(127,127,127,.18));overflow:hidden}
.ccc-bar>i{display:block;height:100%;border-radius:2px;background:#1f6feb;transition:width .25s ease}
.ccc-field{display:flex;flex-direction:column;gap:4px}
.ccc-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a);display:flex;gap:6px;align-items:baseline}
.ccc-label small{font-weight:400;color:var(--dsw-alias-label-tertiary,#8b949e)}
.ccc-input{width:100%;min-height:52px;resize:vertical;padding:7px 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-primary,transparent);color:inherit;font:inherit;field-sizing:content}
.ccc-input:focus{outline:2px solid rgba(31,111,235,.45);outline-offset:1px;border-color:transparent}
.ccc-check{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary,#57606a);cursor:pointer;user-select:none}
.ccc-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ccc-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 11px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-secondary,rgba(127,127,127,.1));color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.ccc-btn:hover{background:var(--dsw-alias-bg-tertiary,rgba(127,127,127,.2))}
.ccc-btn:focus-visible{outline:2px solid rgba(31,111,235,.6);outline-offset:1px}
.ccc-btn[disabled]{opacity:.55;cursor:default}
.ccc-btn--primary{background:#1f6feb;border-color:transparent;color:#fff;font-weight:600}
.ccc-btn--primary:hover{background:#1a5fc9}
.ccc-btn--on{background:rgba(31,111,235,.12);border-color:rgba(31,111,235,.55);color:#1f6feb;font-weight:600}
.ccc-note{font-size:12px;color:var(--dsw-alias-label-secondary,#57606a)}
.ccc-note--ok{color:#1a7f37}
.ccc-search{display:flex;gap:8px;align-items:center}
.ccc-searchwrap{position:relative;flex:1 1 auto;display:flex;align-items:center}
.ccc-search input{width:100%;height:30px;padding:0 26px 0 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-primary,transparent);color:inherit;font:inherit;font-size:12px}
.ccc-search input:focus{outline:2px solid rgba(31,111,235,.45);outline-offset:1px;border-color:transparent}
.ccc-clear{position:absolute;right:4px;width:20px;height:20px;line-height:18px;text-align:center;border:none;border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer;font-size:13px;padding:0}
.ccc-clear:hover{background:var(--dsw-alias-bg-tertiary,rgba(127,127,127,.2));color:inherit}
.ccc-listhead{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary,#57606a)}
.ccc-list{display:flex;flex-direction:column;gap:4px}
.ccc-msg{display:flex;gap:8px;align-items:flex-start;padding:7px 8px;border-radius:8px;border:1px solid transparent}
.ccc-msg:hover{background:var(--dsw-alias-bg-secondary,rgba(127,127,127,.08))}
.ccc-msg--pinned{background:rgba(31,111,235,.07);border-color:rgba(31,111,235,.35)}
.ccc-role{flex:0 0 auto;font-size:11px;line-height:18px;padding:0 7px;border-radius:9px;background:var(--dsw-alias-bg-tertiary,rgba(127,127,127,.16));color:var(--dsw-alias-label-secondary,#57606a)}
.ccc-role--ai{background:rgba(31,111,235,.12);color:#1f6feb}
.ccc-preview{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.ccc-preview mark{background:rgba(255,213,0,.4);color:inherit;border-radius:2px;padding:0 1px}
.ccc-warn{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.ccc-hint{font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.6}
.ccc-foot{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);border-top:1px dashed var(--dsw-alias-border-l2,rgba(127,127,127,.25));padding-top:8px}
.ccc-empty{display:flex;flex-direction:column;gap:6px;padding:14px 10px;border:1px dashed var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:10px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e)}
`;

  // 会话快照里的两种消息形状（见 ui-conversation records.ts）：
  //   user:      { kind:'user', messageId?, content: ContentBlock[] }   ContentBlock.type = 'text'
  //   assistant: { kind:'assistant', messageId?, blocks: AssistantBlock[] }  block.kind = 'text' | 'reasoning' | ...
  // 钉住只要正文：reasoning / tool-call / image 一律剔除。
  function textOf(node) {
    const blocks = Array.isArray(node.blocks) ? node.blocks : Array.isArray(node.content) ? node.content : [];
    const parts = [];
    for (const block of blocks) {
      if (!block) continue;
      if (typeof block === 'string') {
        parts.push(block);
        continue;
      }
      const kind = block.kind || block.type;
      if (typeof kind === 'string' && kind !== 'text') continue;
      if (typeof block.text === 'string' && block.text) parts.push(block.text);
    }
    if (parts.length === 0) {
      if (typeof node.text === 'string') return node.text;
      if (typeof node.content === 'string') return node.content;
    }
    return parts.join('\n');
  }

  /** ChatSnapshot → 统一的 [{messageId, role, text, seq, chatKey, index}]；字段缺失时退化为空数组。 */
  function toMessages(chat) {
    const nodes = chat && chat.legacy && Array.isArray(chat.legacy.nodes) ? chat.legacy.nodes : [];
    const list = [];
    for (const node of nodes) {
      if (!node) continue;
      const role = node.kind === 'steering' ? 'user' : node.kind === 'user' ? 'user' : node.kind === 'assistant' ? 'assistant' : null;
      if (!role) continue;
      const text = normalizeText(textOf(node));
      if (!text) continue;
      // Chat 行锚点：key = `${kind.length}:${kind}${id}`
      //   user      → 13:input-message<messageId>
      //   assistant → 14:assistant-step<turn>:<step>（DOM 里没有 messageId）
      let chatKey = null;
      if (node.kind === 'user' && typeof node.messageId === 'string') {
        chatKey = `13:input-message${node.messageId}`;
      } else if (node.kind === 'assistant' && Number.isInteger(node.turn) && Number.isInteger(node.step)) {
        chatKey = `14:assistant-step${node.turn}:${node.step}`;
      }
      list.push({
        messageId: typeof node.messageId === 'string' ? node.messageId : null,
        role,
        text,
        seq: Number.isInteger(node.seq) ? node.seq : null,
        chatKey,
        index: list.length,
      });
    }
    return list;
  }

  function samePin(pins, message) {
    if (!Array.isArray(pins)) return null;
    const key = message.messageId ? null : messageKey(message.role, message.text);
    return (
      pins.find((pin) => {
        if (!pin) return false;
        if (message.messageId && pin.messageId) return pin.messageId === message.messageId;
        if (key && pin.msgKey) return pin.msgKey === key;
        return pin.text === message.text;
      }) || null
    );
  }

  /** 多关键词 AND 搜索：返回第一个命中的位置（用于取上下文片段）。 */
  function firstHit(lowerText, terms) {
    let best = -1;
    for (const term of terms) {
      const at = lowerText.indexOf(term);
      if (at >= 0 && (best < 0 || at < best)) best = at;
    }
    return best;
  }

  /** 命中点附近的片段；没有搜索词时就是普通预览。 */
  function snippet(text, terms) {
    if (!terms.length) return truncateSmart(text, 90).text;
    const at = firstHit(text.toLowerCase(), terms);
    if (at < 0) return truncateSmart(text, 90).text;
    const start = Math.max(0, at - 30);
    const piece = text.slice(start, start + 130);
    return `${start > 0 ? '…' : ''}${piece}${start + 130 < text.length ? '…' : ''}`;
  }

  /** 把命中词包成 <mark>；区间合并，单条最多 40 段，防病态输入。 */
  function highlight(text, terms) {
    if (!terms.length) return text;
    const lower = text.toLowerCase();
    const ranges = [];
    for (const term of terms) {
      let from = 0;
      for (let guard = 0; guard < 40; guard++) {
        const at = lower.indexOf(term, from);
        if (at < 0) break;
        ranges.push([at, at + term.length]);
        from = at + term.length;
      }
    }
    if (ranges.length === 0) return text;
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const range of ranges) {
      const last = merged[merged.length - 1];
      if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
      else merged.push([range[0], range[1]]);
    }
    const parts = [];
    let cursor = 0;
    merged.forEach(([start, end], i) => {
      if (start > cursor) parts.push(text.slice(cursor, start));
      parts.push(h('mark', { key: `m${i}` }, text.slice(start, end)));
      cursor = end;
    });
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
  }

  function Panel(props) {
    const { sessionId } = props;
    const useConversation = props.useConversation;
    const loadAllHistory = props.loadAllHistory;

    const chat = useConversation
      ? useConversation((snapshot) => (snapshot && snapshot.views && snapshot.views.get ? snapshot.views.get('chat') : null))
      : null;
    const messages = useMemo(() => toMessages(chat), [chat]);

    const [conv, setConv] = useState(null);
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(false);
    const [includeAppendix, setIncludeAppendix] = useState(false);
    const [query, setQuery] = useState('');
    const [onlyPinned, setOnlyPinned] = useState(false);
    const saveTimer = useRef(null);

    useEffect(() => {
      let alive = true;
      setConv(null);
      store
        .getConv(sessionId)
        .then((loaded) => {
          if (alive) setConv(loaded || emptyConv(sessionId));
        })
        .catch(() => {
          if (alive) setConv(emptyConv(sessionId));
        });
      return () => {
        alive = false;
        if (saveTimer.current) clearTimeout(saveTimer.current);
      };
    }, [sessionId]);

    const pins = conv && Array.isArray(conv.pins) ? conv.pins : [];
    const card = conv && conv.card ? conv.card : {};
    const filled = useMemo(() => SECTIONS.some((section) => normalizeText(card[section.key])), [card]);
    // 默认简版：只导出五段，空段省略。五段全空时自动带原文，否则文件没有内容。
    const withAppendix = includeAppendix || !filled;
    const cardText = useMemo(
      () =>
        conv
          ? renderCard({
              convId: sessionId,
              title: conv.title,
              card,
              pins,
              includeAppendix: withAppendix,
              omitEmpty: true,
              pinLimit: 600,
            })
          : '',
      [conv, withAppendix],
    );
    const stats = useMemo(() => computeStats({ messages, pins, cardText }), [messages, pins, cardText]);

    const terms = useMemo(
      () => normalizeText(query).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8),
      [query],
    );
    const visibleMessages = useMemo(() => {
      let list = messages;
      if (onlyPinned) list = list.filter((message) => Boolean(samePin(pins, message)));
      if (terms.length > 0) {
        list = list.filter((message) => {
          const text = message.text.toLowerCase();
          return terms.every((term) => text.includes(term));
        });
      }
      return list;
    }, [messages, onlyPinned, pins, terms]);

    const onField = useCallback(
      (key, value) => {
        setConv((prev) => (prev ? { ...prev, card: { ...prev.card, [key]: value } } : prev));
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
          store
            .setField(sessionId, key, value)
            .then((result) => {
              if (result && result.ok && result.conv) setConv(result.conv);
            })
            .catch(() => setNote('保存失败：本地存储不可用'));
        }, 400);
      },
      [sessionId],
    );

    const onTogglePin = useCallback(
      async (message) => {
        try {
          const hit = samePin(pins, message);
          if (hit) {
            const result = await store.unpin(sessionId, hit.id);
            setConv(result.conv || (await store.getConv(sessionId)) || emptyConv(sessionId));
            setNote('已取消');
          } else {
            const result = await store.pin({
              convId: sessionId,
              text: message.text,
              role: message.role,
              messageId: message.messageId,
              turnIndex: message.index,
            });
            setConv(result.conv);
            setNote(result.added ? '已钉住' : result.reason === 'limit' ? '已达 200 条上限' : '这条已经钉过了');
          }
        } catch (err) {
          setNote(String((err && err.message) || err));
        }
      },
      [pins, sessionId],
    );

    const onExport = useCallback(async () => {
      try {
        const text = cardText;
        const name = `上下文卡片-${String(sessionId || 'session').slice(0, 8)}.md`;
        const picker = typeof window !== 'undefined' ? window.showSaveFilePicker : undefined;
        if (typeof picker === 'function') {
          try {
            const handle = await picker.call(window, {
              suggestedName: name,
              types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }],
            });
            const writable = await handle.createWritable();
            await writable.write(text);
            await writable.close();
            await store.saveLastCard({ convId: sessionId, title: conv && conv.title, text });
            setNote('已保存：' + (handle.name || name));
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') {
              setNote('已取消导出');
              return;
            }
            // 不支持另存为（部分 Electron 版本）就退回下载
          }
        }
        if (typeof document === 'undefined' || typeof Blob === 'undefined') throw new Error('当前环境不支持导出');
        const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        await store.saveLastCard({ convId: sessionId, title: conv && conv.title, text });
        setNote('已导出：' + name);
      } catch (err) {
        setNote('导出失败：' + String((err && err.message) || err));
      }
    }, [cardText, sessionId, conv]);

    const onCopy = useCallback(async () => {
      try {
        const text = cardText;
        let copied = false;
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          copied = true;
        }
        if (!copied && typeof document !== 'undefined') {
          const area = document.createElement('textarea');
          area.value = text;
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.appendChild(area);
          area.select();
          copied = document.execCommand ? document.execCommand('copy') : false;
          document.body.removeChild(area);
        }
        await store.saveLastCard({ convId: sessionId, title: conv && conv.title, text });
        setNote(copied ? '已复制到剪贴板' : '复制失败，请手动全选');
      } catch (err) {
        setNote('复制失败：' + String((err && err.message) || err));
      }
    }, [cardText, sessionId, conv]);

    const onLoadAll = useCallback(async () => {
      if (!loadAllHistory || loading) return;
      setLoading(true);
      setNote('正在往前翻历史页…');
      try {
        const result = await loadAllHistory(sessionId);
        setNote(result && result.pages ? `已加载 ${result.pages} 页历史` : '已经是最早的历史了');
      } catch (err) {
        setNote('读取历史失败：' + String((err && err.message) || err));
      } finally {
        setLoading(false);
      }
    }, [loadAllHistory, loading, sessionId]);

    const onJump = useCallback(
      async (message) => {
        const jump = props.jumpToMessage;
        if (typeof jump !== 'function') {
          setNote('定位不可用');
          return;
        }
        const result = await jump(sessionId, message);
        setNote(result && result.ok ? '已定位' : `定位失败：${(result && result.reason) || '未知原因'}`);
      },
      [props.jumpToMessage, sessionId],
    );

    if (!conv) {
      return h('div', { className: 'ccc-root' }, h('style', null, CSS), h('div', { className: 'ccc-hint' }, '正在读取本会话的钉子…'));
    }

    const share = stats.pinShare === null ? 0 : clamp01(stats.pinShare);

    return h(
      'div',
      { className: 'ccc-root' },
      h('style', null, CSS),

      h(
        'div',
        { className: 'ccc-head' },
        h('h2', { className: 'ccc-title' }, '上下文卡片'),
        h('span', { className: 'ccc-badge' }, `${stats.pinCount} 钉 · ${stats.msgCount} 条消息`),
      ),

      h(
        'div',
        { className: 'ccc-card' },
        h(
          'div',
          { className: 'ccc-stat' },
          h('span', null, '钉住内容占对话'),
          h('b', null, `${pct(stats.pinShare)}`),
        ),
        h('div', { className: 'ccc-bar' }, h('i', { style: { width: `${Math.round(share * 100)}%` } })),
        h(
          'div',
          { className: 'ccc-stat' },
          h('span', null, `${stats.pinChars} / ${stats.convChars} 字符 · 已加载 ${stats.msgCount} 条`),
          h('span', null, `卡片 ${stats.cardChars} 字`),
        ),
        h('div', { className: 'ccc-warn' }, '估算，±25%：按字符算，不是 token；分母只含已加载消息'),
      ),

      ...SECTIONS.map((section) =>
        h(
          'label',
          { key: section.key, className: 'ccc-field' },
          h('span', { className: 'ccc-label' }, section.title),
          h('textarea', {
            className: 'ccc-input',
            rows: 2,
            value: card[section.key] || '',
            placeholder:
              section.key === 'goal'
                ? '一句话：这次要解决什么，什么算成功'
                : section.key === 'decisions'
                  ? '已经拍板、不能再翻案的选择'
                  : section.key === 'excluded'
                    ? '否掉了什么，为什么（防止新会话里又被提一遍）'
                    : section.key === 'status'
                      ? '做到哪、卡在哪、什么已验证/未验证'
                      : '接下来 1–3 件事，按顺序',
            onChange: (event) => onField(section.key, event.target.value),
          }),
        ),
      ),

      filled
        ? h(
            'label',
            { className: 'ccc-check' },
            h('input', {
              type: 'checkbox',
              checked: includeAppendix,
              onChange: (event) => setIncludeAppendix(event.target.checked),
            }),
            `附上钉住原文（${pins.length} 条）——更可溯源，文件会长 8 倍左右`,
          )
        : h('div', { className: 'ccc-hint' }, '五段还空着，导出会自动带上钉住的原文，否则卡片没有内容。'),

      h(
        'div',
        { className: 'ccc-actions' },
        h('button', { className: 'ccc-btn ccc-btn--primary', onClick: onExport }, '导出文件'),
        h('button', { className: 'ccc-btn', onClick: onCopy }, '复制'),
        h('button', { className: 'ccc-btn', disabled: loading, onClick: onLoadAll }, loading ? '读取中…' : '读取全部历史'),
        h(
          'button',
          {
            className: 'ccc-btn',
            onClick: async () => {
              const next = await store.clearPins(sessionId);
              if (next) setConv(next);
              setNote('已清空钉子（手填内容保留）');
            },
          },
          '清空钉子',
        ),
        note ? h('span', { className: 'ccc-note' }, note) : null,
      ),

      h(
        'div',
        { className: 'ccc-search' },
        h(
          'div',
          { className: 'ccc-searchwrap' },
          h('input', {
            type: 'search',
            placeholder: '搜索消息（空格分词，全部命中）',
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
          query
            ? h(
                'button',
                { className: 'ccc-clear', title: '清空搜索', onClick: () => setQuery('') },
                '×',
              )
            : null,
        ),
        h(
          'label',
          { className: 'ccc-check' },
          h('input', {
            type: 'checkbox',
            checked: onlyPinned,
            onChange: (event) => setOnlyPinned(event.target.checked),
          }),
          '只看已钉',
        ),
      ),

      h(
        'div',
        { className: 'ccc-listhead' },
        h(
          'span',
          null,
          terms.length > 0 || onlyPinned
            ? `本会话消息 · 匹配 ${visibleMessages.length} / ${messages.length}`
            : `本会话消息 · ${messages.length} 条已加载`,
        ),
        h('span', null, '钉住的会一直带着'),
      ),

      messages.length === 0
        ? h(
            'div',
            { className: 'ccc-empty' },
            h('span', null, '还没读到消息'),
            h('span', null, '切到 Chat 视图，或先与模型对话几轮；历史没加载全时点「读取全部历史」。'),
          )
        : visibleMessages.length === 0
          ? h(
              'div',
              { className: 'ccc-empty' },
              h('span', null, '没有匹配的消息'),
              h('span', null, '换个关键词，或先点「读取全部历史」把更早的消息加载进来。'),
            )
          : h(
              'div',
              { className: 'ccc-list' },
              visibleMessages.map((message) => {
                const pinned = samePin(pins, message);
                return h(
                  'div',
                  {
                    key: (message.messageId || '') + ':' + message.index,
                    className: pinned ? 'ccc-msg ccc-msg--pinned' : 'ccc-msg',
                  },
                  h(
                    'span',
                    { className: message.role === 'assistant' ? 'ccc-role ccc-role--ai' : 'ccc-role' },
                    ROLE_LABEL[message.role] || message.role,
                  ),
                  h(
                    'div',
                    { className: 'ccc-preview' },
                    highlight(snippet(message.text, terms), terms),
                    message.messageId ? null : h('div', { className: 'ccc-warn' }, '流式/无 id，按文本识别'),
                  ),
                  message.chatKey
                    ? h('button', { className: 'ccc-btn', title: '在聊天里定位这条消息', onClick: () => onJump(message) }, '定位')
                    : null,
                  h(
                    'button',
                    { className: pinned ? 'ccc-btn ccc-btn--on' : 'ccc-btn', onClick: () => onTogglePin(message) },
                    pinned ? '已钉' : '钉',
                  ),
                );
              }),
            ),

      h(
        'div',
        { className: 'ccc-foot' },
        `会话 ${sessionId || '无'} · Chat 视图${chat ? '已就绪' : '未就绪'} · 附录 ${pins.length} 条 · ${EMPTY_FIELD} 的段落导出时会自动省略`,
      ),
    );
  }

  return { Panel };
}


    const ui = createUi({ core: CORE, React, store: makeStore(window) });

    // 面板只看得见"已加载的会话窗口"（Chat 也是分页的）。这个函数用 Session Controller 的
    // session face 主动往前翻页，直到 hasMore 为 false；翻页扩的是共享窗口，Chat 会一起看到。
    async function loadAllHistory(ctx, sessionId) {
      const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : ctx.sessions;
      if (!sessions || typeof sessions.retain !== 'function') throw new Error('会话服务不可用');
      const ref = sessions.retain(sessionId, { source: 'context-card' });
      try {
        const ready = typeof ref.ready === 'function' ? await ref.ready() : await ref.ready;
        const session = ready && ready.session ? ready.session : ready;
        if (!session || typeof session.loadOlder !== 'function') throw new Error('拿不到会话句柄');
        let pages = 0;
        for (let step = 0; step < 400; step++) {
          const snapshot = typeof session.getSnapshot === 'function' ? session.getSnapshot() : null;
          if (!snapshot) break;
          if (snapshot.openState && snapshot.openState !== 'open') throw new Error('会话未打开');
          if (!snapshot.hasMore) break;
          if (snapshot.historyLoadStatus === 'pendingConsumption') {
            session.consumeOlder();
            continue;
          }
          await session.loadOlder();
          pages += 1;
        }
        return { pages };
      } finally {
        if (ref && typeof ref.release === 'function') ref.release();
      }
    }

    // Chat 没有公开的 "reveal message" API（Turn rail 的跳转是包内私有实现），
    // 所以定位走两段：先按 Chat 自己的行锚点滚过去；不在窗口里就用 loadThrough 加载再重试。
    function scrollToChatKey(key) {
      if (!key || typeof document === 'undefined') return false;
      const attr = String(key).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      let row = null;
      try {
        row = document.querySelector('[data-chat-node-key="' + attr + '"]');
      } catch (err) {
        row = null;
      }
      if (!row) return false;
      const scroller = row.closest('[data-conversation-scroll]');
      if (scroller) {
        const top = scroller.scrollTop + row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
        scroller.scrollTo({ top: top, behavior: 'smooth' });
      } else {
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      return true;
    }

    async function jumpToMessage(ctx, sessionId, message) {
      if (!message || !message.chatKey) return { ok: false, reason: '这条消息没有可定位的锚点' };
      if (scrollToChatKey(message.chatKey)) return { ok: true };
      const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : ctx.sessions;
      const binding = sessions && typeof sessions.binding === 'function' ? sessions.binding(sessionId) : null;
      const session = binding && binding.session;
      if (session && typeof session.loadThrough === 'function' && Number.isInteger(message.seq)) {
        try {
          await session.loadThrough(message.seq);
        } catch (err) {
          // 加载失败继续走重试，最终如实报"没找到"
        }
      }
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setTimeout(resolve, 60));
        if (scrollToChatKey(message.chatKey)) return { ok: true };
      }
      return { ok: false, reason: '消息不在当前窗口内，已尝试加载但没找到' };
    }

    return {
      inject: ['slots', 'sidebarRightTabs'],
      apply(ctx) {
        const tabId = '@local/chat-context-card/cards';
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: tabId,
          kind: 'context-cards',
          title: () => '上下文卡片',
          priority: 'extension',
          guide: [{ id: 'cards', order: 20, title: () => '上下文卡片' }],
        }));
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: tabId,
          locale: 'contextCard',
          inject: () => ({
            loadAllHistory: (sid) => loadAllHistory(ctx, sid),
            jumpToMessage: (sid, message) => jumpToMessage(ctx, sid, message),
          }),
        }, ui.Panel)));
      },
      __core: CORE,
      __ui: ui,
      __makeStore: makeStore,
    };
  },
});
