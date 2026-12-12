# 上下文卡片（Context card）

> 给 DeepSeek Harness 用的右栏插件：把长会话里值得带走的几条消息钉住，加上你自己写的五段结论，压成一张卡片——导出成 `.md` 或直接复制，粘到新会话里不用再重述背景。

**English** · A right-sidebar plugin for DeepSeek Harness. Pin the messages worth carrying from a long session, write five short sections yourself, and get one structured card to export or copy into a new session — no re-explaining the background.

![上下文卡片面板：钉住 2 条消息，五段里已填了前三段](docs/screenshot.png)

## 它解决什么

DSH 的会话彼此独立。你在一个会话里聊了三十轮，把方案、约束、踩过的坑都磨清楚了；开个新会话做其中一件小事时，它对此一无所知。

常见做法各有代价：重讲一遍会漏掉"为什么排除 A 方案"；复制整段聊天记录又长又杂；在旧会话里继续则越拖越乱。

这个插件走第四条路：

- **只带挑中的原文**——你钉住的那几条消息进卡片附录，一字不改（超过 600 字截断），可溯源；
- **只带你写的结论**——目标、已定决策、已排除（含理由）、当前状态、下一步，五段由你写；
- **默认不生成任何内容**——不调模型、不做摘要，卡片里每句话要么是原话，要么是你写的判断。

结果是一张通常只有几百字、却能替掉几千字背景交代的卡片。

## 功能

| 能力 | 说明 |
|---|---|
| 钉住消息 | 面板列出会话消息（你和 AI 的都能钉），状态存浏览器本地，按会话隔离 |
| 五段结论 | 目标／已定决策／已排除（含理由）／当前状态／下一步，输入即存 |
| 占比估算 | 「钉住内容约占对话 X%」「卡片能省 Y%」，字符口径，标注 ±25%，分母只含已加载消息 |
| 导出 / 复制 | 导出 Markdown 文件（优先另存为对话框，可存进 workspace）或直接写剪贴板 |
| 简版 / 全版 | 默认简版：只五段、空段省略（约 350 字）；勾选后带上钉住原文（约 3000 字） |
| 搜索 | 空格分词、全部命中才算，命中词高亮，片段从命中处截 |
| 定位 | 点「定位」滚到聊天里对应的那条消息（虚拟列表卸载了会先加载再滚） |
| 读取全部历史 | 会话是分页加载的；一键把更早的历史翻进来再搜/钉 |

## 兼容性

- 需要 DeepSeek Harness（桌面版或 Web 均可，插件按 `profile=desktop` 开发与验证）；
- 依赖 DSH 当前提供的右栏 tab 体系（`sidebarRightTabs` / `sidebar.right.pane.tab`）与会话快照（`useConversation`），更早的版本可能没有这些接口；
- 安装或更新后必须**重启 DSH**，客户端模块才会重新加载。

## 安装

需要 DeepSeek Harness（桌面版或 Web，`profile=desktop` 已验证）。

1. 把仓库放到本地任意目录（`git clone` 或下载 ZIP 解压）；
2. 打开 DSH → **Plugins** → **Add plugin** → 选择 `dsh-plugin` 目录；
3. **重启 DSH**（客户端模块要重启才会加载）；
4. 右栏 guide 里出现「上下文卡片」，点开即用。

> 为什么必须重启：DSH 对已安装插件在启动时加载客户端模块，热更只对开发态 watcher 生效。

## 使用

1. **钉几条**：在面板下半部分找到关键消息，点「钉」。建议 3–7 条：核心约束、拍板瞬间、被否掉的方案及理由、最新状态。
2. **写五段**（可以只写一两段）：
   - 目标：一句话，这次要解决什么、什么算成功；
   - 已定决策：已经不能再翻案的选择；
   - 已排除（含理由）：否掉了什么、为什么——用来防止新会话里又被提一遍；
   - 当前状态：做到哪、卡在哪；
   - 下一步：1–3 件事，按顺序。
3. **导出或复制**：默认简版（只五段）。需要原文佐证时勾「附上钉住原文」。
4. **粘到新会话**：第一条消息发它，然后直接说「接着做 X」。

把卡片存进 workspace 后，新会话里也可以直接 `@cards/xxx.md` 让 agent 自己读，比粘贴更省手。

## 设计取舍

- **不做自动摘要**：五段是你写的。自动生成的结论错了，你很难发现；这是有意的限制，不是没做完。
- **字符而不是 token**：插件不接 tokenizer，所有比例标注「估算，±25%」，分母只含已加载消息，宁可按低算。
- **本地存储**：钉子和卡片存在浏览器 `localStorage`（`ccc:conv:<sessionId>` 等键），不联网、不同步；隐私模式下退化为内存，当页可用。
- **只读宿主**：唯一碰宿主 DOM 的地方是「定位」——按 Chat 自己的行锚点 `data-chat-node-key` 做只读查询再滚动，不改结构。

## 已知限制

- **会话分页**：Chat 只加载最近一页事件，面板默认也只看得到这些；点「读取全部历史」会往前翻页（共享窗口，Chat 也会一起加载更早的消息）。
- **助手消息的定位**依赖 `turn:step` 锚点（DOM 里没有 messageId），Chat 若改 key 规则会失效，此时会提示"没找到"，不会乱滚。
- **steering 消息**（对话中插话）没有稳定锚点，不显示「定位」。
- 未做跨设备同步、未做多站点、未做卡片导入。

## 常见问题

**右栏没有「上下文卡片」？**
先重启 DSH；再看 Plugins 里这一行是否启用；仍在的话，点右栏 tab 条的 `+` 打开 guide，卡片在 guide 里。

**面板显示 0 条消息？**
确认当前视图是 Chat（不是 Trajectory）；空白会话本来就没有消息。

**只看到最近几条消息？**
会话是分页加载的，点「读取全部历史」把更早的翻进来。

**点「导出文件」没有弹另存为？**
部分 Electron 版本不支持 File System Access API，会自动退化成下载到系统默认下载目录。

**点「定位」没反应？**
那条消息可能已被虚拟列表卸载（会先尝试加载再重试），或 Chat 改了行锚点规则；失败时面板会给出原因，不会乱滚。

**数据存在哪？会不会上传？**
浏览器 `localStorage`，键前缀 `ccc:`（每个会话一个键）。插件不发起任何网络请求；清站点数据会丢钉子。

## 开发

```powershell
# 单元测试（core 纯函数 + 存储 + 真实 client.js 的加载与注册）
node --test test/

# 修改 src/core 或 dsh-plugin/src 之后：重新生成单文件 client.js
node tools/build-client.mjs

# 重装（本地目录安装）
# 先 Plugins 里移除，再 Add plugin 选目录，然后重启 DSH
```

`client.js` 是生成物，但**提交进仓库**：DSH 直接加载它，没有安装期构建步骤。

## 结构

```
dsh-plugin/          插件包（package.json / cordis.patch.yml / client.js / locale / icon）
  src/ui.js          面板（React，零 import）
  src/local-backend.js  localStorage → store backend
  docs/DETAIL.md     插件详情页文档
src/core/            纯函数：keys / truncate / estimate / render / schema
src/store.js         可注入 backend 的存储层（串行化、配额、迁移）
tools/build-client.mjs  把 core + store + ui 拼成单文件 client.js
test/                92 个用例（+1 跳过：那条 adapter 红线测试随归档一起停用）
BRIEF-DSH.md         设计文档与验收清单
archive/             早期 Chrome 扩展方案（adapter / DOM 探针 / 旧 BRIEF），仅作档案
```

## License

MIT
