# BRIEF · 上下文卡片（DeepSeek Chat Context Card）

- 版本：v0.1（首个可验收版本）
- 状态：**已归档**（2026-12-12）——产品转向 DSH 插件，见 [BRIEF-DSH.md](BRIEF-DSH.md)；`src/core` 与 `src/store.js` 被继续复用，`adapter.js`/`loader.js`/manifest 不再维护
- 目录：`D:\deepseek\chat-context-card`
- 目标环境：Chrome / Edge ≥ 120，Manifest V3
- 唯一站点：`https://chat.deepseek.com/*`
- 日期：2026-12-12

---

## 0. 一句话

把一段长对话里"值得带走的几条"、加上我手写的结论，压成一张结构化卡片，一键复制到新对话，省掉重述背景。

## 1. 范围：v0.1 只做三件事

| # | 能力 | 判定标准 |
|---|---|---|
| T1 | 每条消息旁加「钉」按钮；钉子按会话分组存 `chrome.storage.local`，刷新后仍在 | 点一下变实心，再点取消；F5 后仍实心；开关浏览器仍在 |
| T2 | 侧栏把「钉住的消息 + 我手填的几行」合成结构化文本：目标／已定决策／已排除（含理由）／当前状态／下一步；可编辑、一键复制 | 五段齐全；编辑立即落盘；复制出的文本可直接粘进新对话；复制后留「上次卡片」入口，切到新对话仍能再取 |
| T3 | 显示「钉住内容约占对话 X%，粘进新对话能省 Y%」，字符估算，明确标「估算，±25%」 | 统计条常显 ±25% 徽标；hover 给出公式与样本口径；0 消息时不出现 NaN |

### 1.1 明确不做（v0.1 红线）

- ❌ 自动摘要 / 自动改写 / 自动给钉子归类
- ❌ 调用任何模型 API
- ❌ 跨设备同步、账号体系、云存储
- ❌ 多站点支持（不写 `*://*/*`，不做通用 DOM 适配）
- ❌ 自动填入输入框（只写剪贴板；输入框内容一律不碰）

### 1.2 由「不做」反推的产品决策（重要）

1. **不做语义分类**：五段里「已定决策／已排除／当前状态／下一步」由**我手填**；钉住的原文**只进卡片附录**，不做归段、不做压缩、不改写。这样卡片里每一句都可溯源——要么是我写的，要么是原文摘录。
2. **零网络请求**：全部逻辑本地。验收时可在 DevTools → Network 确认扩展不产生任何请求（MV3 也禁止远程代码，正好一致）。
3. **只复制、不注入**：`navigator.clipboard.writeText`，失败降级 `document.execCommand('copy')`。绝不写 DeepSeek 的 textarea / contenteditable。

## 2. 交互设计

### 2.1 钉住

- 鼠标悬停某条消息 → 该条右上角浮出「📌 钉」小按钮；已钉住的常显实心状态。
- 点击切换；侧栏「已钉」列表同步增删。
- 悬停才显示（不打扰阅读）；触屏/无 hover 场景下按钮常显（`@media (hover: none)`）。

### 2.2 侧栏

```
┌─ 上下文卡片 ────────────── 会话 3f9c…  ── ✕ ─┐
│ 钉住 5 条 · 4,120 / 18,300 字符 ≈ 23%        │
│ 卡片 1,240 字符 → 省 93%   [估算，±25%]      │
├──────────────────────────────────────────────┤
│ 目标            [textarea 3 行]              │
│ 已定决策        [textarea 4 行]              │
│ 已排除（含理由）[textarea 4 行]              │
│ 当前状态        [textarea 3 行]              │
│ 下一步          [textarea 3 行]              │
├──────────────────────────────────────────────┤
│ ☑ 附录含钉住原文（5 条，每条 ≤600 字）        │
│ 已钉：① #3 用户 …  ✕  ② #7 助手 …  ✕        │
├──────────────────────────────────────────────┤
│ [复制卡片]  [清空本会话钉子]                  │
└──────────────────────────────────────────────┘
```

