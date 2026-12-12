# BRIEF · DSH 上下文卡片插件 v0.1

- 状态：**已安装 v0.2.0**（`@local/chat-context-card`，profile=`desktop`，`application: applied`）· M1/M2 已验证 · v0.2.0 新增「读取全部历史」应对会话分页 · 待验收 M3–M10
- 位置：`dsh-plugin/`
- 前身：Chrome 扩展方案已归档（见 `BRIEF.md`），`src/core` 与 `src/store.js` 原样复用
- 日期：2026-12-12

## 0. 一句话

把会话里钉住的消息，加上我手填的五段结论，合成一张结构化卡片，一键复制到新会话，省掉重述背景。

## 1. 范围（v0.1）

| # | 能力 | 判定 |
|---|---|---|
| T1 | 右栏面板列出本会话已渲染消息（用户 + 助手都能钉）；钉子按会话存 `localStorage` | 点「钉」变「已钉」；重载窗口、切会话后还在 |
| T2 | 五段手填（目标／已定决策／已排除（含理由）／当前状态／下一步）+ 可选原文附录 → 渲染 Markdown，导出 `.md`（保留复制）。**默认简版**：只五段、空段整段省略；勾选后为全版 | 简版约 300–400 字，全版约 3000 字；编辑 400ms 后自动落盘 |
| T3 | 「钉住约占对话 X%，卡片能省 Y%」，字符口径，标「估算，±25%」 | 统计条常显徽标；0 消息时不出现 NaN |

**不做**：自动摘要、调模型 API、跨设备同步、自动填入输入框、助手消息动作条按钮（留 v0.2）。

## 2. 落地形态（为什么不是浏览器扩展）

| 原方案 | DSH 方案 |
|---|---|
| content script + adapter 抓 DOM | `useConversation(s => s.views.get('chat'))` 读会话快照，**不碰 DOM** |
| 页面内自己画侧栏 | 官方右栏 tab 体系：`ctx.sidebarRightTabs.register` + `sidebar.right.pane.tab` 槽位 |
| `chrome.storage.local` | `localStorage`（`store.js` 的 backend 抽象，20 个存储测试原样复用） |
| manifest + loader + 动态 import | `package.json` 的 `dsh.bundle` / `dsh.client` + 单文件 `client.js` |

## 3. 关键约束（已实测）

1. **客户端模块不能 `require('./x.js')`**（同步 require 只查平台表 / 已注册 factory）。所以 `tools/build-client.mjs` 把 `src/core/*`、`src/store.js`、`dsh-plugin/src/*` 去 import/export 拼成单文件 `client.js`；测试用 ESM 源逐函数比对，防止拼错。
2. **消息只有会话快照这一条来源**：`ChatSnapshot.legacy.nodes`（`kind: user|assistant`、`messageId`、`blocks/content`）。流式中的消息可能没有 `messageId`，此时钉子按文本哈希识别。
3. **右栏 tab 两段式**：type（`id/kind/title/guide`）+ body 槽（`key` 必须等于 type 的 `id`）。
4. **desktop profile 没有 `dev:web` 监听**：改 `client.js` 后要重载窗口，HMR 只对运行中的 dev watcher 生效。

## 4. 文件

```
dsh-plugin\
├─ package.json          dsh.bundle.patch + dsh.client(platform/immediately/inject 三个包名)
├─ cordis.patch.yml      insert 一行 chat-context-card
├─ index.js              Host 半边：apply() 空实现（bundle 加载必需）
├─ client.js             ★ 生成物（45KB），不要手改
├─ icon.svg              locale/{zh,en}.json（meta.title/description）
└─ src\
   ├─ ui.js              React 面板：消息列表 + 钉开关 + 五段 + 统计 + 复制
   └─ local-backend.js   localStorage → store backend；内存兜底
tools\build-client.mjs   内联构建（去 import/export，40 行）
src\core\*               复用：keys/truncate/estimate/render/schema
src\store.js             复用：可注入 backend 的存储层
test\                    92 例（含 bundle 加载、注册面、内联 core 与 ESM 一致）
```

## 5. 构建与安装

```powershell
node tools/build-client.mjs                       # 生成 dsh-plugin/client.js
# 安装（Agent 用 plugin_manager install_bundle；人用 Plugins → Add plugin）
plugin_manager install_bundle <本仓库路径>/dsh-plugin
```

改完 `src/core` 或 `ui.js` 必须重新 build；只改 `package.json`/locale/icon 则重装即可。

## 6. 手动验收清单

