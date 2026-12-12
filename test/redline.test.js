// 红线测试：架构约束靠它守住，而不是靠自觉。
// 1) core/* 必须是纯函数（无 DOM、无扩展 API、无网络）
// 2) core/* 只做相对导入
// 3) 选择器只允许出现在 adapter.js
// 4) 所有模块能在没有 chrome / document 的 node 里被 import

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { SECTIONS } from '../src/core/render.js';
import { CARD_KEYS } from '../src/core/schema.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const srcDir = join(root, 'src');
const coreDir = join(srcDir, 'core');

const listJs = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((f) => String(f))
    .filter((f) => f.endsWith('.js'))
    .map((f) => join(dir, f));

const base = (file) => file.split(/[\\/]/).pop();

const stripComments = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/gm, '$1');

test('core 是纯函数：不碰 DOM / 扩展 API / 网络', () => {
  const files = listJs(coreDir);
  assert.ok(files.length >= 5, `core 文件数 ${files.length}`);
  const forbidden =
    /\b(document|window|chrome|localStorage|sessionStorage|XMLHttpRequest|fetch|querySelector|getElementById|MutationObserver|navigator)\b/;
  for (const file of files) {
    const code = stripComments(readFileSync(file, 'utf8'));
    assert.doesNotMatch(code, forbidden, `${base(file)} 出现了环境依赖`);
  }
});

test('core 只做相对导入', () => {
  for (const file of listJs(coreDir)) {
    const code = readFileSync(file, 'utf8');
    for (const m of code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      assert.ok(m[1].startsWith('./'), `${base(file)} 引入了非相对路径 ${m[1]}`);
    }
  }
});

test('渲染段与 schema 字段一一对应', () => {
  assert.deepEqual(SECTIONS.map((s) => s.key), [...CARD_KEYS]);
});

test('所有模块可在无 chrome / 无 document 的环境 import', async () => {
  const entries = new Set(['loader.js', 'content.js', 'background.js']);
  const files = listJs(srcDir).filter((f) => !entries.has(base(f)));
  assert.ok(files.length > 0);
  for (const file of files) {
    const mod = await import(pathToFileURL(file).href);
    assert.ok(mod && typeof mod === 'object', `${base(file)} 无导出`);
    assert.ok(Object.keys(mod).length > 0, `${base(file)} 没有任何导出`);
  }
});

test(
  '选择器只在 adapter.js',
  { skip: !existsSync(join(srcDir, 'adapter.js')) },
  () => {
    for (const file of listJs(srcDir).filter((f) => base(f) !== 'adapter.js')) {
      const code = stripComments(readFileSync(file, 'utf8'));
      assert.doesNotMatch(code, /querySelector|getElementsBy|getElementById|closest\(/, `${base(file)} 私自写了选择器`);
    }
  },
);
