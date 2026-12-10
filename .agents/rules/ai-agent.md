# AI 助手模块约束

## 核心循环

- 单 Agent 循环位于 `src/main/services/agent/chat.ts`：可选规划器（输入 ≥ 8 字符）→ ReAct 流式循环 → 工具结果反思 → 执行总结；上限来自配置（`ai_agent_max_iterations` 20、`ai_agent_timeout_min` 5、`ai_agent_plan_steps` 8、`ai_agent_parallel_tools` 4 默认），终止原因 `goal_reached | cancelled | max_steps | timeout | error`
- 新流式事件必须同时实现主进程发射端与 `Chat.vue` 的 `handleStreamChunk`；事件种类：`thinking`、`content`、`tool_start`、`tool_end`、`status`、`plan`、`reflection`、`summary`、`usage`、`progress`、`deadline`；状态/通知负载携带 `{ text, source }`（`model | tool | system`）供 UI 分组
- 系统提示只保留全局规则与安全约束，领域细节交给工具 schema；`SYSTEM_PROMPT` 保持在 1200 字符/900 tokens 内，由 `agent/prompts.spec.ts` 守卫；MCP 连接器在 core 模式通过 tool-search 按需加载

## 轮次预算与截止

- 轮次预算在 `services/agent/budget.ts`：`computeIterationBudget` 取 `max(计划步数 + 4, ceil(上限 × 0.7))`，下限 6，封顶 `ai_agent_max_iterations`；重规划后直接提升到配置上限，预算不回缩；工具自动晋升后的重试轮不消耗预算；已用轮次达到 80% 时向模型注入一次收束提醒
- 任务截止时间统一并入 `shouldStop`（模型流、工具批次、规划请求都会中止），审批等待时长不计入截止时间；超时后仍执行一次无工具收尾总结（`TIMEOUT_FINAL_PROMPT`），停止操作会立即结算该请求的全部待审批项

## 审批生命周期

- 审批对渲染层完全可见：`chatApprovalRequest` 携带 `expiresAt`/`timeoutMs`（卡片倒计时），主进程无论允许、拒绝、超时还是随停止结算都必须推送 `chatApprovalResolved { approvalId, reason }`，reason 为 `allowed | denied | timeout | cancelled`，卡片据此区分「已超时未确认」与「已随任务停止」
- `approval_needed` 通知每次运行最多一次，且仅窗口不在前台时触发，点击直达对应会话

## 运行感知（渲染层）

- `composables/chatAttention.ts` 的 `{ running, approvals, unread }` 统一驱动：标题栏提醒胶囊与侧栏 `/chat` 角标只读这一份状态；会话运行中显示转圈、非当前会话完成计未读
- 异常终止（`timeout | max_steps | error`）摘要默认展开并提供「重试」「调整轮次与时长」（跳转 `/settings?tab=assistant`），停止后消息标注「已停止 · 可继续」，无菜单/弹窗时 Esc 直接停止

## 服务商与模型

- 服务商实现位于 `src/main/services/ai/providers/*`；每个服务商是 `services/ai/registry.ts` 的一个条目（元数据、能力、`autoPriority`、`contextWindow`、`Provider` 类），`PROVIDER_TYPES` / `PROVIDER_INFO` / `AUTO_PRIORITY` 由注册表派生；思考支持规则只在 `services/ai/thinking.ts`（`THINKING_RULES`），`capabilities.ts` 仅做兼容 re-export；OpenCode Zen/Go 模型清单拆为 `catalogs/base.ts` + `zen.ts`/`go.ts` 覆盖层；`getProvider()` 每次返回新实例（禁止共享可变实例）
- 思考参数是服务商私有的，改动只在对应 `providers/*` 的 `applyThinkingOptions` 内进行：bailian `enable_thinking`；zhipu `glm-5.3` 恒 `thinking.type=enabled` + `reasoning_effort`，旧 GLM `enabled|disabled`；moonshot Kimi K3 仅 `reasoning_effort`（省略 temperature，固定 1.0）；minimax M3 `adaptive|disabled` + `reasoning_split: true`（M3.1-Flash 仅 adaptive + `reasoning_effort`）；volcengine/deepseek `thinking.type=enabled|disabled`。DeepSeek/MiniMax/Kimi 要求 assistant 工具调用回合回传 `reasoning_content`；OpenAI GPT-6 仅支持 function tools 且强制 `reasoning_effort=none`（发送工具时自动应用）
- Anthropic 走原生 `/v1/messages` 协议（`AnthropicProvider`）：历史转 system + content blocks（`text`/`image` base64 或 URL/`tool_use`/`tool_result`），工具转 `{name, description, input_schema}`，恒发 `max_tokens`，头用 `x-api-key` + `anthropic-version`（无 `Authorization`/temperature）；流式解析 `content_block_start/delta/stop`（`text_delta` / `thinking_delta` / `input_json_delta`）与 `message_start/delta` 用量；`BaseProvider` 暴露 `createStreamState()` / `handleStreamLine()` 供各协议 SSE 解析
- 上下文窗口（`getContextWindow` 兜底，可按模型 `contextWindow` 覆盖）：bailian/moonshot/deepseek 1000000，zhipu/minimax 204800，volcengine 262144；内置目录按厂商文档设每模型值
- 用量统计经 `tokens.ts` 的 `estimate*Tokens` / `normalizeUsage` 归一化（规划器与每次循环迭代汇总进 agent 状态，只有 Bailian 开启 `stream_options.include_usage`，其余回退本地估算并标记 `estimated`）；`retry.ts` / `fallback.ts` 处理退避与备用模型，fallback 链每会话构建一次（`modelChain`）并在迭代间复用
- 本地服务商（Ollama、LM Studio）无密钥（`requiresApiKey: false`，空密钥省略 `Authorization`）

