# AI 助手模块约束

## 核心循环

- 单 Agent 循环位于 `src/main/services/agent/chat.ts`：可选规划器（输入 ≥ 8 字符）→ ReAct 流式循环 → 工具结果反思 → 执行总结；上限来自配置（`ai_agent_max_iterations` 20、`ai_agent_timeout_min` 5、`ai_agent_plan_steps` 8、`ai_agent_parallel_tools` 4 默认），终止原因 `goal_reached | cancelled | max_steps | timeout | error`
- 新流式事件必须同时实现主进程发射端与 `Chat.vue` 的 `handleStreamChunk`；事件种类：`thinking`、`content`、`phase`、`tool_start`、`tool_end`、`status`、`plan`、`reflection`、`summary`、`usage`、`progress`、`deadline`；状态/通知负载携带 `{ text, source }`（`model | tool | system`）供 UI 分组；`phase` 负载为 `{ phase, text, at, iteration? }`，供运行状态栏显示当前阶段与轮次
- 系统提示只保留全局规则与安全约束，领域细节交给工具 schema；`SYSTEM_PROMPT` 保持在 1200 字符/900 tokens 内，由 `agent/prompts.spec.ts` 守卫；MCP 连接器在 core 模式通过 tool-search 按需加载

## 轮次预算与截止

- 轮次预算在 `services/agent/budget.ts`：`computeIterationBudget` 取 `max(计划步数 + 4, ceil(上限 × 0.7))`，下限 6，封顶 `ai_agent_max_iterations`；重规划后直接提升到配置上限，预算不回缩；工具自动晋升后的重试轮不消耗预算；已用轮次达到 80% 时向模型注入一次收束提醒
- 任务截止时间统一并入 `shouldStop`（模型流、工具批次、规划请求都会中止），审批等待时长不计入截止时间；超时后仍执行一次无工具收尾总结（`TIMEOUT_FINAL_PROMPT`），停止操作会立即结算该请求的全部待审批项

## 审批生命周期

- 审批对渲染层完全可见：`chatApprovalRequest` 携带 `expiresAt`/`timeoutMs`（卡片倒计时），主进程无论允许、拒绝、超时还是随停止结算都必须推送 `chatApprovalResolved { approvalId, reason }`，reason 为 `allowed | denied | timeout | cancelled`，卡片据此区分「已超时未确认」与「已随任务停止」
- `approval_needed` 通知每次运行最多一次，且仅窗口不在前台时触发，点击直达对应会话
- `allow_session`（UI「本次运行允许」）只在当前一次 `chatStream` 运行内有效，下一次运行重新审批，不是跨请求会话级 grant；`allow_always` 才写 `ai.agent.tool_grants` / `ai.agent.mcp_tool_grants`。表单/文案不得暗示更宽作用域。`allowedTools` 仅表示工具名白名单（如子代理收窄），审批授权键与持久授权只能由主进程维护，渲染层不得把会话白名单或审批 key 作为 `allowedTools` 传入

## 运行感知（渲染层）

- `composables/chatAttention.ts` 的 `{ running, approvals, unread }` 统一驱动：标题栏提醒胶囊与侧栏 `/chat` 角标只读这一份状态；会话运行中显示转圈、非当前会话完成计未读
- 主进程在准备上下文、规划、等待模型、执行工具、检查进度、整理回复与整理记忆时发送 `phase` 阶段事件；渲染层额外在压缩历史、思考/生成回复和恢复连接时更新阶段。阶段切换记录到 `runTrace.timings`（`runTrace.addTiming`），聊天页运行状态栏显示当前阶段与轮次，运行轨迹详情展示各阶段耗时
- 支持多个会话同时运行：每个运行由 `requestId` 独立持有监听器、流式分片缓冲、阶段/截止状态与待审批项；切换会话不会阻塞、停止或串台更新后台运行。`pendingStream` 以列表持久化全部进行中的请求，恢复时逐个校验活跃状态；发送时捕获会话的 provider/model 与审批模式，后台运行不随当前会话选择变化。侧栏与标题栏按各会话运行消息和待恢复请求汇总运行态；停止、暂停与补充指令只作用于当前会话
- 渲染层 `useChatStream` 按当前会话派生运行态（`sessionLoading` / `currentRequestId` / `runPhase`）；附件与文本草稿按会话写入 `chat_view_state.draftAttachments/drafts`，发送前先落盘助手占位消息，刷新后可识别并恢复进行中的回答
- 异常终止（`timeout | max_steps | error`）摘要默认展开并提供「重试」「调整轮次与时长」（跳转 `/settings?tab=assistant`），停止后消息标注「已停止 · 可继续」，无菜单/弹窗时 Esc 直接停止

