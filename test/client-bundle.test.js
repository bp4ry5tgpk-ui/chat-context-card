// 直接加载"真正会被装进 DSH 的那个 client.js"：用假的 window.__ModuleLoader__ 与 React，
// 验证它注册了哪些 slot、内联的 core 是否与 ESM 源逐函数一致。这是唯一能离线证明
// "构建产物没跑偏"的手段（浏览器里的实际渲染仍需人工验收）。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderCard as esmRenderCard, SECTIONS } from '../src/core/render.js';
import { computeStats as esmComputeStats } from '../src/core/estimate.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = readFileSync(join(root, 'dsh-plugin/client.js'), 'utf8');
const pkg = JSON.parse(readFileSync(join(root, 'dsh-plugin/package.json'), 'utf8'));

function loadBundle() {
  const registered = [];
  const window = {
    __ModuleLoader__: {
      load(definition) {
        registered.push(definition);
      },
    },
  };

  const run = new Function('window', source);
  run(window);

  assert.equal(registered.length, 1, 'client.js 应只注册一个模块');
  const definition = registered[0];
  assert.equal(definition.id, pkg.name, '客户端模块 id 必须等于包名');

  const React = { createElement: (type, props, ...children) => ({ type, props, children }) };
  const plugin = definition.factory((id) => {
    if (id === 'react') return React;
    throw new Error(`unexpected require: ${id}`);
  });
  return plugin;
}

test('bundle 能加载，并暴露期望的注入与注册面', () => {
  const plugin = loadBundle();
  assert.ok(Array.isArray(plugin.inject));
  assert.ok(plugin.inject.includes('slots'));
  assert.ok(plugin.inject.includes('sidebarRightTabs'));
  assert.equal(typeof plugin.apply, 'function');
});

test('apply 注册右栏 tab 与面板 slot（两段式）', () => {
  const plugin = loadBundle();
  const calls = [];
  const ctx = {
    effect(fn) {
      return fn();
    },
    slots: {
      inject(owner, callback) {
        calls.push(['inject', owner]);
        return callback();
      },
      register(options) {
        calls.push(['register', options.name, options.key]);
        return () => {};
      },
    },
    sidebarRightTabs: {
      register(definition) {
        calls.push(['tab', definition.id, definition.kind]);
        return () => {};
      },
    },
  };

  plugin.apply(ctx);

  const tab = calls.find((call) => call[0] === 'tab');
  assert.ok(tab, '应注册一个右栏 tab 类型');
  assert.equal(tab[1], '@local/chat-context-card/cards');
  assert.equal(tab[2], 'context-cards');

  const body = calls.find((call) => call[0] === 'register' && call[1] === 'sidebar.right.pane.tab');
  assert.ok(body, '应注册 sidebar.right.pane.tab 的 body');
  assert.equal(body[2], '@local/chat-context-card/cards', 'body 的 key 必须等于 tab 定义的 id');
  assert.ok(calls.some((call) => call[0] === 'inject' && call[1] === 'sidebar.right.pane.tab'));
});

test('内联 core 与 ESM 源一致：卡片渲染', () => {
  const plugin = loadBundle();
  const pins = [
    { id: 'p1', messageId: '11', msgKey: 'u:abcd1234', role: 'user', turnIndex: 0, text: '我们决定用 IndexedDB' },
    { id: 'p2', messageId: null, msgKey: 'a:1234abcd', role: 'assistant', turnIndex: 1, text: '好的。\n\n下一步：补单测' },
  ];
  const args = {
    convId: 'c1',
    title: '缓存层方案',
    card: { goal: '离线优先', decisions: 'IndexedDB', excluded: 'localStorage：配额不够', status: '', next: '补单测' },
    pins,
    pinLimit: 120,
  };
  assert.equal(plugin.__core.renderCard(args), esmRenderCard(args));
  assert.deepEqual(plugin.__core.SECTIONS, SECTIONS);
});

test('内联 core 与 ESM 源一致：字符统计与占比', () => {
  const plugin = loadBundle();
  const input = {
    messages: [{ text: '第一句' }, { text: 'second line' }, { text: '   ' }],
    pins: [{ id: 'a', msgKey: 'u:1', text: '第一句' }],
    cardText: '卡片内容',
  };
  assert.deepEqual(plugin.__core.computeStats(input), esmComputeStats(input));
  assert.equal(plugin.__core.pct(null), '—');
});

test('bundle 内的 store 能跑（localStorage 缺失时退到内存 backend）', async () => {
  const plugin = loadBundle();
  const store = plugin.__core.createStore(plugin.__core.createMemoryBackend());

  const pinned = await store.pin({ convId: 'c', text: '要钉的一句', role: 'user', messageId: '7' });
  assert.equal(pinned.added, true);
  assert.equal((await store.getConv('c')).pins.length, 1);

  const dup = await store.pin({ convId: 'c', text: '要钉的一句', role: 'user', messageId: '7' });
  assert.equal(dup.added, false);
  assert.equal(dup.reason, 'duplicate');
});
