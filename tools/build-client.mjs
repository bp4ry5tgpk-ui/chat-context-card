// 把 ESM 的 core/ 与 store/ 内联成 DSH 客户端单文件（模块加载器不支持相对 require，
// 见 dsh-doc 的 client 模块说明）。等价于一个 40 行的"去 import/export 拼接器"：
// 不解析 AST，只依赖本项目 core 文件的书写约定——测试会用 ESM 版本逐函数比对输出。

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// 客户端模块的 id 必须等于包名（模块加载器按包名找 factory），所以从 package.json 读，别手写。
const pkg = JSON.parse(readFileSync(join(root, 'dsh-plugin/package.json'), 'utf8'));

const PARTS = [
  'src/core/keys.js',
  'src/core/truncate.js',
  'src/core/estimate.js',
  'src/core/render.js',
  'src/core/schema.js',
  'src/store.js',
  'dsh-plugin/src/local-backend.js',
];

/** 导出名 → 供 UI 与测试访问；漏写会在加载时 ReferenceError，被测试抓住。 */
const CORE_EXPORTS = [
  'normalizeText', 'fnv1a', 'messageKey', 'parseConversationId', 'isNewChatPath', 'newId', 'draftId', 'shortId',
  'truncateSmart',
  'countChars', 'estimateTokens', 'computeStats', 'clamp01', 'pct', 'dedupePins',
  'SECTIONS', 'EMPTY_FIELD', 'renderCard', 'renderPinLine', 'cardIsEmpty',
  'SCHEMA_VERSION', 'LIMITS', 'CARD_KEYS', 'emptyConv', 'emptyCard', 'makePin', 'pruneConv', 'sanitizeConv',
  'migrate', 'validateConv', 'addPin', 'removePin', 'setCardField', 'setStats', 'toIndexEntry', 'pruneIndex', 'approxSize',
  'createStore', 'StoreError', 'KEYS', 'PIN_LIMITS',
  'createLocalBackend', 'createMemoryBackend',
];

function stripModuleSyntax(source, file) {
  const stripped = source
    // 去掉相对 import（本项目 core 只用单行/多行两种写法）
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*$/gm, '')
    .replace(/^export\s+default\s+/gm, 'const __default__ = ')
    .replace(/^export\s+(function|const|let|class)\s+/gm, '$1 ');

  if (/^\s*(import|export)\s/m.test(stripped)) {
    throw new Error(`${file} 里还有未处理的 import/export，拼接器需要更新`);
  }
  return `\n// ---- from ${file} ----\n${stripped.trim()}\n`;
}

const coreSource = PARTS.map((rel) => stripModuleSyntax(readFileSync(join(root, rel), 'utf8'), rel)).join('');

const uiSource = readFileSync(join(root, 'dsh-plugin/src/ui.js'), 'utf8').replace(/^export\s+function\s+/gm, 'function ');
if (/^\s*(import|export)\s/m.test(uiSource)) throw new Error('ui.js 必须是零 import 的普通函数');

const coreObject = `{ ${CORE_EXPORTS.join(', ')} }`;

const bundle = `/* eslint-disable */
/* 由 tools/build-client.mjs 生成，不要手改。源文件：src/core/*、src/store.js、dsh-plugin/src/*。 */
window.__ModuleLoader__.load({
  id: '${pkg.name}',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    ${coreSource}

    const CORE = ${coreObject};

    // 存储：localStorage；不可用（隐私模式等）时退到内存，本次会话内仍可用。
    function makeStore(win) {
      try {
        return createStore(createLocalBackend(win.localStorage, { windowRef: win }));
      } catch (err) {
        return createStore(createMemoryBackend());
      }
    }

    ${uiSource}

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
      const attr = String(key).replace(/\\\\/g, '\\\\\\\\').replace(/"/g, '\\\\"');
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
`;

writeFileSync(join(root, 'dsh-plugin/client.js'), bundle, 'utf8');
console.log(`client.js written: ${bundle.length} chars`);