## 服务商与模型

- 服务商实现位于 `src/main/services/ai/providers/*`；每个服务商是 `services/ai/registry.ts` 的一个条目（元数据、能力、`autoPriority`、`contextWindow`、`Provider` 类），`PROVIDER_TYPES` / `PROVIDER_INFO` / `AUTO_PRIORITY` 由注册表派生；思考支持规则只在 `services/ai/thinking.ts`（`THINKING_RULES`），`capabilities.ts` 仅做兼容 re-export；OpenCode Zen/Go 模型清单拆为 `catalogs/base.ts` + `zen.ts`/`go.ts` 覆盖层；`getProvider()` 每次返回新实例（禁止共享可变实例）
- 服务商目录读取走 `getAvailableProvidersCached(config)`：按配置对象身份与 provider 环境变量存在性缓存，返回 `structuredClone`；不得靠原地修改配置对象期待失效，新增 provider 环境键需同步缓存签名并补守卫（`aiProviders.spec.ts`）
- 思考参数是服务商私有的，改动只在对应 `providers/*` 的 `applyThinkingOptions` 内进行：bailian `enable_thinking`；zhipu `glm-5.3` 恒 `thinking.type=enabled` + `reasoning_effort`，旧 GLM `enabled|disabled`；moonshot Kimi K3 仅 `reasoning_effort`（省略 temperature，固定 1.0）；minimax M3 `adaptive|disabled` + `reasoning_split: true`（M3.1-Flash 仅 adaptive + `reasoning_effort`）；volcengine/deepseek `thinking.type=enabled|disabled`。DeepSeek/MiniMax/Kimi 要求 assistant 工具调用回合回传 `reasoning_content`；OpenAI GPT-6 仅支持 function tools 且强制 `reasoning_effort=none`（发送工具时自动应用）
- Anthropic 走原生 `/v1/messages` 协议（`AnthropicProvider`）：历史转 system + content blocks（`text`/`image` base64 或 URL/`tool_use`/`tool_result`），工具转 `{name, description, input_schema}`，恒发 `max_tokens`，头用 `x-api-key` + `anthropic-version`（无 `Authorization`/temperature）；流式解析 `content_block_start/delta/stop`（`text_delta` / `thinking_delta` / `input_json_delta`）与 `message_start/delta` 用量；`BaseProvider` 暴露 `createStreamState()` / `handleStreamLine()` 供各协议 SSE 解析
- 上下文窗口（`getContextWindow` 兜底，可按模型 `contextWindow` 覆盖）：bailian/moonshot/deepseek 1000000，zhipu/minimax 204800，volcengine 262144；内置目录按厂商文档设每模型值
- 用量统计经 `tokens.ts` 的 `estimate*Tokens` / `normalizeUsage` 归一化（规划器与每次循环迭代汇总进 agent 状态，只有 Bailian 开启 `stream_options.include_usage`，其余回退本地估算并标记 `estimated`）；`retry.ts` / `fallback.ts` 处理退避与备用模型，fallback 链每会话构建一次（`modelChain`）并在迭代间复用
- 本地服务商（Ollama、LM Studio）无密钥（`requiresApiKey: false`，空密钥省略 `Authorization`）
- 文本形式工具调用统一由 `providers/localToolAdapter.ts` 提供，覆盖所有服务商（OpenAI 兼容、Anthropic、本地/兼容模型等）：识别 `<tool_call>` JSON、围栏 JSON、整段 JSON、XML 根标签（`<tool-name><param>value</param></tool-name>`）、Qwen3 风格 `<tool_call><function=…><parameter=…>…</parameter></function></tool_call>`、Anthropic 风格 `<function_calls><invoke name=…><parameter name=…>…</parameter></invoke></function_calls>`、MiniMax `<minimax:tool_call><invoke …>`、DeepSeek DSML 风格 `<｜DSML｜ calls><｜DSML｜ invoke name=…><｜DSML｜ parameter name=… string="true">…</｜DSML｜ parameter></｜DSML｜ invoke></｜DSML｜ calls>`（支持全角 `｜`/半角 `|` 及 parameter 类型提示）及直接 `<function>`/`<invoke>`/`<tool_use>` 块。XML 根标签按本轮提供的工具名与内置 `TOOL_METADATA` 匹配（非空工具列表合并内置名称以兼容自动晋升；无列表用内置名称；显式空列表不解析），显式包裹标签支持任意动态工具名；参数支持实体/属性/自闭合/嵌套/重复/CDATA，并按 JSON Schema 把 `integer`/`number`/`boolean`/`array`/`object` 转成目标类型。未知根标签、未闭合或无法解析的标记保持原样
- `BaseProvider.parseResponse/chat/chatStream`、`finalizeStreamedToolCalls` 与 `AnthropicProvider.parseResponse` 统一做文本调用归一化；流式 `content` 经 `createToolCallContentGate` 过滤根标签、显式包裹标签、DSML 标签、`<tool_call>` JSON 与围栏 JSON，避免原始标记进入聊天消息；`chatModelRuntime` 对非 `BaseProvider` 的测试/自建 provider 补同样的流式 gate 与结果兜底。风险分类、审批、工具白名单、沙箱与上下文不可信包装不变。详见 [嵌入工具调用兼容报告](../../docs/engineering-baselines/embedded-tool-calls.md)
- 对话页服务商/模型选择立即写入当前会话的 `provider` / `model`，并同步 `config.ai.provider` 与 `config.ai.models[provider].default`；审批模式写入 `config.ai.agent.tool_policy`，“仅对话”写入 `config.ai.agent.chat_only`，重启后恢复

