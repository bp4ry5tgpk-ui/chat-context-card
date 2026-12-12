// 纯函数：ID / 哈希 / 文本归一化。
// 约束：不碰 DOM、不碰扩展 API（由 test/redline.test.js 静态扫描守住）。

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;

/**
 * 归一化文本：NFC、统一换行、去零宽、NBSP→空格、行尾空白、连续空行≤2、首尾 trim。
 * 幂等：normalizeText(normalizeText(x)) === normalizeText(x)
 */
export function normalizeText(input) {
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
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const ROLE_CODES = Object.freeze({
  user: 'u',
  assistant: 'a',
  selection: 's',
  unknown: 'x',
});

/**
 * 消息键：角色码 + ':' + 归一化文本哈希。
 * 不含序号（序号会随重新渲染变化），刷新后靠它重新定位钉子。
 */
export function messageKey(role, text) {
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
export function parseConversationId(href) {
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
export function isNewChatPath(pathname) {
  const p = String(pathname || '').split(/[?#]/)[0].replace(/\/+$/, '');
  return p === '';
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 生成短 id，rand 可注入以便测试。 */
export function newId(prefix = 'p_', rand = Math.random, len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) {
    s += ALPHABET[Math.floor(rand() * ALPHABET.length) % ALPHABET.length];
  }
  return prefix + s;
}

/** 新对话的临时会话键（拿到真 id 前用）。 */
export function draftId(rand = Math.random) {
  return 'draft-' + newId('', rand, 8);
}

export function shortId(id, n = 8) {
  const s = String(id || '');
  return s.length <= n ? s : s.slice(0, n);
}
