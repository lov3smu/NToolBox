# Chat 长会话消息分页与驻留审计（LIFE-03）

- 审计日期：2026-12-22（Asia/Shanghai）
- 仓库：`/home/lov3smu/projects/NToolBox`
- 基线：分支工作区，`HEAD = a3eb04f`；工作区已有大量未提交改动，本审计未 commit/reset/stash/revert、未覆盖任何既有文件
- 环境：Linux 7.0.0-48-generic x86_64，16 核，Node v24.24.0，Vitest 3.2.7
- 范围：Chat 持久化、`chatMessagePage` IPC/主进程实现、renderer 会话/消息加载、`MessageList` DOM 窗口、搜索/定位/导出、生命周期与 retention
- 约束遵守：只新增本文件；未修改生产代码、测试、`package.json`、计划/路线图/README/AGENTS/规则文件；未启动 Electron、未触碰 5173 开发实例、mysql57/redis 容器或真实用户 profile；测量使用临时目录/临时数据库，结束后清理
- 关联：本文承接 [LIFE-01 生命周期审计](./renderer-lifecycle-audit.md) 与 [LIFE-02 整改报告](../engineering-baselines/lifecycle-02-remediation.md)；LIFE-02 已做的 50 次生命周期修复与测试不重复审计，只指出未覆盖处
>
> 后续：LIFE-03 已按本审计的最小方案实现（初始/向前 60 条分页、完整操作 200 条/页补齐、部分加载不保存 messages、卸载/切换守卫），最终实现、测试与保留边界见 [LIFE-03 实施报告](../engineering-baselines/chat-long-session-residency.md)；本文件保留审计时点数据。

> 结论先行：**LIFE-03 当前不满足验收**。主进程与 IPC 已经具备正确的游标分页（默认 60、上限 200），但 renderer 的 `loadSessionMessages` 会在打开会话时**循环拉取全部分页（每页 200，最多 200 页 = 40,000 条）后再一次性赋给 `session.messages`**；100/1000/10000 条实测分别请求 1/5/50 次并最终驻留 100/1000/10000 条消息。DOM 层只有“最近 60 条 + 每次按钮再显示 60 条”的窗口，不是虚拟滚动，且跳转到最早问题时会把已加载消息全部展开（10,000 条实测 125,002 个元素节点、p50 约 2.29s）。搜索已走服务端全文索引可覆盖完整历史；导出会先确保全量加载再生成 Markdown。现有持久化 retention 与 UI page-size 是两套机制、未混淆，且默认不自动删除聊天（`chat_days: 0`），LIFE-03 不应改动它。最小实现需要改 renderer，并把“部分加载的消息数组绝不能保存”作为硬约束（主进程保存按数组下标做差量删除，partial 数组会导致历史被删/重写）；同时需补分页、50 次生命周期和全历史可达性测试。

## 1. 结论摘要

1. **数据层已支持分页，但 renderer 主动拉满**：`loadChatMessagePage` 支持 `limit`（默认 60、最大 200）/`beforeSeq`/`total`/`hasMore`/`nextBeforeSeq`（`src/main/services/sqlite/chatRepository.ts:305-335`），而 `useChatSessions.loadSessionMessages` 用 `for (page < 200)` 循环、固定 `limit: 200` 把全历史加载完才赋值（`src/renderer/src/composables/useChatSessions.ts:268-298`）。
2. **首批消息不是“分页首屏”**：没有任何地方先展示最近一页；`messagesLoading` 持续到全部页取完。100/1000/10000 条消息分别发 1/5/50 个 `chatMessagePage` 请求，随后驻留 100/1000/10000 条。
3. **renderer 没有按会话释放策略**：已加载会话的 `messages` 数组一直留在 `sessions.value`，仅在 `chatSessionsCleared`、删除会话等路径清空；切换会话只读缓存，不驱逐旧会话（`useChatSessions.ts:108-120, 710-743, 757-783`）。
4. **DOM 有窗口，但数据无窗口**：`MessageList.vue` 初始只渲染最后 60 条、每次按钮 +60 条（`:536-600`），但模板仍 `v-for` 全量消息数组（`:41-43`），无虚拟列表；跳转最早问题会将可见窗口扩到全部已加载消息（`:602-607`）。
5. **全历史可达性目前依赖“全量已加载”**：搜索/会话片段检索是服务端 FTS（`chatRepository.ts:381-457`）；但导出、分叉、Recipe 沉淀、发送和上下文压缩都通过 `ensureSessionMessages` 触发全量加载（`useChatSessions.ts:440-478, 488-517`；`useChatStream.ts:833-886`）；问题定位栏只扫描当前已加载的 `messages`（`useChatMessageList.ts:42-49, 102-112`）。一旦改为真正分页，这些能力需要显式按需补页。
6. **retention 与 UI page-size 未混淆**：数据库保留策略在主进程启动时按天清理未置顶会话（`src/main/services/retention.ts:44-63`，`src/main/index.ts:176-178`），默认 `chat_days: 0` 不自动清理（`src/shared/retention.ts:13-20`）；UI 分页只影响读取与 DOM。未发现两者互相写入或共用阈值。
7. **LIFE-02 生命周期回归已覆盖 Chat 视图/侧栏/消息列表的 50 次周期**，但**长历史加载本身没有取消/代际守卫**：`loadSessionMessages` 的 `await` 循环在组件卸载后仍会继续拉取并持有临时数组（`useChatSessions.ts:273-296`）。这是 LIFE-03 应补的生命周期点。
8. **建议实施最小 renderer 改动**（不改 IPC 契约、不改存储/retention）：首批只取最新一页；用户点击“加载更早”时按游标补页；发送/编辑/导出/分叉/压缩等需要完整历史的操作继续调用 `ensureSessionMessages` 补齐全量；并强制 `serializeSession` 对未完整加载的会话不发送 `messages`。是否进一步做提交后释放旧页/虚拟滚动、以及问题定位栏的全历史索引，需 lead 决策。

