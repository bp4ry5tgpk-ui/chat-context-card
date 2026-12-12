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
export function truncateSmart(text, max) {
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