- 打开：右下角 FAB，或 `Alt+Shift+C`，或点工具栏图标；关闭：✕ / Esc。开关状态与宽度记忆到 `storage`。
- 宽度可拖（320–640px），双击复位 380px。
- Shadow DOM 承载全部 UI，避免与站点 CSS 互相污染（站点 CSS 重置/类名哈希不会打穿我们）。
- 所有快捷键统一 `Alt+Shift+` 前缀，避免抢 DeepSeek 的 Enter/Ctrl+Enter。
- **钉文插入光标**：钉子列表每条右侧一个「插入」，把该条原文搬到当前聚焦段落的插入点（指我们侧栏的 textarea，绝不碰站点输入框；纯搬运，不生成、不改写任何内容）——省掉"去附录选中 → 复制 → 切回 textarea → 粘贴"四步。
- **上次卡片**：点「复制」时顺手把卡片存成 `ccc:lastCard`；当前会话没有任何内容时，面板顶部显示一行「上次卡片 · 来自 3f9c… · 复制」，解决"忘了先复制就切到新对话"的断点。

### 2.3 降级路径（对应验收 A4）

找不到消息列表时（改版、非对话页、SPA 半渲染）：

1. 不注入任何钉按钮，不抛错，不白屏；控制台只留一条 `[CCC] adapter: no messages`。
2. 侧栏顶部出现提示条：「未识别到消息列表 → 用下方按钮钉住选中文本」。
3. 「钉住选中文本」读取 `window.getSelection()`；选中为空 → 轻提示「先选中一段文字」，不抛错。
4. 选择模式下的钉子标 `source: "selection"`，无 msgKey，不参与重新定位，但**照常进卡片、照常保存**。

## 3. 数据与存储

### 3.1 存储键（`chrome.storage.local`）

| Key | 内容 | 说明 |
|---|---|---|
| `ccc:meta` | `{ schema: 1, installedAt, extVersion }` | 版本与迁移锚点 |
| `ccc:conv:<convId>` | `ConvRecord` | **每会话一个 key**，写入互不覆盖 |
| `ccc:index` | `[{ id, title, updatedAt, pins, chars }]` | 最近 50 条，LRU 裁剪 |
| `ccc:lastCard` | `{ convId, title, text, savedAt }` | 「上次卡片」快照，跨会话可取 |
| `ccc:ui` | `{ open, width, lastConvId, includeAppendix, pinLimit }` | UI 状态 |

`convId` 取 URL `/a/chat/s/<uuid>` 中的 uuid；新对话（路径 `/`）先落 `draft-<nonce>`，URL 变成真 uuid 时**迁移**（DeepSeek 是 SPA，首条消息后 `pushState`，不刷新页面）。**注意**：content script 在 isolated world，补丁 `history.pushState` 拦不到页面的调用——URL 变化靠 `popstate` + `MutationObserver` + 500ms 轮询兜底。

### 3.2 ConvRecord

```js
{
  id: "3f9c...",
  url: "https://chat.deepseek.com/a/chat/s/3f9c...",
  title: "（取页面标题，取不到则留空）",
  createdAt, updatedAt,
  pins: [{
    id: "p_lx8f2a",            // 本地生成
    messageId: "12345",        // data-virtual-list-item-key，跨刷新稳定；选区钉为 null
    msgKey: "u:9f3a1c7b",      // role + ':' + 归一化文本哈希，messageId 缺失时的退路
    source: "message" | "selection",
    role: "user" | "assistant" | "unknown",
    turnIndex: 3,              // 仅用于展示「#3」，不参与匹配
    text: "原文（≤4000 字符）",
    truncated: false,
    pinnedAt: 1734...
  }],
  card: { goal: "", decisions: "", excluded: "", status: "", next: "" },
  stats: { convChars: 18300, msgCount: 68, computedAt: ... }  // 缓存，仅用于展示
}
```

上限（防配额炸）：每会话 200 钉、单钉 4000 字符、卡片单字段 8000 字符、单会话记录 ≤ 1MB；超限给可见提示而不是静默丢。

### 3.3 重新定位（A3 的核心机制）