## 2. 范围与方法

### 2.1 读取范围

- 规范：`AGENTS.md`、`.agents/rules/structure.md`、`.agents/rules/ai-agent.md`、`.agents/rules/testing.md`、`.agents/constraints.md`、`src/main/services/sqlite/AGENTS.md`
- Chat 主进程：`src/main/ipc/handlers/chat.ts`、`src/main/services/sqlite/chatRepository.ts`、`src/main/services/retention.ts`、`src/shared/retention.ts`、`src/main/index.ts`
- Chat renderer：`src/renderer/src/composables/useChatSessions.ts`、`src/renderer/src/composables/useChatStream.ts`、`src/renderer/src/views/chat/MessageList.vue`、`index.vue`、`composables/useChatMessageList.ts`、`useChatRail.ts`、`useChatView.ts`、`ChatResultCard.vue`、`components/ToolResultDialog.vue`、`src/renderer/src/actions/searchActions.ts`、`SearchModal` 相关文件
- 文档：`docs/engineering-audits/renderer-lifecycle-audit.md`（LIFE-01）、`docs/engineering-baselines/lifecycle-02-remediation.md`、`docs/engineering-execution-plan.md`（LIFE-03 验收）、`docs/engineering-evolution.md`（E-P2-3）
- 测试：SQLite 仓储/spec、Chat 相关 composable spec、MessageList spec、SearchModal spec、生命周期压力 spec

### 2.2 执行方式

1. 静态核对数据路径：表结构 → 仓储 SQL → IPC 通道/默认值 → renderer 加载/保存 → DOM 渲染。
2. 用 `grep` 定位所有分页/窗口/卸载/保存调用点，逐项确认“谁触发、加载多少、何时释放”。
3. 运行与本审计直接相关的现有测试（定向 10 个文件，61 用例），不启动 Electron。
4. 在 `node_modules/.cache/life03-measure/`（未跟踪临时目录，结束删除）挂载临时 vitest spec，在隔离环境中做三组测量：
   - 用 mock 的 `chatMessagePage` 驱动真实 `useChatSessions`，测 100/1000/10000 条消息的分页请求数与驻留消息数；
   - 用真实的临时 SQLite 文件（`NTB_SQLITE_PATH` 指向 `os.tmpdir()` 下临时库，mock `electron.app.getPath`）驱动真实 `chatRepository.loadChatMessagePage`；
   - 用 jsdom 挂载真实 `MessageList.vue`，测初始/展开后的 DOM 节点与耗时。
5. 测量结果写入临时 JSON、汇总后清理；详见第 7 节。

### 2.3 边界

- 未做真实 Electron/Chromium 测量：jsdom 没有布局、合成、绘制成本，DOM 耗时只是下限；没有真实 renderer 堆快照。
- 未做账号/真实数据库/真实会话操作；合成消息内容长度约 60–70 字符，不覆盖超长工具结果、附件或 thinking 体积。
- 未运行全量 `npm run test`、未跑 e2e、未改测试计数。
- 审计期间只读现有工作区，新增文件仅为本文；临时 spec 与 JSON 位于 `node_modules/.cache/life03-measure/`，审计结束后删除。

## 3. 数据与分页链路

### 3.1 持久化与 IPC

| 层 | 位置 | 现状 |
| --- | --- | --- |
| 表结构 | `src/main/services/sqlite/schema.ts:23-31`、`tableCatalog.ts:37-41` | `chat_messages(id, session_id, seq, payload, ...)`，`UNIQUE(session_id, seq)`，索引 `idx_chat_messages_session(session_id, seq)`；FTS5 触发器等维护 |
| 消息分页 | `src/main/services/sqlite/chatRepository.ts:305-335` | `loadChatMessagePage({sessionId, limit, beforeSeq})`：`size = clampLimit(limit, 60, 200)`；先 `countRows` 得 `total`；无游标取最新 `size` 条，有游标取 `seq < beforeSeq` 的最新 `size` 条，返回时反转成升序；`hasMore = rows.length === size && oldest > 0`；`nextBeforeSeq = oldest` |
| IPC 契约 | `src/shared/ipc/module/chat.ts:32,66` | 通道 `chat-message-page`，默认形状 `{items: [], total: 0, hasMore: false, nextBeforeSeq: null}` |
| 主进程注册 | `src/main/ipc/handlers/chat.ts:412` | 直接透传 `options` 到 `loadChatMessagePage` |
| renderer IPC 包装 | `src/renderer/src/ipc/index.ts:172` | `chatMessagePage` |
| 全量读取（未用于运行时） | `src/main/services/sqlite/chatRepository.ts:171-195` | `loadChatSessions` 会一次取全部会话及全部消息，但运行时 handler 未调用，仅仓储/统计测试使用 |
| 会话摘要分页（存在） | `chatRepository.ts:203-230`、`handlers/chat.ts:365` | `loadChatSessionSummaries` 默认 60、最大 200，返回前 `delete session.messages`；renderer 仅 SearchModal 最近会话使用（`useSearchSources.ts:125`，`limit: 12`） |
| 会话元数据列表（实际使用） | `handlers/chat.ts:361`、`useChatSessions.ts:316` | renderer 启动时调用 `chatSessionMetas()` 取**全部**会话元数据（无分页），每条 `messages: []`；不取消息 |

结论：主进程分页能力完整且语义正确（`sqlite.spec.ts` 有 150 条消息翻 3 页的断言）；问题在 renderer 如何使用它。

### 3.2 renderer 加载流程

`src/renderer/src/composables/useChatSessions.ts`：

