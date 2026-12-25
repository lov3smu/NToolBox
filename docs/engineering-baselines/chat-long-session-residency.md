# LIFE-03：Chat 长会话首批分页与全历史可达性

> 日期：2026-12-22　｜　任务：LIFE-03　｜　审计：[LIFE-03 长会话驻留审计](../engineering-audits/chat-long-session-residency-audit.md)　｜　相关：[LIFE-02 整改](./lifecycle-02-remediation.md)

## 1. 结论

LIFE-03 审计确认原实现会在打开会话时以 200 条/页循环拉取最多 200 页后一次性写入 `session.messages`：100/1,000/10,000 条消息会立即请求 1/5/50 次并最终驻留全部消息；`MessageList` 的 60 条窗口只限制 DOM，不限制数据读取与驻留。

本轮按 lead 确认的最小方案改为：

- 打开/切换会话只请求最新 **60** 条（与主进程默认页大小及 `MessageList` 初始窗口一致）；用户点击“加载更早消息”时按 `beforeSeq` 向前补 60 条。
- `messagesLoaded` 仍只表示**完整历史已加载**；新增首批初始化、游标、是否有更早历史、总数、加载中与版本状态。未完整加载的会话在保存时只写元数据，不把部分 `messages` 数组交给 `chatSaveSession`。
- 发送/继续、上下文压缩、流恢复、导出 Markdown、分叉、Recipe 等显式全历史操作先调用 `ensureSessionMessages`，从已有首批/游标以 200 条/页补齐到 `hasMore=false`；`>40,000` 条不再被 200 页硬上限静默截断。
- 不修改主进程 IPC 契约、SQLite/schema、chat retention 或 UI page-size；主进程 `loadChatMessagePage` 的 limit/beforeSeq 行为保持不变。

## 2. 状态与安全守卫

每个 session 维护：`messagesLoaded`、`messagesInitialized`、`messagesHasMore`、`messagesNextBeforeSeq`、`messagesTotal`、`messagesLoadingOlder`、`messagesStateVersion`，以及仅在内存中的首批/向前加载状态（markRaw）与完整加载 Promise 去重。加载规则：

- 首批返回 `hasMore=false` 或向前补页到 `hasMore=false` 时才置 `messagesLoaded=true`；空页、无法推进/回退的游标、无效响应、加载异常都不会标记完整，保留已有窗口并允许重试。
- 新会话/显式清空消息重置为完整空历史；`chatSessionsCleared` 递增版本使在途加载失效。
- `serializeSession` 在 `messagesLoaded !== true` 时删除 `messages`，同时清理上述临时加载字段；因此修改标题、置顶等元数据保存不会把部分数组送进主进程的按索引差量删除逻辑。
- 卸载后不再继续分页、不再写 session、不再提示错误；首批/向前补页用视图 generation 在切换会话/卸载后丢弃迟到结果；显式全量加载在卸载后也停止，不落状态。
- 发送等显式全量操作用 `ensureSessionMessages` 等待补齐，并检查 `messagesLoaded===true` 后再生成请求/导出/分叉/Recipe；避免拿部分历史生成上下文或产物。

## 3. UI

- `MessageList` 保留原“加载更早的 N 条消息”本地窗口语义（每次展开 60 条已加载消息）。
- 当所有当前已加载消息都可见且服务端 `hasMore=true` 时，在顶部显示“加载更早消息”按钮；点击后请求上一页，加载中禁用并显示 spinner/“正在加载更早消息...”。成功后父组件调用 `revealEarlier`，按 `scrollHeight` 差值补偿滚动位置，保持视口。
- 失败时保留当前窗口并提示重试；加载按钮不自作主张切换会话。
- 问题定位栏仍基于当前已加载消息（方案 a）：用户加载更早历史后问题栏自动包含旧问题；未加载历史中的问题需先加载更早消息才显示。

## 4. 验证

- 实测规则（mock IPC + 无 DOM/jsdom harness）：
  - 100/1,000/10,000 条消息：初始终只发 1 次 `chatMessagePage({limit:60})`，驻留 60 条；再次选择同一会话不重复请求。
  - 130 条消息：初始 60 条，`loadOlderMessages` 使用游标 `beforeSeq=70`、`10` 补齐，最后 `messagesLoaded=true / hasMore=false / nextBeforeSeq=null`。
  - 全量补齐：从首批 60 条起后续使用 `limit=200`、游标严格递减；1,000 条全部补齐；40,001 条使用 201 页全部加载并标记完整；第 201 页游标异常时返回失败、保持未完成状态且不清空历史。
  - 部分加载保存 payload 不含 `messages`，但保留 title/pinned 等元数据；完整加载后保存才包含消息。
  - 首批在途卸载/切换会话后，迟到响应不写消息、不调用 showError；发送/全量加载在途卸载后不再调用 `chatStream`/保存/提示。
  - 完整操作：500 条历史仅初始 60 条时，发送前补齐为 501 条历史并传给 `chatStream`，保存 502 条；导出包含 `msg 0` 与 `msg 499`；分叉得到完整 500 条；滚动锚点补偿正确。
- 新增 `src/renderer/src/composables/useChatSessions.spec.ts`（17 例）、`src/renderer/src/composables/chatLongSessionFlow.spec.ts`（4 例），扩展 `MessageList.spec.ts`（+3）与 `useChatView.spec.ts`（+1），共新增 25 个用例、2 个 spec 文件。
- 定向验证：Chat、i18n、生命周期压力、SQLite/retention 等 14 个文件/119 例通过；`npm run typecheck`、改动文件 ESLint/Prettier 通过。合并 DX-01/MCP-02 后的全量回归见执行任务清单（最终 **337 文件 / 2279 用例**）。
- 未启动真实 Electron 做长会话交互或内存曲线；jsdom/无 DOM 测量不能替代真实渲染布局/堆分析；未做 UI 截图。

## 5. 残留与边界

- 显式全量操作（发送、压缩、流恢复、导出、分叉、Recipe）补齐后仍会把完整消息数组驻留；未实现发送后释放旧页、会话级 LRU 或会话失活自动回收。KeepAlive 失活期间已加载数组仍保留。
- 问题栏只覆盖已加载消息；没有按问题序号直接加载页面或新增全历史问题索引 IPC。`SearchModal`/侧栏搜索仍走主进程 FTS 覆盖完整持久历史；导出/分叉需要先补齐。
- `MessageList` 仍是“60 条窗口 + 展开”而非虚拟滚动；跳转到很早的问题会按现有 `revealMessage` 展开已加载消息，10,000 条展开的 DOM/耗时边界仍存在。
- 仅提供按钮加载更早，不自动在滚动到顶部时加载。
- 没有额外人为页数上限：超大历史会按游标逐页补齐到 `hasMore=false`，依赖响应游标单调性；若游标异常会失败且不标记完整。
- 流式占位修复仍要求完整加载；首批部分窗口中陈旧流式标记的自动修复未新增，遵循现有 pendingStream/恢复路径。
- 未改 retention；主进程自动会话清理策略与 UI 分页仍为独立边界。
