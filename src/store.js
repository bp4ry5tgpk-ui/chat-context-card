// 唯一接触 chrome.storage 的模块。
// backend 可注入（见 test/helpers/memory-backend.js），因此 node 里能完整测存储语义：
// 读-改-写串行化、索引维护、配额与超大错误、跨标签页变更通知。

import {
  SCHEMA_VERSION,
  LIMITS,
  emptyConv,
  makePin,
  migrate,
  pruneConv,
  toIndexEntry,
  pruneIndex,
  addPin,
  removePin,
  setCardField,
  setStats,
  approxSize,
} from './core/schema.js';

export const KEYS = Object.freeze({
  meta: 'ccc:meta',
  index: 'ccc:index',
  ui: 'ccc:ui',
  lastCard: 'ccc:lastCard',
  conv: (id) => `ccc:conv:${id}`,
});

/** 单钉进卡片的长度档位：0 = 全文。 */
export const PIN_LIMITS = Object.freeze([300, 600, 1200, 0]);

const DEFAULT_UI = Object.freeze({
  open: false,
  width: 380,
  lastConvId: '',
  includeAppendix: true,
  pinLimit: 600,
});

export class StoreError extends Error {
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
export function chromeBackend(api = typeof chrome !== 'undefined' ? chrome : undefined) {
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

export function createStore(backend = null, options = {}) {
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