- `loadSessionMessages(session)`（`:268-298`）：
  - 若 `session.messagesPromise` 已存在则复用（并发去重，`:270`）。
  - `for (let page = 0; page < 200; page += 1)`，每次 `await chatMessagePage({ sessionId, limit: 200, beforeSeq })`（`:277-278`）。
  - 每页 `items.map(item => item.message)`（`:280`），`messages.unshift(...older)`（`:281`）向前拼接；若 `hasMore` 为真且 `nextBeforeSeq` 有限则继续，否则 break（`:282-283`）。
  - 循环完成后才 `ensureMessageIds`、`normalizeLegacyThinking`，再 `session.messages = messages`、`session.messagesLoaded = true`（`:285-288`）。
  - 失败时 `showError`（`:289-290`），不标记已加载。
- `loadSessions()`（`:305-331`）：先导入旧 `chat_sessions` 本地存储，再 `chatSessionMetas()` 取全部会话元数据，按 `viewState.activeSessionId` 选中当前会话，然后 `await loadSessionMessages(active)`（`:330`）。由于 `loadSessionMessages` 会拉满，`loadSessions` 也等待全历史完成，`useChatView` 的 `onMounted` 在此期间不结束（`useChatView.ts:337-359`）。
- 触发点：`loadSessions`（首屏）、`selectSession`（`:737`）、`ensureSessionMessages` 被发送/导出/分叉/Recipe/压缩/流恢复调用。

**首批加载数**：没有“首批”概念；对超过 200 条消息的会话，首页请求仍是 200 条，但不会渲染，直到剩余页全部取完。对 >40,000 条会话，循环上限截断在最新 40,000 条（200×200），更早的消息不会被 renderer 载入，但 `messagesLoaded` 仍设为 `true`。

### 3.3 会话切换、滚动与历史加载

- 切换会话：`selectSession`（`useChatSessions.ts:710-743`）先保存草稿/滚动位置，切换 `currentSessionId`，再 `ensureSessionMessages`；不会清空旧会话的 `messages`。`loadSessionMessages` 已加载的会话直接 `Promise.resolve()`（`:268-269`），所以全部已加载会话一直驻留。
- 滚动：`MessageList` 的 `@scroll` 只更新 `atBottom` 与防抖保存滚动位置（`useChatMessageList.ts:95-100`），**不触发**历史加载。
- 历史加载 UI：`MessageList.vue:38-40, 592-600` 的“加载更早的 {count} 条消息”只增加本地 `visibleLimit`（每次 60），不调用 IPC。当前“count”是 `messages.length - visibleLimit`，即已驻留但未渲染的消息数；它并不代表数据库里还有多少条未加载消息。
- 问题定位：`questions` 由当前 `messages` 的 user 消息构造（`useChatMessageList.ts:42-49`），点击后 `jumpToQuestion` 调用 `messageListRef.revealMessage(index)` 再按 `data-message-index` 定位（`:102-112`）；`revealMessage` 会把 `visibleLimit` 提到 `messages.length - index`（`MessageList.vue:602-607`），因此会一次挂出从该问题到最新的所有消息。
- 重新渲染：`MessageList` 监听 `props.messages` 引用变化，引用一变就把窗口重置为 60（`MessageList.vue:541-549`）；同一数组新增消息不会重置。
- 会话搜索：侧栏 `sessionSearch` 输入经 `useChatRail` 防抖 250ms 调 `chatSearchMessages({keyword, limit:20})` 取服务端命中片段（`useChatRail.ts:43-62`），再用片段或标题/工作区本地过滤 `filteredSessions`（`:67-80`）；这只改变会话列表。全局 SearchModal 同样走 `chatSearchMessages({keyword, limit:12})`（`useSearchQuery.ts:121-142`），结果动作跳转到 `/chat?session=…&search=…`（`searchActions.ts:310-318`），`consumeRouteState` 会设置侧栏搜索词（`useChatView.ts:240-244`），**不会定位到具体消息**。

### 3.4 Chat KeepAlive

- `App.vue:7-9` 以 `:include="['Chat', 'Terminal']"` 缓存页面，Chat 组件名在 `views/chat/index.vue:1296` 注册为 `Chat`。切到其他主路由时 Chat 只是失活（deactive），`sessions.value`、已加载消息数组与 watcher 保留；文档事件监听由 `useChatView.ts:293-310, 366-388` 在激活/失活时成对绑定/解绑。
- `App.vue:2,104`：当路由为 `/settings` 时 `standalone` 为真，整个 `AppShell`（包括 KeepAlive 缓存）被销毁；因此 `/chat → /settings → /chat` 是真实卸载/重挂载，会重新加载当前会话（和当前实现的全部分页）。
- 内存驻留因此有两种形态：KeepAlive 失活（缓存保留）和真正卸载（缓存释放）。当前没有在失活或切换后裁剪/驱逐已加载会话消息的策略。

### 3.5 上下文压缩与持久历史

- `useChatStream.maybeCompressContext`（`:672-729`）在发送前按 `contextUsage.tokens >= window * compressThreshold` 触发；它压缩的是请求上下文，结果写入 `session.context = { summary, upToIndex, beforeTokens, afterTokens, omittedCount, compressedAt }`（`:707-714`），**不删除 `session.messages`**；随后请求从 `history.slice(startIndex)` 构造（`:884-886`），并把 `contextSummary` 传给主进程。
- 手动 `compressNow` 同样只写 `session.context`（`:745-780`）。
- `clearChatSessionMessages`（`handlers/chat.ts:400`）与 StoragePanel 的显式“清理会话消息”才删除某个会话的消息并更新 `updated_at`（`chatRepository.ts:291-303`，`StoragePanel.vue:514-540`）；它属于用户操作，不是 retention 自动策略，也不是 UI 分页。

## 4. renderer 驻留与全历史可达性

### 4.1 驻留事实

