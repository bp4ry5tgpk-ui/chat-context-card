// 测试用内存后端，实现与 chrome.storage.local 相同的四方法契约。
// 故意返回深拷贝：让"读到的对象被修改会不会影响存储"这类 bug 暴露出来。

export function createMemoryBackend({ failOnSet = null, initial = {} } = {}) {
  const data = new Map(Object.entries(initial).map(([k, v]) => [k, structuredClone(v)]));
  const listeners = new Set();
  const stats = { writes: 0, reads: 0 };

  const notify = (changes) => {
    for (const cb of listeners) {
      try {
        cb(structuredClone(changes), 'local');
      } catch {
        // 监听方异常不影响写入
      }
    }
  };

  const changed = (obj) => {
    const changes = {};
    for (const [key, value] of Object.entries(obj)) {
      changes[key] = { oldValue: data.get(key), newValue: structuredClone(value) };
    }
    return changes;
  };

  return {
    data,
    stats,
    async get(keys) {
      stats.reads++;
      const out = {};
      for (const key of keys) {
        if (data.has(key)) out[key] = structuredClone(data.get(key));
      }
      return out;
    },
    async set(obj) {
      stats.writes++;
      if (typeof failOnSet === 'function' && failOnSet(obj)) {
        throw new Error('QUOTA_BYTES quota exceeded');
      }
      const changes = changed(obj);
      for (const [key, value] of Object.entries(obj)) data.set(key, structuredClone(value));
      notify(changes);
    },
    async remove(keys) {
      stats.writes++;
      const changes = {};
      for (const key of keys) {
        if (data.has(key)) {
          changes[key] = { oldValue: data.get(key), newValue: undefined };
          data.delete(key);
        }
      }
      if (Object.keys(changes).length) notify(changes);
    },
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    /** 模拟"另一个标签页"写入：不经过本 store 的队列。 */
    externalSet(obj) {
      return this.set(obj);
    },
  };
}