| # | 步骤 | 期望 |
|---|---|---|
| M1 | 重载窗口（Ctrl+R）→ 右栏 guide 里找「上下文卡片」 | 出现卡片；点开是面板，不白屏 |
| M2 | 看面板消息数 | 等于本会话已渲染的消息数（>0） |
| M3 | 点几条「钉」 | 变「已钉」；统计条 `钉住 N 条 … X%` 变化 |
| M4 | 五段各填一句 → 点「导出文件」 | 默认得到简版（只有五段，~350 字）；勾「附上钉住原文」再导一次得到全版（含附录）；五段全空时自动带原文 |
| M5 | Ctrl+R 重载 | 钉子与手填内容都在（A3） |
| M6 | 切到另一个会话 | 面板换成新会话的钉子，不串台 |
| M7 | 新建会话，只粘卡片追问 | 模型能接上背景（A1'） |
| M8 | 切到 Trajectory 等非 Chat 视图 | 面板提示「Chat 视图未就绪」，不报错（A4'） |
| M9 | 隐私窗口/禁用 localStorage | 退到内存 backend，当页可用、重载丢（可接受） |
| M10 | 点「读取全部历史」 | 消息数从"已加载的几条"涨到全会话；Chat 视图也会一起加载更早的消息（共享窗口），滚动位置有锚定；统计条的「已加载 N 条」同步变大 |
| M11 | 搜索框输入关键词（试两个词、英文、中文） | 列表实时过滤并高亮命中；显示「匹配 N / M 条」；空格分词按 AND；「只看已钉」可叠加；命中在长消息中间时片段会显示命中附近而不是开头 90 字 |
| M12 | 点某行的「定位」 | Chat 平滑滚到那条消息（距顶 24px，与 Chat 自己的 Turn 跳转一致）；若该行已被虚拟列表卸载，会先 `loadThrough(seq)` 再重试；失败显示原因 |

## 7. 已知未验证项（装上才能确认）

- `ChatSnapshot.legacy.nodes` 的实际字段是否如源码所示（`messageId/blocks/content`）——若不符，面板会显示 0 条消息，需按真实快照调整取数。
- tab 定义的 `title()` / `guide[]` 形状是否被接受（来自 `sidebar-right` 源码，未运行时验证）。
- 右栏宽度下的排版（380px 左右）。

## 8. 下一步

1. 等你验收 M1–M10，按真实快照修取数；
2. 助手消息动作条「钉」按钮（`conversation.chat.assistant-actions`，props 只有 `messageId`，正文需反查）；
3. 「上次卡片」入口与「钉文插入光标」；
4. 详情文档 + 图标微调（`docs/DETAIL.md` 目前未写，Plugin Manager 会回退到 README）。

## 9. 已知的结构性限制：会话是分页的

Chat 只加载最近一页会话事件，`legacy.nodes` 因此只含"已加载窗口"。当前用「读取全部历史」按钮主动翻页（Session Controller 的 `session.loadOlder()` 循环到 `hasMore` 为 false）来补齐。

- 副作用：翻页扩的是**共享窗口**，Chat 视图会一起显示更早的消息（有滚动锚定，通常无感）。
- 更彻底的方案（未做）：Host 侧注册 session projection，从日志折叠出全部 `{messageId, role, text, seq}`，`wire.view` 推到客户端。好处是面板独立于分页、统计分母天然准确；代价是 Host 半边 + schema + 首次冷读 O(全日志)。

## 11. 外观（0.4.0 起）

- 样式全部走宿主主题 token（`--dsw-alias-label/bg/border-*`）并带 fallback，深浅色自动跟随；不使用字面颜色（除了主按钮的蓝色 `#1f6feb` 和命中高亮）。
- 组件级 `<style>` 元素随面板挂载，卸载即移除，不污染全局；类名统一 `ccc-` 前缀。
- 结构：标题 + 徽标 → 统计卡（占比 + 进度条 + 口径说明）→ 五段（各有 placeholder）→ 附录开关 → 操作行 → 搜索行 → 消息列表 → 页脚诊断。
- 已钉消息行有蓝色描边 + 淡底；消息预览三行截断、hover 有底色；搜索命中 `<mark>` 高亮；textarea 用 `field-sizing: content` 打字时自动长高。


Chat 没有公开的 "reveal message" API（Turn rail 的跳转是包内私有实现），所以「定位」按 Chat 自己的行锚点做，**只读查询 + 滚动，不改结构**：

| 事实 | 值 |
|---|---|
| 行锚点属性 | `data-chat-node-key`，格式 `${kind.length}:${kind}${id}` |
| 用户消息 | `13:input-message<messageId>`（key 里带 messageId，可精确定位） |
| 助手消息 | `14:assistant-step<turn>:<step>`（DOM 里没有 messageId，只能靠 turn/step） |
| 滚动容器 | `[data-conversation-scroll]`，偏移 24px（与 Chat 的 `scrollToTurn` 一致） |
| 行被虚拟列表卸载时 | 先 `session.loadThrough(seq)`，再每 60ms 重试，最多 10 次 |
| 无法定位的消息 | steering 等没有稳定 key 的节点，不显示「定位」按钮 |