- 每个已加载会话的完整消息数组保存在 `sessions.value[i].messages`；`useChatSessions` 内没有 LRU、最大会话数或按内存/DOM 驱逐逻辑。只有 `onChatSessionsCleared` 事件把该会话 `messages=[]`（`:108-120`）、删除会话时从数组移除（`:757-783`）、以及清空消息的显式操作会释放。
- 多个会话会累加：测量中 5 个各 1000 条消息的会话全部打开后，共驻留 5000 条消息、累计 25 次分页请求（每会话 5 次），没有任何旧会话被释放。
- Vue 响应性会让消息对象成为深层代理；DOM 窗口只减少 DOM 节点，不会减少 `messages` 数组及对象本身的驻留。
- `currentMessages` 是 `getCurrentSession()?.messages || []`（`useChatMessageList.ts:25`），`questions`、`turnCount`、`pendingApprovals` 都基于该数组/所有会话数组扫描（`:30-50`）：
  - `questions` 每次失效重算为 O(已加载消息数)；10,000 条实测计算 p50 0.79ms（只是 CPU 计算，单次可接受，但每次消息列表变化都会触发）。
  - `pendingApprovals` 扫描所有会话的所有消息（`:30-41`），如果没有全量加载，只能在已加载子集里找待审批；实时审批依赖 `pendingStream`/事件，旧历史一般不会再有 pending。

### 4.2 自动压缩/裁剪与 UI 分页的边界

- **上下文压缩**：发送前按 token 比例触发，摘要 + `upToIndex` 代替旧历史参与模型请求，但消息数组仍完整保留，供 UI 展示/搜索/导出。不是 UI 分页，也不是数据保留策略。
- **UI 展示折叠**：`MessageList` 对思考/正文/工具步骤做长度与数量折叠（`MessageList.vue:586-588, 680-687, 704-724`）；`ChatResultCard` 有行数上限；工具结果通过 `ToolResultDialog` 按 8000 字符分页读取（`ToolResultDialog.vue:51, 56-77`，数据来自 `agentToolResult`，独立于 Chat 消息加载）。这些都不减少 `session.messages`。
- **UI 消息窗口**：`MessageList` 的 60/+60 只是渲染窗口；不是按“页”从数据库取数，消息来源仍全部在 `session.messages` 内。

### 4.3 100/1000/10000 条消息的行为

| 消息数 | 打开会话发出的分页请求 | 最终驻留消息 | 初始 DOM 消息 | 首次展开最早的 DOM 元素节点 |
| --- | --- | --- | --- | --- |
| 100 | 1 | 100 | 60 | 1,252（100 条） |
| 1,000 | 5 | 1,000 | 60 | 12,502（1,000 条） |
| 10,000 | 50 | 10,000 | 60 | 125,002（10,000 条） |

（来源：第 7 节隔离测量；DOM 为 jsdom 下的元素节点数，含消息内部结构，不含文本/CSS 布局。）

**结论**：长会话会被一次性读取并长期保留全部消息；搜索/导出可行是因为全量加载或服务端检索，不是因为 data window。现有 DOM 窗口可以避免“10,000 条消息一次性挂载”，但无法避免“10,000 条消息一次性驻留与 50 次 IPC”。

### 4.4 全历史可达性矩阵

| 能力 | 数据来源 | 当前是否可达完整持久历史 | 备注 |
| --- | --- | --- | --- |
| 会话列表 | `chatSessionMetas()`（全部元数据） | 是（元数据无分页） | 与消息量无关；消息不在此接口 |
| 全局/侧栏消息搜索 | 主进程 FTS5（`chatRepository.ts:381-457`）+ LIKE 兜底 | 是 | 不依赖 renderer 已加载消息；但 SearchModal 只跳会话并设置搜索词，不定位到命中消息 |
| 问题定位栏 | 当前 `session.messages`（已加载） | 是（因为当前全量加载） | 改为分页后必须补页或新建轻量索引，否则只覆盖窗口 |
| 导出 Markdown | `ensureSessionMessages` → 全量 → `buildSessionMarkdown`（`useChatSessions.ts:469-478`，`chatMarkdown.ts:104-124`） | 是（≤40,000 条）；>40k 仅导出已加载部分 | 导出由 renderer 生成文本再交给主进程写文件；主进程不直接读库 |
| 消息复制 | 当前消息 `message.content` | 是（可见/已加载消息） | 不影响历史持久数据 |
| 分叉会话 | `ensureSessionMessages` → 全量深拷贝 | 是（≤40k） | `useChatSessions.ts:488-517` |
| Recipe 沉淀/最近用户消息 | `ensureSessionMessages` → 全量 | 是（≤40k） | `:440-467` |
| 发送/继续 | `ensureSessionMessages` → 全量；请求从 `upToIndex` 切片 | 是（≤40k） | `useChatStream.ts:833`、`:884-886` |
| 手动压缩 | `ensureSessionMessages` → 全量 | 是（≤40k） | `useChatStream.ts:745-780` |
| 工具结果全文 | `agentToolResult(resultId, {offset, limit})` 分页 | 是 | 独立于 Chat 消息加载，`ToolResultDialog.vue:56-77` |
| 搜索命中定位到消息 | 无 | 否 | 只有会话级跳转；要按消息定位需新增解析/加载逻辑 |

> 40,000 上限：`page < 200` × `limit: 200`。超过时 `loadSessionMessages` 仍会把 `messagesLoaded` 设为 `true`，导致发送/导出/分叉/压缩也认为已经完整加载。该上限高于 EVO 当前验收规模（最大 10,000），但属于“完整历史”语义的真实边界，建议在 LIFE-03 后续或文档/独立任务中处理。

## 5. 生命周期与稳定性

### 5.1 与 LIFE-02 的关系

