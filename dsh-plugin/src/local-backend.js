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
export function createLocalBackend(storage, { windowRef = null } = {}) {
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
export function createMemoryBackend(initial = {}) {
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
