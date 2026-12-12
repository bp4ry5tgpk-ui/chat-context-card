/* 上下文卡片 · DOM 探针（只读，不改页面）
 *
 * 用法：
 *   1. 打开 chat.deepseek.com 的一条真实对话（最好 ≥20 轮，先滚到底把历史加载出来）
 *   2. F12 → Console → 粘贴本文件全部内容 → 回车
 *   3. 它会把结果复制到剪贴板（并在控制台打印），直接粘回给我
 *
 * 只做 document.querySelectorAll / innerText 读取，不写 DOM、不发请求。
 * 输出里含少量正文预览（每条 ≤60 字），介意的话贴回来前删掉 preview 字段。
 */
(() => {
  const MAX_PREVIEW = 60;
  const out = {
    url: location.href,
    title: document.title,
    viewport: { w: innerWidth, h: innerHeight },
    counts: {},
    markdownAncestry: [],
    scrollContainers: [],
    messageRows: [],
    inputArea: [],
    hints: [],
  };

  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const cls = (el) =>
    Array.from(el.classList || [])
      .filter((c) => c.length < 40)
      .slice(0, 6);
  const sig = (el) => `${el.tagName.toLowerCase()}${cls(el).length ? '.' + cls(el).join('.') : ''}`;
  const attrs = (el) => {
    const list = [];
    for (const a of Array.from(el.attributes || [])) {
      if (/^(data-|aria-|role$|id$)/.test(a.name)) list.push(`${a.name}=${String(a.value).slice(0, 24)}`);
    }
    return list.slice(0, 8);
  };
  const text = (el) => clean(el.innerText);
  const has = (el, sel) => {
    try {
      return Boolean(el.querySelector(sel));
    } catch {
      return false;
    }
  };

  try {
    const known = [
      '.ds-markdown',
      '[class*="markdown"]',
      '[data-message-id]',
      '[data-message-author-role]',
      '[data-testid]',
      '[class*="message"]',
      '[class*="chat-item"]',
      '[class*="bubble"]',
      '[role="log"]',
      '[role="list"]',
      'main',
      'textarea',
      '[contenteditable="true"]',
    ];
    for (const sel of known) {
      try {
        out.counts[sel] = document.querySelectorAll(sel).length;
      } catch {
        out.counts[sel] = -1;
      }
    }

    // 1) 助手正文块 → 向上 6 层的祖先链（看清消息行到底挂在哪）
    const mdSelectors = ['.ds-markdown', '[class*="markdown"]'];
    for (const sel of mdSelectors) {
      const blocks = Array.from(document.querySelectorAll(sel)).slice(0, 2);
      for (const block of blocks) {
        const chain = [];
        let node = block;
        for (let i = 0; i < 6 && node && node !== document.body; i++) {
          chain.push({
            level: i,
            sig: sig(node),
            attrs: attrs(node),
            children: node.childElementCount,
            textLen: text(node).length,
            siblingIndex: node.parentElement ? Array.from(node.parentElement.children).indexOf(node) : -1,
            siblings: node.parentElement ? node.parentElement.childElementCount : -1,
          });
          node = node.parentElement;
        }
        out.markdownAncestry.push({ selector: sel, chain });
      }
    }

    // 2) 滚动容器（消息列表大概率是它）
    const scrollers = Array.from(document.querySelectorAll('*')).filter((el) => {
      const cs = getComputedStyle(el);
      if (!/auto|scroll|overlay/.test(cs.overflowY)) return false;
      return el.scrollHeight > el.clientHeight * 1.2 && el.clientHeight > 200;
    });
    scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight);
    for (const el of scrollers.slice(0, 3)) {
      out.scrollContainers.push({
        sig: sig(el),
        attrs: attrs(el),
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        children: el.childElementCount,
        childSigs: Array.from(el.children)
          .slice(0, 6)
          .map((c) => ({ sig: sig(c), children: c.childElementCount, textLen: text(c).length })),
      });
    }

    // 3) 最像"消息行"的那一层的直接子元素
    const best = scrollers[0];
    let rows = [];
    if (best && best.childElementCount >= 2 && best.childElementCount <= 500) {
      rows = Array.from(best.children);
    } else {
      // 退路：离第一个 markdown 块最近的、子元素数 2~200 的祖先
      const block = document.querySelector(mdSelectors[0]) || document.querySelector(mdSelectors[1]);
      let node = block;
      while (node && node !== document.body && node.childElementCount < 2) node = node.parentElement;
      while (node && node.parentElement && node.parentElement.childElementCount === node.childElementCount) {
        node = node.parentElement;
      }
      if (node) rows = Array.from(node.children);
    }

    const sample = rows.length <= 9 ? rows.map((el, i) => [i, el]) : [...rows.slice(0, 6).map((el, i) => [i, el]), ...rows.slice(-3).map((el, i) => [rows.length - 3 + i, el])];
    for (const [index, el] of sample) {
      out.messageRows.push({
        index,
        total: rows.length,
        sig: sig(el),
        attrs: attrs(el),
        children: el.childElementCount,
        textLen: text(el).length,
        preview: text(el).slice(0, MAX_PREVIEW),
        hasMarkdown: has(el, '.ds-markdown') || has(el, '[class*="markdown"]'),
        hasCode: has(el, 'pre, code'),
        hasAvatarImg: has(el, 'img, [class*="avatar"]'),
        alignRight: (() => {
          const r = el.getBoundingClientRect();
          const pr = el.parentElement ? el.parentElement.getBoundingClientRect() : r;
          return pr.width > 0 ? Number(((r.right - pr.left) / pr.width).toFixed(2)) : null;
        })(),
      });
    }

    // 4) 输入区：用来确定"对话到哪结束"
    for (const el of Array.from(document.querySelectorAll('textarea, [contenteditable="true"]')).slice(0, 4)) {
      let node = el;
      const chain = [];
      for (let i = 0; i < 3 && node && node !== document.body; i++) {
        chain.push({ sig: sig(node), attrs: attrs(node), id: node.id || '' });
        node = node.parentElement;
      }
      out.inputArea.push({ sig: sig(el), placeholder: el.getAttribute('placeholder') || '', chain });
    }

    out.hints.push('role=log 数：' + document.querySelectorAll('[role="log"]').length);
    out.hints.push('aria-live 数：' + document.querySelectorAll('[aria-live]').length);
    out.hints.push('hashed-class 样本：' + (Array.from(document.querySelectorAll('div')).map((d) => cls(d)[0]).filter((c) => c && /^_[0-9a-f]{5,}/.test(c)).slice(0, 5).join(', ') || '无'));

    const json = JSON.stringify(out, null, 2);
    try {
      if (typeof copy === 'function') copy(json);
      out.__copied = true;
    } catch {
      /* 没有 copy() 就手动复制 */
    }
    console.log(json);
    console.log('%c已复制到剪贴板，直接粘回对话即可。', 'color:#0a0');
    return out;
  } catch (err) {
    console.error('[CCC probe] 出错：', err);
    return { error: String(err && err.stack ? err.stack : err) };
  }
})();