- LIFE-02 已修复 Chat 视图异步卸载后的 document 监听/stream 恢复竞态，并增加 50 次测试：`useChatView.spec.ts:285-400`（异步期间卸载、KeepAlive 失活期间不绑定、50 次挂载/卸载 document 监听回到基线）、`useChatRail.spec.ts:94-140`（250ms 搜索防抖卸载清理、迟到响应丢弃、50 周期无残留 timer）、`useChatMessageList.spec.ts:63-86`（rAF 取消、50 周期）。`tests/rendererLifecycleStress.spec.ts` 也包含跨页残留检查。本审计不重复这些结论。
- `/chat` 的 KeepAlive 失活只解绑 document 监听，setup 里的 watcher、`onChatSessionsCleared` 订阅和 `sessions` 仍存在，这是缓存语义设计；LIFE-01 已把 route.query watcher 的失活后消费列为“可疑项”，LIFE-02 报告未宣称整改它。该问题与长消息驻留无直接关系，本审计不重新定级。

### 5.2 长会话特有的未覆盖点

1. **加载循环不可取消**：`loadSessionMessages` 从 `chatMessagePage` 循环 `await`，没有 `disposed`/generation/AbortController 检查；`useChatSessions.onUnmounted` 只清 `draftTimer`/`scrollTimer`（`:832-835`）。如果 10,000 条会话的 50 个请求在卸载（例如 `/settings` 销毁 AppShell、分屏切换）时尚未完成，异步循环仍会继续、持有局部 `messages` 数组并设置 `session.messagesLoaded`；catch 分支还会在卸载后调用 `showError`（`:289-290`）。这不是 listener 泄漏，但有无效 IPC/内存驻留，且与“长会话”叠加。
2. **无每消息级全局订阅**：消息组件本身不注册 document/window 事件，交互全用模板事件；因此不存在每消息新增监听器随 10,000 条线性增长的问题。主要成本是 Vue vnode/组件/DOM，不是订阅残留。
3. **切换会话不会中断旧会话加载**：快速切换 A→B 时 A 的 `messagesPromise` 继续执行并可写入 A 的缓存（`selectSession` 只 await 当前选中的 B 之前/之后逻辑）；`loadSessionMessages` 有 per-session promise 去重，但无 generation 作废。若 A 加载完成后才选中 B，A 的 `messagesLoaded=true` 仍成立，后续回到 A 直接显示全量。
4. **无多会话驻留上限**：见 4.1，缓存随打开会话数线性增长；即使每个会话只保留 1000 条，20 个会话即 20,000 条消息驻留。

### 5.3 生命周期测试缺口

- 现有 50 次用例主要用 stub composable / mount ChatHost，不能覆盖真实 `loadSessionMessages` 的 N 次分页、失败、卸载中止。
- 没有“IPC pending 时卸载 Chat”结合真实分页循环的测试；也就没有断言卸载后不再调用 `chatMessagePage`/不再写 `session.messagesLoaded`。
- 没有“KeepAlive 失活期间补页完成”的测试；当前行为是页面失活后仍继续加载并更新缓存（是期望还是浪费，需要产品口径）。
- 没有消息数 100/1,000/10,000 下的 mount/unmount 压力或 DOM 节点基线。

## 6. 现有测试与缺口

### 6.1 相关现有测试（本次已运行，结果见 6.2）

| 文件 | 与 LIFE-03 相关的断言 | 覆盖评价 |
| --- | --- | --- |
| `src/main/services/sqlite/sqlite.spec.ts`（30 例） | “消息分页返回最新一页并可继续向前翻”：150 条消息、limit 60 的三页内容/`hasMore`/`nextBeforeSeq` 断言（`:208-235`）；“会话摘要支持分页、关键字与归档过滤”（`:237-...`）；“全文搜索命中消息内容并返回片段”（`:253-275`） | 仓储分页契约有覆盖；没有 renderer 消费方测试 |
| `src/main/services/sqlite/retention.spec.ts`（5 例） | 仅删除过期未置顶会话（置顶/新会话保留）、FTS 同步清理、策略组合（`:90-105, 161-183`） | 证明 retention 与页面加载分离的基础语义 |
| `src/renderer/src/composables/chatSendFlow.spec.ts`（8 例） | 发送、草稿按会话隔离、多会话并行运行、流占位持久化、编辑截断；`chatMessagePage` 只 mock 成空页（`:50, 140`） | 没有分页/游标/全量加载测试 |
| `src/renderer/src/views/chat/MessageList.spec.ts`（3 例） | 130 条消息初始渲染 60 条、按按钮逐步 +60、`revealMessage(0)` 展开全部并保留绝对索引、换消息数组重置窗口（`:44-92`） | 证明 DOM 窗口；没有 1,000/10,000 规模或服务端补页 |
| `src/renderer/src/views/chat/composables/useChatView.spec.ts`（4 例） | 加载/恢复期间卸载不绑定监听、KeepAlive 失活不绑定、50 次周期回到基线（`:285-400`） | 生命周期基线；使用 stub，未覆盖真实分页 |
| `src/renderer/src/views/chat/composables/useChatRail.spec.ts`（3 例） | 搜索防抖卸载清理、迟到响应丢弃、50 次无 timer 残留 | 与生命周期相关，不涉历史消息 |
| `src/renderer/src/views/chat/composables/useChatMessageList.spec.ts`（2 例） | rAF 卸载取消、50 次 | 同上 |
| `src/renderer/src/components/business/SearchModal/SearchModal.spec.ts`（1 例） | 搜索弹窗外壳渲染 | 未测聊天搜索命中/跳转 |
| `.../SearchModal/useSearchResults.spec.ts`（1 例） | 初始 tab 只统计工具/最近动作 | 未测消息分组跳转 |
| `src/shared/chatMarkdown.spec.ts`（4 例） | 会话 Markdown 导出格式与引用 | 未测导出前全量加载 |