1. 刷新后 adapter 扫描候选消息 → 逐条算 `messageId`（`data-virtual-list-item-key`）与 `msgKey`。
2. 先按 `messageId` 精确命中 → 绑定 DOM 节点，按钮置实心；没有再按 `msgKey` 哈希匹配。
3. 未命中 → 标 `orphan`：侧栏灰显「原文未在当前对话中定位」，钉子**不删**，仍可复制、仍进卡片。
4. 同文重复（哈希撞车）→ 按 `turnIndex` 就近取未占用的那条；仍不确定就留 orphan（宁可灰显，不可钉错）。
5. 用户编辑过历史消息导致哈希变化 → orphan + 侧栏提示「重新钉一条」。

### 3.4 可替换存储接口

```js
// src/store.js —— 唯一接触 chrome.storage 的文件；不 import DOM
export function createStore(backend) {...}          // 纯注入，node 里可直接跑
export function chromeBackend() {...}              // 内部 typeof chrome 守卫
// backend 契约：{ get(keys) => Promise<obj>, set(obj) => Promise<void>,
//                 remove(keys) => Promise<void>, onChange(cb) => unsubscribe }
```

- 业务只依赖 `backend` 的四个方法；测试用 `test/helpers/memory-backend.js` 内存实现。
- 导入 `src/store.js` 在 node 下**不得**触碰 `chrome`（工厂函数才触碰），由单测 T5 用源码扫描守住。

## 4. 核心算法（纯函数，`src/core/`）

### 4.1 文本归一化与计数

- `normalizeText`：NFC → 去零宽字符 → `\r\n→\n` → 行尾空格、连续 ≥3 空行压成 2 → trim。
- `countChars` = `[...normalizeText(s)].length`（按码点，emoji 算 1，不按 UTF-16 长度）。
- 统计**只覆盖 DOM 中当前已渲染的消息**：长对话虚拟滚动会漏掉未渲染部分 → 分母被低估，UI 必须同时显示「统计 N 条已渲染消息」的口径说明。

### 4.2 三个数

```
convChars = Σ countChars(每条已渲染消息正文)
pinChars  = Σ countChars(每颗钉子文本)        // 按 msgKey 去重
cardChars = countChars(渲染出的卡片全文)

pinShare  = convChars > 0 ? pinChars / convChars : null     // 「钉住内容约占对话 X%」
saveShare = convChars > 0 ? clamp01(1 - cardChars / convChars) : null  // 「能省 Y%」
```

- 明确 X 是「钉子占整段对话」；Y 是「用卡片替代整段对话后省下的比例」。两者口径不同，避免用一个数字冒充两件事。
- 分母为 0 / 无消息 → 显示 `—`，`null` 一路传到 UI，不出现 `NaN`、`Infinity`。
- 展示：整数百分比 + 绝对字符数并列（`≈23%（4,120 / 18,300 字符）`），失真时以字符数为准。

### 4.3 「估算，±25%」怎么说清楚

- 徽标常显在统计条右侧；hover 显示：
  > 按字符数估算，非 tokenizer 实测。中文≈1 字/token、英文≈4 字符/token、代码与数字更碎，整体偏差约 ±25%；分母只含当前已渲染的 N 条消息。
- `estimateTokens(text)` 仅在 tooltip / 调试面板出现（v0.1 不把它当主指标）：`cjk×1.0 + latin/4 + digits/3 + other×0.5`，同样标 ±25%。

### 4.4 截断（`core/truncate.js`）

- `truncateSmart(text, max)`：默认保头 70% / 保尾 30%，在段落或句子边界切；不切断代理对；围栏代码块尽量整块保留并补 ``` 收尾；返回 `{ text, truncated, originalLength }`。
- 幂等：`truncateSmart(truncateSmart(x, n).text, n)` 结果不变（有单测）。
- 默认值：单钉 600 字（进卡片时，侧栏可切 300 / 600 / 1200 / 全文），存储 4000 字。
- 固定 600 会把"最该带走的那句"切掉，所以长度必须是可见、可调的控件，而不是藏在常量里。

### 4.5 卡片模板（`core/render.js`，纯字符串）

```markdown
# 上下文卡片 · {title 或 会话前 8 位}

## 目标
{goal 或 （未填写）}

## 已定决策
{decisions 或 （未填写）}

## 已排除（含理由）
{excluded 或 （未填写）}

## 当前状态
{status 或 （未填写）}

## 下一步
{next 或 （未填写）}

