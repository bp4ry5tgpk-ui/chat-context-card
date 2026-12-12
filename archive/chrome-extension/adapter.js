// 唯一允许出现 DOM 选择器的文件（由 test/redline.test.js 守住）。
//
// 选择器依据 2026-12-12 对线上 main.js / main.css 的实测，而不是猜：
//   · 消息行：[data-virtual-list-item-key] —— 应用自己就用
//     querySelector('[data-virtual-list-item-key="<messageId>"]') 定位某条消息
//   · 助手正文：.ds-assistant-message-main-content（里面是 .ds-markdown）
//   · 思考过程：.ds-think-content —— 钉住时剔除，卡片只要答案
//   · 滚动容器：.ds-virtual-list（overflow-y:auto）
//   · 消息列表是**虚拟列表**：离屏消息会被卸载 → 只能拿到已渲染的那些
//
// 所有选择器都分层 fallback；任何一层抛错都只降级、不冒泡。

import { normalizeText, parseConversationId } from './core/keys.js';

export const SELECTORS = Object.freeze({
  virtualList: ['.ds-virtual-list', '[class*="virtual-list"]'],
  itemAttr: 'data-virtual-list-item-key',
  assistantContent: ['.ds-assistant-message-main-content'],
  markdown: ['.ds-markdown'],
  think: ['.ds-think-content', '[class*="think-content"]'],
  input: ['textarea', '[contenteditable="true"]'],
});

/** 抽取正文时要跳过的子树：按钮文案、图标、思考过程、我们自己的 UI。 */
const TEXT_EXCLUDE = Object.freeze([
  'button',
  '[role="button"]',
  'svg',
  'img',
  'style',
  'script',
  'noscript',
  '.ds-markdown-code-copy-button',
  '.ds-think-content',
  '[class*="think-content"]',
  '[class*="code-block-header"]',
  '[data-ccc]',
]);

const BLOCK_TAGS = new Set([
  'DIV', 'P', 'LI', 'UL', 'OL', 'PRE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'TR', 'TABLE', 'SECTION', 'ARTICLE', 'FIGURE', 'FIGCAPTION', 'HR',
]);

function matchesAny(el, selectorsList) {
  for (const sel of selectorsList) {
    try {
      if (el.matches && el.matches(sel)) return true;
    } catch {
      // 非法选择器 / 非元素节点：忽略
    }
  }
  return false;
}

/**
 * 只读地抽取元素文本：跳过 TEXT_EXCLUDE 子树，块级元素前后补换行。
 * 不 clone、不写 DOM，也不依赖 innerText（jsdom / 隐藏节点下行为不一致）。
 */
export function readText(root, { exclude = TEXT_EXCLUDE } = {}) {
  if (!root) return '';
  const parts = [];
  const walk = (node) => {
    if (!node) return;
    if (node.nodeType === 3) {
      parts.push(node.nodeValue || '');
      return;
    }
    if (node.nodeType !== 1) return;
    if (matchesAny(node, exclude)) return;
    const tag = node.tagName || '';
    const block = BLOCK_TAGS.has(tag);
    if (tag === 'BR' || tag === 'HR') {
      parts.push('\n');
      return;
    }
    if (block) parts.push('\n');
    for (const child of Array.from(node.childNodes || [])) walk(child);
    if (block) parts.push('\n');
  };
  walk(root);
  return normalizeText(parts.join('').replace(/[ \t]+\n/g, '\n'));
}

/**
 * 找聊天列表容器：优先「有消息行 + 有助手正文」的那个虚拟列表
 * （页面上还有会话列表等其它虚拟列表）。
 */
export function findList(root = document) {
  let best = null;
  for (const sel of SELECTORS.virtualList) {
    let found = [];
    try {
      found = Array.from(root.querySelectorAll(sel));
    } catch {
      found = [];
    }
    for (const el of found) {
      let rows = 0;
      let hasAssistant = false;
      try {
        rows = el.querySelectorAll(`[${SELECTORS.itemAttr}]`).length;
        hasAssistant = Boolean(el.querySelector('.ds-assistant-message-main-content, .ds-markdown'));
      } catch {
        continue;
      }
      const score = rows * 10 + (hasAssistant ? 50 : 0);
      if (!best || score > best.score) best = { el, score, layer: sel };
    }
    if (best && best.score >= 50) break;
  }
  if (!best || best.score === 0) return null;
  return best;
}

function pickAssistantEl(row) {
  for (const sel of SELECTORS.assistantContent) {
    const found = row.querySelector(sel);
    if (found) return found;
  }
  for (const sel of SELECTORS.markdown) {
    const found = row.querySelector(sel);
    if (found) return found;
  }
  return null;
}

/**
 * 枚举消息：返回 [{ el, messageId, role, text, index, layer }]。
 * layer 仅用于诊断（哪一层命中 / 是否降级）。
 */