### 6.2 本次运行

命令（只读）：

```bash
npx vitest run \
  src/main/services/sqlite/sqlite.spec.ts \
  src/main/services/sqlite/retention.spec.ts \
  src/renderer/src/composables/chatSendFlow.spec.ts \
  src/renderer/src/views/chat/MessageList.spec.ts \
  src/renderer/src/views/chat/composables/useChatView.spec.ts \
  src/renderer/src/views/chat/composables/useChatRail.spec.ts \
  src/renderer/src/views/chat/composables/useChatMessageList.spec.ts \
  src/renderer/src/components/business/SearchModal/SearchModal.spec.ts \
  src/renderer/src/components/business/SearchModal/useSearchResults.spec.ts \
  src/shared/chatMarkdown.spec.ts
```

结果：**10 个测试文件、61 个用例全部通过**（2.32s）。未运行全量 `npm run test`、e2e 或 Electron。

### 6.3 缺口

- 没有 `useChatSessions.spec.ts`：`loadSessionMessages` 的页数上限、游标终止、失败重试、并发去重、切换会话/卸载取消全部没有测试。
- 没有断言“首次打开只加载首批/最新一页”；相反，现有行为（全量）没有测试钉住，也没有防回归保护。
- 没有任何 100/1,000/10,000 消息的加载、驻留或 DOM 规模测试。
- 没有 export/fork/recipe/compress/send 在“只加载首批”前提下的补齐全量测试。
- 没有问题定位栏在“仅加载窗口 + 后续补页”后的完整性测试。
- 没有“部分消息数组保存不会删历史”的守卫（当前主进程保存按组数/下标做差量删除，见 8.2）。
- 没有 40,000 条上限的行为/告警测试。
- 没有 Chat 页面级（`views/chat/index.vue`）集成测试把 session、MessageList、问题栏和滚动位置串起来。

## 7. 隔离测量与基线

### 7.1 方法与限制

- 所有测量均在 `node_modules/.cache/life03-measure/` 下临时 vitest spec 中执行（不写入生产文件/测试文件，结束后删除目录），config 使用仓库现有 `tests/setup.ts` 与别名。
- **Mock 加载测量**：mock `@/ipc` 的 `chatMessagePage`，用真实 `useChatSessions` + `createRenderer` 宿主挂载；每条消息内容约 60–70 字符；测每次打开（`loadSessions`）的分页调用数、驻留条数、JSON 字符数、耗时；每个规模先 warm-up 1 次，再分别取 10/7/3 个样本；heap delta 用 `--expose-gc` 后在加载前后 GC 采样，仅作指示。
- **真实 SQLite 测量**：`NTB_SQLITE_PATH` 指向 `os.tmpdir()` 临时库，mock `electron.app.getPath`，真实 `saveChatSession` 写入 100/1000/10000 条，再按 renderer 相同循环调用真实 `loadChatMessagePage(limit:200)`；每规模 warm-up + 5/3/2 样本。
- **DOM 测量**：jsdom 挂载真实 `MessageList.vue`，消息内容为 `消息 N`，测初始 DOM（60 条）与 `revealMessage(0)` 后 DOM；每规模 5/3/2 样本。jsdom 无布局/绘制，实际 Chromium 只可能更慢。
- **问题栏计算**：真实 `useChatMessageList` 在 `createRenderer` 宿主下首次读取 `questions`/`turnCount`；每规模 20/10/5 样本。该数字不含 Vue 渲染。

### 7.2 结果

#### A. renderer 实际加载（mock IPC）

| 数据库消息数 | 分页请求数 | 驻留消息数 | `session.messages` JSON 字符数 | 加载耗时 p50 / p95 | 堆增量（指示值） |
| --- | --- | --- | --- | --- | --- |
| 100 | 1 | 100 | 12,941 | 0.18 / 0.22 ms | ~120 KB |
| 1,000 | 5 | 1,000 | 130,391 | 0.70 / 0.80 ms | ~484 KB |
| 10,000 | 50 | 10,000 | 1,313,891 | 6.55 / 7.25 ms | ~3.7 MB |

- 耗时是 mock IPC 的纯内存/微任务成本，不含真实 IPC、SQLite、JSON 序列化/反序列化和 Vue 代理；真实 SQLite 测试见下。
- 堆增量未做隔离进程测量，GC 噪声和 Vue 代理影响使其只能作为数量级参考，不能当硬指标。

#### B. 多会话驻留

5 个会话，每个 1,000 条消息；全部选中后：

- 5 个会话都已 `messagesLoaded`；总驻留消息 5,000 条；分页请求 25 次；`messages` JSON 约 651,961 字符。没有会话被释放。

#### C. 真实 SQLite（临时库，按 renderer 循环）

| 数据库消息数 | 写入耗时（warm-up 后首次） | 分页请求数 | 真实读取耗时 p50 / p95 |
| --- | --- | --- | --- |
| 100 | 71.71 ms | 1 | 0.62 / 0.68 ms |
| 1,000 | 47.84 ms | 5 | 3.91 / 4.15 ms |
| 10,000 | 475.83 ms | 50 | 48.27 / 48.55 ms |

每次请求包含 `countRows` 与一次带索引的范围扫描；50 次是顺序 `await`，renderer 必须等全部完成。真实 IPC 序列化/进程间拷贝与 renderer 侧 Vue 代理会让 10,000 条场景明显高于此数。

#### D. DOM 窗口

| 消息数（jsdom） | 初始 `.message` 数 | 初始元素节点 | `revealMessage(0)` 后 `.message` 数 | 展开后元素节点 | 挂载 p50 | 展开 p50 |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 60 | 753 | 100 | 1,252 | 25.87 ms | 17.86 ms |
| 1,000 | 60 | 753 | 1,000 | 12,502 | 29.91 ms | 237.40 ms |
| 10,000 | 60 | 753 | 10,000 | 125,002 | 82.72 ms | 2,287.96 ms |