## 上下文压缩

- `agent/contextCompress.ts` 的 `compressChatContext` 在发送前按窗口用量触发（`ai_compress_threshold` 默认 70%），保留最近 `ai_compress_keep_recent`（默认 6）条可见消息，其余摘要，并持久化 `session.context = { summary, upToIndex, beforeTokens, afterTokens, compressedAt }`；不得进入流式路径

## 行为配置

- 人设（≤ 4000 字符）、温度（`null` = 服务商默认）、分场景模型（`planner` / `compression`，`provider:model`）、工具策略 `all | high-risk | auto`（含旧值别名）、agent 运行上限、工具结果预算与 `AI_PRESETS`（省钱 / 长任务 / 严格审批）以 `src/shared/aiBehavior.ts` 为准（含长度上限、旧值兼容与 `normalize*`）；新增枚举/默认值只改这里；就地 AI（`ai/inline.ts`）与对话共用同一份行为配置
- 可调运行参数：`ai.retry { attempts 0–5, base_delay_ms 200–5000 }` 由 `ai/retry.ts` 消费（配置层校验），`ai.usage.show` 控制聊天页用量显示；日志级别 `app.log_level` 经 `shared/logLevels.ts`（`LOG_LEVEL_VALUES` / `LOG_LEVEL_OPTIONS` / `normalizeLogLevel`）规范化，并由 `utils/logger.ts` 的 `applyLogLevel` 在配置加载与保存时应用

## 工具风险、审批与快照

- 工具风险分级与审批在 `services/agent/toolPolicy.ts`：新内置工具必须在 `classifyToolRisk` 中登记（未登记工具默认按写入处理并触发审批），按 `needsApprovalForPolicy` 门控；文件写入先出 dry-run 预览（`agent/toolPreview.ts`），并生成可回滚快照（`agent/snapshots.ts`），运行记录在 `agent/runTrace.ts`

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
- 工作区 `agent/workspace.ts`（含 Git worktree 管理技能 `skills/builtin/git-worktree`；linked worktree 元数据来自该模块）；Office 生成走 `skills/builtin/word|ppt|excel`（向工作区输出 DOCX/PPTX/XLSX）；网页抓取走 `skills/builtin/web-fetch`
- 外部内容提示注入标记（`agent/promptSafety.ts`）按不可信数据处理

## 通知

- 长任务结束、图床上传、备份等结果提醒统一走 `services/notifications.ts` 的 `notify(key)`（键：`upload_done`、`backup_done`、`update_found`、`agent_done`、`approval_needed`、`scheduled_task_done`、`budget_alert`，均可在设置开关，归一化在 `shared/notifications.ts`）；`agent_done` 按终止原因给出 success / warning / error 级别并携带 `/chat?session=…` 目标，通知中心与系统通知点击后都跳转到该会话

## 评估基线

- `src/shared/agentEval.spec.ts` 用 8 个固定场景走内存 run trace，按 `shared/traceEval.ts` 的 `evaluateRunTrace` 断言 `EVAL_BASELINE` 最低分；场景集必须精确匹配（afterAll 校验）；`npm run eval` 只跑该套件；仅在有意改变行为时更新阈值
