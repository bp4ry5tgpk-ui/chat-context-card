// 侧栏面板的 UI（React），零 import：由 tools/build-client.mjs 内联进 client.js。
// 设计约束：
//  · 消息数据来自 useConversation(selector)，不碰 DOM（除了「定位」时只读 Chat 的行锚点）
//  · 钉子与五段手填都走 core/store（纯函数 + 可替换 backend）
//  · 颜色/边框一律用宿主主题 token（--dsw-alias-*），自带 fallback，深色浅色都不炸
//  · 组件级样式以 <style> 元素随组件挂载/卸载，不污染全局

export function createUi({ core, React, store }) {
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