说明：初始挂载耗时随消息数增长（10,000 条时 p50 82.7ms）是因为 Vue 仍需遍历全部消息生成 vnode/注释占位；DOM 只保留末尾 60 条。`revealMessage(0)` 是问题栏跳转最早消息的真实路径，会把窗口扩至全部已加载消息。10,000 条时 125,002 个元素节点、约 2.3s 是纯 jsdom 测量，真实 Electron 还要叠加布局/合成成本。

#### E. 问题栏/审批计算

| 已加载消息数 | `questions` + `turnCount` 首次计算 p50 / p95 |
| --- | --- |
| 100 | 0.01 / 0.03 ms |
| 1,000 | 0.06 / 0.07 ms |
| 10,000 | 0.79 / 0.84 ms |

该成本可接受；不是首要瓶颈。`pendingApprovals` 是全会话扫描，本次未单独计时（每条消息无 approvals 数组时开销很小；有大量审批时随消息数增长）。

## 8. 是否需实施与建议

### 8.1 验收对照

| 验收项 | 结果 | 依据 |
| --- | --- | --- |
| 长会话首批消息分页加载 | **未满足** | renderer 在打开时循环加载所有页，直到完成才赋值（`useChatSessions.ts:277-288`）；100/1000/10000 实测请求 1/5/50 次并驻留全量 |
| 搜索可访问完整历史 | 满足 | 主进程 FTS/LIKE 全库检索（`chatRepository.ts:381-457`），不依赖已加载子集 |
| 定位可访问完整历史 | 当前满足、但依赖全量加载 | 问题栏由当前已加载消息构造（`useChatMessageList.ts:42-49`）；改成真分页后需同步补页，否则会退化 |
| 导出可访问完整历史 | 满足（≤40k） | `ensureSessionMessages` 先补齐全量再生成 Markdown（`useChatSessions.ts:469-478`）；>40k 受循环上限影响 |
| 存储层 retention 仍按现有规则执行 | 满足且无需改动 | 默认 `chat_days: 0`；启动时按天清理过期未置顶会话（`retention.ts:44-63`，`main/index.ts:176-178`）；与 UI 分页无耦合 |
| 50 次挂载/卸载后 listener/timer 回到基线 | LIFE-02 已覆盖并测试通过 | `useChatView.spec.ts`、`useChatRail.spec.ts`、`useChatMessageList.spec.ts` 与 `rendererLifecycleStress.spec.ts` |
| 长历史加载卸载后可取消/不残留 | **未覆盖** | `loadSessionMessages` 无 disposed/generation 检查 |

### 8.2 若实施：最小改动方案（供 lead 决策）

**前置结论：必须改生产代码（renderer），只补测试/文档无法满足“首批分页加载”。** 以下是最小且能保持现有 IPC/存储/retention 不变的方案；所有改动应在一个聚焦 PR 内完成并同步测试计数。

**硬约束（必须先解决，否则不能做部分加载）：**

- `useChatSessions.serializeSession` 在 `messagesLoaded !== true` 时不发送 `messages`（`:333-341`）；主进程 `saveChatSession` 的 `messageDiffStatements` 会把较短的消息数组当作删除/重写（`chatRepository.ts:133-164, 232-248`）。因此**任何“只加载最新一页”的 `session.messages` 都不能被保存**。必须保留/强化 `messagesLoaded` 的“完整历史”语义，或为窗口状态使用独立字段。
- 推荐保留扩展点：新增 `messagesLoaded` 仅代表“全量已加载”；新增 `viewLoaded`/`history`（`hasMore`、`nextBeforeSeq`、`total`）表示窗口。`serializeSession` 继续在 `messagesLoaded !== true` 时剔除 `messages`；所有写消息路径（发送、编辑、流完成、删除/清空、clearMessages）必须先 `ensureSessionMessages` 或走显式全量流程。

**改动点（按依赖顺序）：**

1. **拆分首屏窗口加载**：
   - `loadSessions` / `selectSession` 只请求第一页（建议 `limit: 200` 与现有常量一致，或产品确认 60）并放入 `session.messages`；设置 `viewLoaded=true`、`messagesLoaded=false`、保存 `hasMore/nextBeforeSeq/total`。`loadSessionMessages` 可保留为“补齐全量”的函数供 `ensureSessionMessages` 使用。
   - 在 session 上记录 generation/`disposed`，每次 load 开始前标记代际；卸载/切换时作废旧代际，`await` 返回后检查后再写入（该点同时补 5.2 的生命周期缺口）。
2. **补历史页 API**：
   - 在 `useChatSessions` 暴露 `loadOlderMessages(session, pageSize)`：以 `nextBeforeSeq` 再取一页并 `unshift`；去重并发、更新游标/`hasMore`/`total`；失败保留窗口并可重试。不改变 `chatMessagePage` 契约与主进程实现。
   - 注意 `session.messages` 在补页后仍是绝对顺序；`MessageList` 的 `data-message-index` 与问题栏索引保持一致。
3. **接入 UI**：
   - `MessageList` 的“加载更早”按钮当前只做本地窗口展开；在 `index.vue`/`useChatMessageList` 接入 `load-earlier` 事件：若本地还有 hidden 消息则展开 60 条；否则若 `history.hasMore` 则请求下一页，再按现有滚动高度差逻辑保持视口位置。可选：增加滚动到顶自动加载（需节流与“加载中”状态），或先只保留按钮，避免交互回归。
   - 打开会话时首批只渲染最新页中的最后 60 条；切换会话/收到新消息沿用现有 `MessageList` 窗口重置逻辑。