## 上下文压缩

- `agent/contextCompress.ts` 的 `compressChatContext` 在发送前按窗口用量触发（`ai_compress_threshold` 默认 70%），保留最近 `ai_compress_keep_recent`（默认 6）条可见消息，其余摘要，并持久化 `session.context = { summary, upToIndex, beforeTokens, afterTokens, compressedAt }`；不得进入流式路径

## 长会话消息加载与保存

- Chat 打开/切换只加载最新 60 条（`limit=60`）；“加载更早消息”按 `beforeSeq` 每次补 60 条；全量补齐（发送、压缩、导出、分叉、Recipe、流恢复等显式操作前）使用 `limit=200` 循环至 `hasMore=false`。`messagesLoaded` 只表示完整历史已加载，不用它表示已加载首批
- `useChatSessions` 的未完整会话绝不能在 `chatSaveSession` payload 中携带 `messages`（主进程按数组下标差量删除）；`serializeSession` 删除所有临时加载字段并按 `messagesLoaded` 决定发送消息。`ensureSessionMessages`/`loadOlderMessages` 必须有卸载、切换 generation 与游标推进/空页保护，未完整时不得写状态或提示已卸载组件的错误
- 问题定位栏只覆盖当前已加载消息；新增按问题跨未加载历史定位需单独 IPC 设计。搜索走主进程 FTS，不依赖 renderer 已加载数组；导出/分叉等必须先确保完整
- 细节、测量与残留见 [LIFE-03 报告](../../docs/engineering-baselines/chat-long-session-residency.md)