export function listMessages(root = document, options = {}) {
  const list = options.listEl ? { el: options.listEl, layer: 'given' } : findList(root);
  if (!list) return { messages: [], listEl: null, layer: 'none' };

  let rows = [];
  try {
    rows = Array.from(list.el.querySelectorAll(`[${SELECTORS.itemAttr}]`));
  } catch {
    rows = [];
  }

  if (rows.length === 0) {
    const structural = structuralRows(root);
    if (structural.length === 0) return { messages: [], listEl: list.el, layer: `${list.layer}:no-rows` };
    return { messages: build(structural, 'structural'), listEl: list.el, layer: 'structural' };
  }

  return { messages: build(rows, list.layer), listEl: list.el, layer: list.layer };
}

function build(rows, layer) {
  const messages = [];
  const seen = new Set();
  let index = 0;
  for (const row of rows) {
    if (!row || seen.has(row)) continue;
    seen.add(row);
    const assistantEl = pickAssistantEl(row);
    const contentEl = assistantEl || row;
    const text = readText(contentEl);
    if (!text) continue;
    let messageId = null;
    try {
      messageId = row.getAttribute(SELECTORS.itemAttr) || null;
    } catch {
      messageId = null;
    }
    messages.push({
      el: row,
      messageId,
      role: assistantEl ? 'assistant' : 'user',
      text,
      index: index++,
      layer,
    });
  }
  return messages;
}

/** 降级：拿不到消息行属性时，从助手正文往上找几层，至少能识别一半。 */
function structuralRows(root) {
  const anchors = [];
  try {
    anchors = Array.from(root.querySelectorAll('.ds-assistant-message-main-content, .ds-markdown'));
  } catch {
    return [];
  }
  const rows = [];
  const seen = new Set();
  for (const anchor of anchors) {
    let node = anchor;
    for (let i = 0; i < 3 && node.parentElement && node.parentElement !== root; i++) node = node.parentElement;
    if (!seen.has(node)) {
      seen.add(node);
      rows.push(node);
    }
  }
  return rows;
}

/** 当前会话 id（含新对话 draft 的判断交给调用方）。 */
export function getConversationId(loc = typeof location !== 'undefined' ? location : { pathname: '', href: '' }) {
  return parseConversationId(loc.href || loc.pathname || '');
}

/**
 * 监听消息区变化（流式输出、切换会话、滚动挂载/卸载）。
 * 只做「通知 + 防抖」，注入时机由调用方的静默窗口决定。
 */
export function observeMessages(onChange, { root = document, debounceMs = 150 } = {}) {
  let timer = null;
  let observer = null;
  let disposed = false;

  const schedule = (reason) => {
    if (disposed) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!disposed) onChange(reason);
    }, debounceMs);
  };

  try {
    observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'childList') {
          if (record.addedNodes.length || record.removedNodes.length) {
            schedule('childList');
            return;
          }
        } else if (record.type === 'characterData') {
          schedule('stream');
          return;
        }
      }
    });
    observer.observe(root.body || root, { childList: true, subtree: true, characterData: true });
  } catch {
    observer = null;
  }

  return {
    refind: () => schedule('refind'),
    disconnect() {
      disposed = true;
      clearTimeout(timer);
      if (observer) observer.disconnect();
    },
  };
}

/** 选区兜底（A4）：拿不到消息列表时钉住选中文本。 */
export function readSelectionText(win = typeof window !== 'undefined' ? window : null) {
  try {
    const selection = win && win.getSelection ? win.getSelection() : null;
    return selection ? normalizeText(selection.toString()) : '';
  } catch {
    return '';
  }
}

/** 诊断：把 adapter 在各层看到的东西吐出来，UI 面板直接展示（不用开 DevTools）。 */
export function debugDump(root = document) {
  const out = { counts: {}, list: null, layer: null, messages: [] };
  const probes = [
    '.ds-virtual-list',
    `[${SELECTORS.itemAttr}]`,
    '.ds-assistant-message-main-content',
    '.ds-markdown',
    '.ds-think-content',
  ];
  for (const sel of probes) {
    try {
      out.counts[sel] = root.querySelectorAll(sel).length;
    } catch {
      out.counts[sel] = -1;
    }
  }
  try {
    const list = findList(root);
    out.list = list ? { layer: list.layer, rows: list.el.querySelectorAll(`[${SELECTORS.itemAttr}]`).length } : null;
    const { messages, layer } = listMessages(root);
    out.layer = layer;
    out.messages = messages.slice(0, 6).map((m) => ({
      role: m.role,
      id: m.messageId,
      len: m.text.length,
      preview: m.text.slice(0, 40),
    }));
  } catch (err) {
    out.error = String((err && err.message) || err);
  }
  return out;
}