4. **保持全历史操作语义**：
   - `ensureSessionMessages` 继续循环补齐剩余页并设置 `messagesLoaded=true`；`sendMessage`（`useChatStream.ts:833`）、`compressNow`（`:745`）、`exportSessionMarkdown`、`forkSession`、`sinkSessionToRecipe`、`recoverStreamState` 继续调用它。
   - 若产品希望发送/导出后释放较早页面，则需额外设计“可重建的窗口 + 服务端摘要/索引”，超出最小方案；**不要在最小方案里引入“保存部分数组”**。
5. **问题定位栏的全历史可达性**：最小方案下问题栏只能看到当前窗口的 user 消息；需要 lead 选择：
   - (a) 接受“通过加载更早滚动/按钮访问更早问题”，问题栏仅反映已加载消息（最省改动，但改变现有行为）；
   - (b) 新增一个轻量的“会话问题索引”IPC（只查 `role=user` 的 `seq`/字符串摘要）供问题栏使用，点击后按 `seq` 分页加载周边消息；主进程 + 契约需同步更新；
   - (c) 打开问题栏时先 `ensureSessionMessages`（加载全部，失去内存收益，不推荐）。
6. **测试与验收**：
   - 新增 `useChatSessions` 专项 spec：用 100/1000/10000 条 mock 页断言首屏仅 1 次请求/仅保留一页、`loadOlderMessages` 逐页前进、`ensureSessionMessages` 补齐全部、卸载/切换取消、保存时不带部分 `messages`。
   - 扩展 `MessageList.spec`：本地展开与补页衔接、滚动位置不跳、0/1/60 边界。
   - 主进程增加保存守卫测试：部分数组不会造成旧消息被删；保留现有 `sqlite.spec` 150 条分页测试。
   - 生命周期：在 ChatHost/真实 `useChatSessions` 下做“IPC pending 时卸载”和 50 次挂载/卸载，断言不再发请求、无残留 timer/listener。
   - 全历史：导出/发送/分叉/压缩先补齐；搜索仍走 FTS；问题栏按所选方案覆盖。
   - 测试数变化后由实施方统一 `npm run check:docs -- --update`，不在本审计中改计数。

### 8.3 风险评估

| 风险 | 说明 | 缓解 |
| --- | --- | --- |
| **最高：部分消息数组被保存** | 主进程按数组下标差量删除（`chatRepository.ts:133-164`），若把“最新一页”当作完整 `session.messages` 保存，可能删除/重写持久历史 | 保留 `messagesLoaded` 全量语义；`serializeSession` 对未全量会话剔除 `messages`；为保存路径加测试；禁止任何部分数组进入 `chatSaveSession` |
| 全历史操作退化 | 导出/分叉/发送/压缩若忘记 `ensureSessionMessages`，只处理窗口 | 保留并测试 `ensureSessionMessages` 调用链；用 spy 断言各入口先补齐 |
| 定位栏只覆盖窗口 | 问题栏/索引基于已加载消息 | 需 lead 选 8.2 第 5 项方案 |
| 卸载后继续加载 | 现有循环无取消；分页后每次补页都可能重复该问题 | session generation + disposed 检查；补 IPC pending 卸载测试 |
| 滚动位置跳动 | `unshift` 旧页会改变 `scrollHeight`，现有 `revealEarlier` 已用高度差补偿（`MessageList.vue:592-600`） | 补页前后同样保存/恢复 `scrollHeight`；补 UI 测试/手工验证 |
| DOM 一次性展开 | 即使数据分页，“加载更早”/问题跳转最终可能展开 10k 条；实测 125,002 节点、2.3s（jsdom） | 短期以按钮分页限制；若要求定位最快历史且保持低 DOM，需要虚拟滚动/问题索引后局部加载（独立评估，不在最小方案） |
| >40k 硬上限 | 当前循环 200 页后强制 `messagesLoaded=true`，后续操作误以为完整 | 后续任务改为游标驱动或显式错误/截断标记；至少加测试记录现状；不影响本次 10k 验收 |
| retention 误改 | 有人可能把 UI page-size 当保留天数 | 本文明确两者边界；实施不得改 `applyRetentionPolicy`/`chat_days` 语义；默认 0 仍需保持 |

### 8.4 建议给 lead 的决策点

1. **是否批准实施 LIFE-03 最小 renderer 改动**（建议：批准；范围限于 `useChatSessions`、`MessageList`/`index.vue`、相关 spec；不改 IPC/DB/retention）。
2. **首屏页大小**：沿用 `limit: 200` 还是产品希望的 60 条/100 条？现有主进程默认 60、renderer 目前 200；建议先保持一致并避免一次改变太多。
3. **“定位”的验收口径**：问题栏需不需要覆盖未加载历史？选择 8.2 第 5 项的 (a)/(b)，其中 (b) 需要新增 IPC 契约。
4. **是否需要“提交/导出后释放旧页”或虚拟滚动**：若只验收“首屏不加载全历史”，最小方案足够；若还要限制整个会话生命周期内的 renderer 峰值，需要更大设计（服务端摘要/局部加载/虚拟列表）。
5. **>40,000 条消息上限**是否纳入本次或另立任务。
6. 实施后是否将 100/1,000/10,000 规模与生命周期基线纳入常规门禁或 benchmark 脚本（当前为本次临时测量，未进入仓库）。

## 9. 本次验证与清理记录

- 只读静态审计：完成（第 3–5 节）。
- 定向现有测试：10 文件 / 61 用例通过（第 6.2 节）。
- 隔离测量：三组临时 spec（mock composable、真实 SQLite、jsdom DOM）+ 问题栏计算；结果见第 7 节。
- 未执行：Electron 启动、真实 IPC 计时、真实堆快照、全量测试、e2e、构建、数据库/Redis 容器操作。
- 临时目录 `node_modules/.cache/life03-measure/` 在审计结束后删除；未留下仓库临时文件。