## 行为配置

- 人设（≤ 4000 字符）、温度（`null` = 服务商默认）、分场景模型（`planner` / `compression`，`provider:model`）、工具策略 `all | high-risk | auto`（含旧值别名）、agent 运行上限、工具结果预算与 `AI_PRESETS`（省钱 / 长任务 / 严格审批）以 `src/shared/aiBehavior.ts` 为准（含长度上限、旧值兼容与 `normalize*`）；新增枚举/默认值只改这里；就地 AI（`ai/inline.ts`）与对话共用同一份行为配置
- AI 请求超时默认 120 秒（设置预设 30/60/120/300，合法范围 10–600）；配置版本 v4 迁移会把旧默认值 60 秒一次性提高到 120 秒，用户仍可自行调回
- 可调运行参数：`ai.retry { attempts 0–5, base_delay_ms 200–5000 }` 由 `ai/retry.ts` 消费（配置层校验），`ai.usage.show` 控制聊天页用量显示；日志级别 `app.log_level` 经 `shared/logLevels.ts`（`LOG_LEVEL_VALUES` / `LOG_LEVEL_OPTIONS` / `normalizeLogLevel`）规范化，并由 `utils/logger.ts` 的 `applyLogLevel` 在配置加载与保存时应用

## 工具风险、审批与快照

- 工具风险分级与审批在 `services/agent/toolPolicy.ts`：新内置工具必须在 `classifyToolRisk` 中登记（未登记工具默认按写入处理并触发审批），按 `needsApprovalForPolicy` 门控；文件写入先出 dry-run 预览（`agent/toolPreview.ts`），并生成可回滚快照（`agent/snapshots.ts`），运行记录在 `agent/runTrace.ts`
- 远程 MCP 工具不可信自报风险：所有 `mcp__server__tool` 统一按 `destructive` 处理，`readOnlyHint` 只可作展示，不能降低审批；`all`/`high-risk` 必须审批（或已有 grant），`auto` 是显式免审批模式。新 MCP 工具不要改成只读/写入分级，除非同时定义可信的来源与威胁模型
- MCP 执行层必须兜底审核 Agent 审批信号（`extensions/skills/mcpExecution.ts` 的 WeakMap，按 runtime+具体工具名登记）：直接 `executeSkill`、`skills-execute` IPC、本机 MCP Server `custom_tools` 等非 Agent 路径不得直达 `callMcpTool`；`skills-execute` 的 MCP 调用会在执行层失败。不得用可伪造的 runtime 布尔字段替代此守卫
- `run-command` 在「自动执行」策略下直接执行，其他策略下每次调用逐次审批；白名单包含 npm/pnpm/yarn 脚本、npx、只读 git 与常用校验工具；npx 会自动获取缺失的 npm 包，缺失的 tsc/eslint/prettier/vitest/jest 会通过 npx 自动安装运行，系统级工具链（npm/npx/node/git/python 等）缺失时只返回提示而不下载安装；子进程继承应用代理环境变量，仍拒绝 shell 元字符、工作区外绝对路径与 npm 依赖安装

## 工具并行与文件地图

- 同一轮工具并行由 `services/agent/toolExecution.ts` 调度：全只读批次并行度翻倍（上限 8）；文件作用域取自 `toolWriteScope`，同一路径的读/写与写/写互斥，无法确定作用域的写工具（通配）独占运行
- 每次 file-ops 读取由 `services/agent/fileMap.ts` 记入会话文件地图（单文件与批量都记录，写入/移动/删除会失效对应条目），file-ops `map` 操作只返回常量大小的已读文件清单（最多 40 条，最多保留 60 个文件）

## 工具加载策略