---
## 附：钉住的原文（{n} 条，按时间）
- [用户 · #3] …
- [助手 · #7] …
```

- 空段保留标题 + `（未填写）`：结构稳定，粘到新对话里模型能看出"这段是空的"，而不是以为漏了。
- 附录可关（默认开）；关掉后卡片只剩五段。
- 卡片**不含**百分比统计（避免把噪声粘进新对话）；统计只活在侧栏。
- 五段全空且无钉子 → 卡片为空 → 复制按钮禁用 + 提示「至少填一段或钉一条」。
- 渲染一律用 `textContent`，绝不 `innerHTML` 拼接用户文本（M15 验证）。

## 5. 架构

```
页面 (chat.deepseek.com)
  └─ loader.js  (classic, ~15 行)
       └─ dynamic import(chrome.runtime.getURL('src/content.js'))
            ├─ adapter.js   ← 唯一允许碰 DOM 选择器的文件（含 fallback + 诊断）
            ├─ ui/*         ← 只消费 adapter 的抽象结果，不写选择器
            ├─ store.js     ← 唯一允许碰 chrome.storage 的文件
            └─ core/*       ← 纯函数：schema / render / estimate / truncate / keys
```

### 5.1 MV3 + 原生 ESM 的加载策略（有坑，先说清）

- MV3 的 `content_scripts` **不支持** ES module（`type: "module"` 不合法），所以用一个 classic 的 `loader.js` 做引导，再用**动态 `import()`** 加载 ESM 应用；`import()` 的目标必须在 `web_accessible_resources` 里。
- 这是 Chrome/Edge 120+ 的可用路径（CRXJS 等开发态同款）。**风险**：若个别版本禁用 content script 内的动态 import，则启用 Plan B —— 应用改为 MAIN world 的 `<script type="module">` 注入，`chrome.storage` 通过 `window.postMessage` 桥接回 isolated world。Plan B 只在 loader 报错时启用，代价是多一个桥接文件（约 60 行）。
- 无 bundler、无构建步骤：改完文件 → `chrome://extensions` 点「重新加载」即可；`core/*` 直接 `node --test`。

### 5.2 adapter 的 fallback 链（唯一的脆弱点，隔离在此）

**2026-12-12 实测**（拉线上 `main.js` 1.69MB / `main.css` 372KB 静态分析，未登录也能做）：

| 事实 | 证据 |
|---|---|
| 消息行属性是 `data-virtual-list-item-key`（**不是** `data-message-id`） | 应用自己用 `querySelector('[data-virtual-list-item-key="<messageId>"]')` 定位消息 |
| 助手正文 `.ds-assistant-message-main-content`，其内为 `.ds-markdown` | JSX `className:"ds-assistant-message-main-content"`、`"ds-markdown"` |
| 思考过程 `.ds-think-content`（钉住时要剔除） | CSS `.ds-think-content .ds-markdown{...}` |
| 列表是**虚拟列表** `.ds-virtual-list`（`overflow-y:auto`） | 离屏消息会卸载；无 `role="log"`、无 `data-message-id` |
| 没有 source map | 所以只能靠类名/属性名，不能读源码 |

| 层 | 依据 | 示例 | 置信度 |
|---|---|---|---|
| S1 | 稳定属性 | `[data-virtual-list-item-key]` + `.ds-assistant-message-main-content` | 高（实测） |
| S2 | 语义 class | 只有 `.ds-markdown` 时按 markdown 判助手；容器 `[class*="virtual-list"]` | 中 |
| S3 | 结构 | 无行属性时，从助手正文上溯 3 层当行（只认得助手，标记 `structural` 降级） | 低 |
| S4 | 交替配对 | 暂不启用（容易钉错，宁缺勿错） | — |
| S5 | 用户兜底 | 选中文本 → 钉 | 确定可用 |

**身份策略**：钉子优先存 `messageId`（来自 `data-virtual-list-item-key`，跨刷新稳定、可区分"同一句话说了两次"），`msgKey`（角色+文本哈希）作为它缺失时的退路。

**注入约束（虚拟列表带来的）**：列表会量每行高度来算滚动，按钮**不能改变行高** → 用 `position:absolute` 挂在行内，必要时给行补 `position:relative`（不改盒尺寸），而不是插一个占位的 inline 元素。

- 逐层尝试，任一层能产出 ≥1 条「有正文的候选消息」即采用，并记录 `layer` 供诊断。
- 类名是哈希的（如 `_9663006`），会随发版变 → **绝不硬编码哈希类名**，只做子串/结构匹配。
- 抽取正文用 `innerText`（保留换行/代码缩进），失败退回 `textContent`；跳过按钮、隐藏元素、我们自己的 UI（`[data-ccc]`）。
- 注入点：按钮追加到消息行的**末尾**（绝不进正文容器），带 `data-ccc="pin"`。
- **静默窗口**：流式生成时 React 每个 token 都重渲染，此时插按钮会被反复清掉、甚至触发 `removeChild` 异常。做法是等消息区 DOM 安静 400ms 后再注入；`MutationObserver`（150ms 防抖，只处理新增子树）幂等补回，`el.dataset.cccBound` 去重，全部包 try/catch。
- 不上 overlay 悬浮层：它有自己的坐标漂移问题（滚动/流式时按钮位置滞后）。真机验证确实丢按钮再切，adapter 接口不变。
- **我没法看到登录后的真实 DOM**（无账号态）。所以实现阶段第 2 步先给你一条诊断命令，粘到 DevTools Console 跑一次，把输出贴回来，我据此把 S2/S3 的真实特征补准。adapter 设计成"改一处即可"，其余代码不感知。

### 5.3 文件清单

```
D:\deepseek\chat-context-card\
├─ manifest.json              MV3 清单（权限最小集）
├─ BRIEF.md                   本文件
├─ README.md                  安装/使用/排障/开发命令
├─ package.json               {"type":"module"} + test 脚本（不是 bundler）
├─ .gitignore
├─ icons\                     16/32/48/128 PNG（脚本生成占位图）
├─ src\
│  ├─ loader.js               classic 引导：dynamic import + 失败提示
│  ├─ content.js              入口：装配 adapter/ui/store，MutationObserver，错误边界
│  ├─ adapter.js              ★ 唯一 DOM 选择器层：消息枚举、正文抽取、convId、选区
│  ├─ store.js                ★ 唯一 chrome.storage 层：可注入 backend + 迁移
│  └─ ui\
│     ├─ sidebar.js           Shadow DOM 侧栏：五段编辑、统计、复制、钉列表
│     ├─ pin-button.js        钉按钮注入与状态同步
│     └─ styles.js            侧栏样式字符串（shadow 内联，免外部 CSS）
│  ├─ core\                   ★ 纯函数，禁 DOM / 禁 chrome，node --test 直测
│  │  ├─ keys.js              convId 解析、msgKey、fnv1a、normalizeText
│  │  ├─ schema.js            emptyConv、validate、migrate(v0→v1)、prune、上限
│  │  ├─ estimate.js          countChars、pinShare、saveShare、estimateTokens
│  │  ├─ truncate.js          truncateSmart（保头尾/代码围栏/代理对）
│  │  └─ render.js            卡片结构化文本渲染（纯字符串）
│  └─ background.js           module service worker：安装/升级时建 schema、清孤儿
├─ tools\
│  └─ probe.js               只读 DOM 探针：贴进 DevTools Console，输出真实选择器特征
└─ test\
   ├─ keys.test.js            T6：convId / msgKey / 归一化
   ├─ estimate.test.js        T1、T2：五组样本 + 占比边界
   ├─ truncate.test.js        T3：边界 / emoji / 代码围栏 / 幂等
   ├─ render.test.js          T4：五段结构 / 附录 / 转义
   ├─ schema.test.js          T5（schema 部分）：迁移 / 上限 / 校验
   ├─ store.test.js           T5（存储部分）：串行化 / 配额 / 跨标签页 / 迁移落盘
   ├─ redline.test.js         T7、T8：红线扫描 + 全模块 import
   ├─ helpers\memory-backend.js  内存 backend（深拷贝，故意暴露引用泄漏）
   └─ fixtures\               zh.txt / en.txt / mix.txt / code.txt / long.txt（10,893 字）
```

（`★` = 三个"单点改动"文件：选择器只改 adapter、存储只改 store、算法只改 core。）

### 5.4 manifest 关键点

```jsonc
{
  "manifest_version": 3,
  "permissions": ["storage", "clipboardWrite"],   // 不加 tabs / scripting / activeTab
  "host_permissions": ["https://chat.deepseek.com/*"],
  "content_scripts": [{ "matches": ["https://chat.deepseek.com/*"],
                        "js": ["src/loader.js"], "run_at": "document_idle" }],
  "web_accessible_resources": [{ "resources": ["src/*", "src/**/*"],
                                 "matches": ["https://chat.deepseek.com/*"] }],
  "background": { "service_worker": "src/background.js", "type": "module" },
  "action": { "default_title": "上下文卡片" }
}
```

## 6. 测试

### 6.1 自动（`node --test test/`，离线，无需浏览器）

> 沙箱/受限环境里 `node --test` 会因 spawn 子进程被拒（EPERM），改用单进程：`node --test --test-isolation=none "test/*.test.js"`（已写进 `package.json` 的 `test:flat`）。

| # | 用例 | 断言要点 |
|---|---|---|
| T1 | 五组 fixture（纯中文/纯英文/中英混/代码/超长）跑 `countChars`+`estimateTokens` | 结果稳定、纯中文 token≈字数、纯英文 chars/4 量级、无异常 |
| T2 | 占比：空对话 / 1 条消息 / 全钉 / 未钉 | `null` 而非 `NaN`；`saveShare` clamp 到 [0,1] |
| T3 | `truncateSmart` | 边界长度、emoji 不被切半、代码围栏闭合、幂等 |
| T4 | `renderCard` | 五段齐全；空段 `（未填写）`；附录开关；含 `</textarea>` 也原样输出 |
| T5 | `schema` + `store`（内存 backend） | 增删改查、按会话隔离、200 上限、v0→v1 迁移、导入 store 不触碰 `chrome` |
| T6 | `keys` | convId 解析（含 draft 迁移）、msgKey 同文同键、normalizeText 幂等 |
| T7 | 红线扫描 | `core/*.js` 源码不含 `document.`/`window.`/`chrome.`；`adapter.js` 是唯一含选择器的文件 |
| T8 | smoke | `import` 每个 src 模块不抛错（无 chrome / 无 document 环境） |

### 6.2 手动测试清单

| # | 步骤 | 期望 | 对应 |
|---|---|---|---|
| M1 | `chrome://extensions` → 开发者模式 → 加载已解压 → 选目录 | 无报错；图标出现；Console 只出现一条 `[CCC] v0.1.0 ready` | — |
| M2 | 打开一条真实 ≥20 轮对话，钉 5 条（3 用户 + 2 助手） | 按钮置实心；侧栏「已钉」5 条；计数正确 | A1 |
| M3 | 侧栏填五段 → 复制 → 新开对话粘贴 | 五段结构完整、原文附录在、无 HTML 标签泄漏 | A1 |
| M4 | 只发这张卡片追问「上一轮我们定的方案是什么」 | 模型能答出，无需重述背景 | A1 |
| M5 | F5 刷新 | 5 颗钉子仍实心；侧栏仍在；手填内容仍在 | A3 |
| M6 | 切到另一个会话再切回（SPA，不刷新） | 钉子随会话切换，不串会话 | A3 |
| M7 | 新建对话（URL 还是 `/`）钉 2 条 → 发消息拿到真 URL | 钉子迁移到新 convId，不丢 | — |
| M8 | DevTools 删掉消息容器的可疑 class（模拟改版） | 不白屏、不抛错；出现「未识别 → 钉选中文本」；仍能钉 | A4 |
| M9 | 在首页（无消息列表）打开侧栏 | 同上降级，无异常 | A4 |
| M10 | 选中一段正文 → 「钉住选中文本」；再试不选中直接点 | 前者成功；后者轻提示「先选中一段文字」，不抛错 | A4 |
| M11 | 钉一个含代码块/表格的消息 | 复制结果里换行与缩进保留；围栏代码块完整 | — |
| M12 | 钉 200 条后再钉第 201 条 | 明确提示"已达上限"，不静默失败 | — |
| M13 | 同一会话开两个标签，一边钉一边看另一边 | 另一侧 1s 内同步（`storage.onChanged`） | — |
| M14 | 钉一条含 `<script>`、`</textarea>`、`#` 标题的文本 | UI 不被破坏；复制文本原样 | 安全 |
| M15 | 关闭侧栏重开 / 重启浏览器 | 开合状态、宽度、手填内容、钉子全保留 | A3 |
| M16 | 断网 / 断代理后重复 M2–M5 | 功能不受影响（零网络依赖） | 红线 |

### 6.3 验收对照

| 验收 | 由谁证明 | 判据 |
|---|---|---|
| A1 钉 5 条 → 卡片 → 新对话能替代重述 | M2+M3+M4（手动，真实 ≥20 轮） | 新对话里**只贴卡片、不补任何说明**，模型正确回答旧背景问题；答不出先怀疑五段写得太概括，而不是工具坏了 |
| A2 core 单测全绿（五组样本） | T1–T4、T7（自动） | `node --test` 0 fail；五组 fixture 全覆盖 |
| A3 刷新后钉子仍在 | M5、M6、M15 | 实心状态 + 侧栏列表 + 手填内容全部还原 |
| A4 找不到消息 → 降级「选中文本 → 钉」 | M8、M9、M10（手动）+ T8（自动） | 无未捕获异常、无白屏、仍能钉住选中文本 |

## 7. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| DeepSeek 类名哈希化、改版频繁 | 钉按钮消失 | 只做语义/结构匹配；四层 fallback；S5 兜底；诊断命令一键出结果 |
| 登录态 DOM 我看不到 | 首版选择器可能不准 | 实现第 2 步给 `__CCC_DEBUG__.dump()`，你贴回输出后我校准 |
| 虚拟滚动 | 分母低估、比例偏大 | UI 明示「统计 N 条已渲染」；不缓存跨会话统计 |
| React 重渲染移除注入按钮 | 按钮闪没 | MutationObserver 防抖 + `data-ccc-bound` 幂等补回 |
| 改页面 DOM 引发站点异常 | 站点功能受损 | 只 append 自有节点、只读不写站点节点；异常全部 try/catch 兜住 |
| `storage.local` 配额（约 10MB） | 写入失败 | 上限 + 配额错误捕获 + 可见提示；不做无限增长 |
| MV3 SW 随时休眠 | 逻辑丢失 | SW 只做安装/升级迁移，不依赖常驻 |
| 剪贴板需用户手势 | 复制失败 | 点击即调用；失败降级 execCommand；再失败显示可全选文本 |
| content script 动态 import 兼容性 | 扩展不启动 | Plan B（MAIN world module + postMessage 桥），已留接口 |

## 8. 里程碑

| 阶段 | 产出 | 可验证 |
|---|---|---|
| M0 | 本 BRIEF | 你确认 |
| M1 | `core/*` + 五组 fixture + T1–T4、T6、T7、T8 | ✅ 已完成（57 通过 / 0 失败 / 1 跳过） |
| M2 | `store.js` + 内存 backend + T5 | ✅ 已完成（累计 78 例 / 77 通过 / 1 跳过） |
| M3 | `loader.js` + `adapter.js` + 钉按钮 + 诊断命令 | A3、A4 |
| M4 | 侧栏（Shadow DOM）+ 统计 + 复制 + 编辑落盘 | A1 |
| M5 | 真机校准选择器 + 跑 M1–M16 + README | 全部 |

## 9. 已拍板（2026-12-12）

| # | 问题 | 结论 |
|---|---|---|
| Q1 | 钉住的原文进卡片：附录式 vs 手动指派到某段 | **附录式**（不归类；指派留到 v0.2） |
| Q2 | 统计分母：只算已渲染 vs 先滚到底 | **只算已渲染 + 明示口径**，另给「滚到底重算」按钮 |
| Q3 | 卡片是否含会话元信息 | **仅标题行**，时间戳默认关 |
| Q4 | 两个小加法 | **都加**：上次卡片入口 + 钉文插入光标 |

其余默认值：中文 UI、右侧 380px、每钉进卡片截断 600 字（可切 300/1200/全文）、每会话 200 钉、附录默认开、`Alt+Shift+C` 开合、只做 Chrome/Edge。

---

**下一步**：你回一句「按默认开工」（或指出要改的点）→ 我从 M1（core + 单测）开始，先交可 `node --test` 全绿的纯函数层，再往上接 UI。