- `ai.agent.tool_loading`（`core | all`，默认 `core`）定义在 `shared/aiBehavior.ts`：`core` 模式每轮只携带 `CORE_TOOL_NAMES` 与已激活工具（最多 12 个，预算为上下文窗口的 20%），其余工具与 MCP 连接器由内置 `tool-search` 技能按关键词检索激活，模型直接调用未加载工具时会自动晋升并提示重试
- 目录检索与裁剪逻辑在 `services/agent/toolCatalog.ts`；显式传入 `options.tools`（如子代理）时强制 `all`，并通过 `allowedTools` 在执行层再次拒绝越权工具；子代理（只读调查，最多 6 轮内层）只接收只读工具定义
- 需要常驻的内置工具必须登记进 `CORE_TOOL_NAMES`

## 工具结果

- 工具输出由 `agent/toolResults.ts` 按预算截断/分页（预算与保留条数取自 `ai_tool_result_*`），截断内容可通过 `result-read` 技能分页读取

## 记忆、工作区与知识库

- 长期记忆 `agent/memory.ts`（memory/ 模块化实现，含 `searchKnowledge` 知识库索引：`knowledge_files` + `knowledge_files_fts`，trigram、SHA-1 签名刷新、64 MB 上限、LIKE 兜底）；知识检索命中附加结构化引用 `{id, path, label, sourceLabel, line, excerpt, score}`，`ChatResultCard` 渲染知识库引用（含「索引不完整」标签），`KnowledgeSources` 显示行号，会话 Markdown 导出包含引用
- 知识库按文件增量索引：索引状态保存 `sourceSignature`、`complete`、`indexedBytes` 与逐文件 `files`（路径、大小、mtime、来源与内容字节数）；只读取变更/新增文件，移除文件时同步删除 `knowledge_files` 与 FTS 行（`knowledgeRepository.syncKnowledgeIndex`）。来源集合变化、上次索引不完整/部分、读取失败、二进制内容或超出 64 MB 上限时回退全量重建，保证与旧行为一致
- 可选本地嵌入（默认关闭，配置项 `memory.local_embedding` 可在知识库页面开关，环境变量 `NTOOLBOX_KNOWLEDGE_LOCAL_EMBEDDING=1|true|on` 优先覆盖，不引入模型或新依赖）：`memory/embedding.ts` 把英文/标识符词与 CJK 2/3-gram 哈希为 96 维归一化向量；开启后参与命中重排，并在命中数少于 `topK` 时用 `knowledgeRepository.listKnowledgeFiles()` 做向量兜底，结果附带 `embeddingScore`，`index.localEmbedding` 标记是否启用。关闭时检索流程与返回结构保持原样
- 工作区 `agent/workspace.ts`（含 Git worktree 管理技能 `skills/builtin/git-worktree`；linked worktree 元数据来自该模块）；Office 生成走 `skills/builtin/word|ppt|excel`（向工作区输出 DOCX/PPTX/XLSX）；网页抓取走 `skills/builtin/web-fetch`
- 外部内容提示注入标记（`agent/promptSafety.ts`）按不可信数据处理

## 通知

- 长任务结束、图床上传、备份等结果提醒统一走 `services/notifications.ts` 的 `notify(key)`（键：`upload_done`、`backup_done`、`update_found`、`agent_done`、`approval_needed`、`scheduled_task_done`、`budget_alert`，均可在设置开关，归一化在 `shared/notifications.ts`）；`agent_done` 按终止原因给出 success / warning / error 级别并携带 `/chat?session=…` 目标，通知中心与系统通知点击后都跳转到该会话

## 评估基线

- `src/shared/agentEval.spec.ts` 用 12 个固定场景走内存 run trace，按 `shared/traceEval.ts` 的 `evaluateRunTrace` 断言 `EVAL_BASELINE` 最低分；场景集必须精确匹配（afterAll 校验）；`npm run eval` 只跑该套件；仅在有意改变行为时更新阈值。当前包含 MCP 审批拒绝、超时、已有 grant 与结果提示注入场景
