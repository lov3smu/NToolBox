# AI 助手文本形式工具调用兼容

> 日期：2026-12-23　｜　状态：已完成（缺陷修复 + 跨服务商扩展 + 工作区门禁修复）　｜　相关规则：[ai-agent.md](../../.agents/rules/ai-agent.md)　｜　实现：[localToolAdapter.ts](../../src/main/services/ai/providers/localToolAdapter.ts)

## 1. 现象

用户反馈 AI 助手聊天在需要查找文件/命令能力时，回复了原始标记而不是执行工具：

```xml
<tool-search>
<query>文件读取 检索 编辑 写入 命令执行</query>
</tool-search>
```

预期行为是调用 `tool-search`（参数 `query` 为该字符串），下一轮再使用已加载的 `file-ops` 等工具；该 XML 不应作为助手正文显示，也不应进入下一轮消息上下文。随后要求把兼容扩展到其他模型服务商，并修复当前工作区的全部门禁错误。

## 2. 根因

- `LocalProvider` 的 `localToolAdapter` 原先只识别 OpenAI 原生 `tool_calls`、`<tool_call>JSON</tool_call>`、围栏 JSON、整段 JSON 及本地数组/字段包装；不识别 `<工具名><参数>值</参数></工具名>` 这种 XML 根标签调用形式，因此 `<tool-search>…</tool-search>` 作为普通文本返回。
- 聊天主循环只消费 `result.tool_calls`，因此文本里的调用不会执行。
- 即使适配器在流结束后剥离标记，原始 `content` 增量已经通过 `onChunk` 发到渲染层；渲染层只保留自己的 `rawContent`，不会用最终 `result.content` 替换，因此用户仍会看到原始标记。
- 该缺陷不区分服务商：只要模型把调用文本化且服务商未返回原生 `tool_calls`，就需要文本回退和流式过滤。后续确认其他厂商/本地模板还有 Qwen3、Anthropic、MiniMax 等文本调用方言需要纳入同一适配层。

## 3. 修复

### 3.1 文本工具调用解析（`localToolAdapter.ts`）

- XML 根标签：`<tool-name><param>value</param></tool-name>` 形式。根标签名按本轮提供的工具名与内置 `TOOL_METADATA` 匹配（传入非空工具列表时合并内置名称，以兼容未加载工具自动晋升；无列表时用内置名称；显式空列表不解析）。支持属性/自闭合、子元素参数、嵌套对象/数组、重复参数（数组）、XML 实体/数字实体、CDATA、根节点内 JSON 对象，并按工具参数 JSON Schema 把 `integer` / `number` / `boolean` / `array` / `object` 从字符串转换为目标类型。
- 新增显式包裹方言（不要求名字在内置白名单中，以支持动态 MCP/自定义工具）：
  - Qwen3：`<tool_call><function=工具名><parameter=参数名>值</parameter></function></tool_call>`，同时支持 `<function name="…">` / `<parameter name="…">` 标准 XML 写法；
  - Anthropic 文本模式：`<function_calls><invoke name="…"><parameter name="…">值</parameter></invoke></function_calls>`，支持一个包裹内多次 `invoke`；
  - MiniMax：`<minimax:tool_call><invoke name="…"><parameter name="…">…</parameter></invoke></minimax:tool_call>`；
  - DeepSeek DSML：`<｜DSML｜ calls><｜DSML｜ invoke name="…"><｜DSML｜ parameter name="…" string="true">…</｜DSML｜ parameter></｜DSML｜ invoke></｜DSML｜ calls>`（竖线兼容全角 `｜` 与半角 `|`，`calls`/`call`/`function_call` 归一化为 `tool_calls`/`tool_call`，`parameter` 支持 `string`/`integer`/`number`/`boolean`/`array`/`object` 类型提示）；
  - 直接出现的 `<function>` / `<invoke>` / `<tool_use>` 调用块；
- 上述函数块与直接块均可携带嵌套参数、属性参数（`value` 等）与 CDATA。
- 包裹在 Markdown 围栏（包括 ` ```xml `）中的可识别 XML/包裹调用会连同围栏一并清理；围栏 JSON 继续由既有解析路径处理。
- 既有 `<tool_call>` JSON、围栏 JSON、整段 JSON/数组/`tool_calls` envelope 及原生 `tool_calls` 合并逻辑保持；新增 `extractXmlToolCallsFromContent`、`applyEmbeddedToolCallsToResult`、`createToolCallContentGate` 等导出，`extractLocalToolCallsFromContent(content, existing, toolRefs)` 合并所有文本格式。
- 未知根标签、未闭合标签、无法解析出参数的根节点保持原文，不执行、不删除；显式包裹块只有解析出调用时才移除，解析失败按原文留下。

### 3.2 所有服务商与 Agent 接入

- `BaseProvider.parseResponse` 直接做文本调用归一化（工具列表为显式空数组时跳过），`chat`/`chatStream` 再兜底归一化；新增 `BaseProvider.finalizeStreamedToolCalls`，让 `chatStreamOnce` 结束阶段也使用同一规则。因此所有 OpenAI 兼容与继承 `BaseProvider` 的服务商（OpenAI、DeepSeek、Bailian/Qwen、Zhipu、Moonshot/Kimi、MiniMax、Volcengine、Google、Mimo、Opencode、Custom、本地 Ollama/LM Studio 等）自动获得文本回退。
- `AnthropicProvider.parseResponse` 保留原生 `tool_use`/thinking/usage 解析，同时叠加文本回退（支持根 XML、Qwen3、function_calls 等）。
- `LocalProvider.parseResponse` 委托基类，流式 `finalizeStreamedToolCalls` 保持本地兼容并透传工具列表；工具列表为空时流式不做文本解析。
- `chatModelRuntime.runAgentModelRequest` 对非 `BaseProvider` 的测试/自建 provider 也包装内容 gate 和结果归一化；`runChatWithFallback` 的非流式结果同样归一化。
- 风险分级、审批、`allowedTools` 白名单、执行层 MCP 守卫、纯本地策略和不可信结果包装均未改动；解析出的调用仍走既有 `requestToolApproval` / `executeSkill`。

### 3.3 流式内容过滤

- `createToolCallContentGate(toolRefs, onContent)` 对 provider 的 `content` 增量处理：普通文本立即转发；遇到工具根标签、显式包裹标签（`tool_call` / `tool_calls` / `function_calls` / `minimax:tool_call` / `function` / `invoke` / `tool_use`）、DeepSeek DSML 标签（`<｜DSML｜ calls/invoke/parameter>`）或围栏代码块时暂存，待闭合后用完整提取器确认，能解析出工具调用的块吞掉，否则按原文转发。
- 支持开始/结束标签、参数、属性跨任意分片（含 DSML 标签在 `<｜DSML｜` 内部被切分的情况）；未闭合标记在流结束时原样吐出；能识别并过滤 `<tool_call>` JSON、Qwen3/Anthropic/MiniMax/DSML 包裹以及围栏 JSON；`thinking` 等其他事件不拦截。
- 过滤器在 `BaseProvider.chatStream` 的每次尝试内独立创建与释放，避免重试间串内容；`chatModelRuntime` 对非 `BaseProvider` provider 同样按请求包装后释放。
- 渲染层不需要改模板：真实聊天流在进入 IPC 之前已过滤，最终 assistant 消息只包含说明文字；工具调用通过既有 `tool_start`/`tool_end` 事件展示。

### 3.4 同步修复工作区已有门禁错误

本轮同时修复了与 XML 无关、但导致全量门禁不绿的问题：

- `shared/skillDraft.ts`：未提供 `parameters` 时补齐默认对象 schema（修复 prompt 模板草稿校验失败）；清理 `serialized` 无用赋值/ `handlerSource` 可常量等 lint；类型签名参数避免未使用告警。
- `main/services/extensions/skillDrafts.ts`：允许最多两轮 AI 修复重试（与“无法修复草稿”用例一致）；`discardSkillDraft` 在目录不存在时返回失败；显式 `any` 标注 `runOneShotAi`/`runSkillInSandbox` 返回值；`loadDraft` 路径变量清理 lint。
- `skillDrafts.spec.ts` 的默认安装 mock 改为真实复制草稿文件并遵循 `overwrite`，与授权哈希读取路径一致。
- `shared/systemTools.ts`、`main/services/systemTools.ts`、`web-fetch`/`network-diagnostics` handler、`shared/skillDraft.ts`：修复 no-useless-assignment、未使用参数/导入、多余空行、prefer-const；运行 `npm run format` 格式化剩余未格式化文件。

### 3.5 会话授权键误作工具白名单

- 现象：用户确认「总是允许」工具后，后续聊天模型不再获得任何工具定义（系统提示为空工具列表），模型只能输出 DSML/XML 文本调用，而适配器在显式空工具列表下按设计跳过解析，调用无法执行。
- 根因：渲染层把会话的 `toolAllowlist`（存放 `file-ops:write`、`tool-search:*` 等审批授权 key）直接作为 `allowedTools` 传给 `chatStream`；主进程按工具名匹配该白名单后把全部工具过滤掉。审批授权语义已完全由主进程的运行级/持久 grant 维护，渲染层会话白名单既多余又与工具名白名单语义冲突。
- 修复：`useChatStream` 不再把 `session.toolAllowlist` 写入 `allowedTools`，也停止在审批响应时向会话追加授权 key；`allowedTools` 仅保留工具名白名单（子代理收窄）语义。主进程过滤、风险分类、授权发放与执行层校验均未放宽。
- 回归：`chatSendFlow.spec.ts` 新增两条用例，覆盖旧会话携带 `toolAllowlist` 时 `chatStream` 不下发 `allowedTools`，以及 `allow_session`/`allow_always` 响应不写会话白名单、仅转交主进程处理。

## 4. 覆盖与验证

测试文件（本轮新增或扩展）：

- `src/main/services/ai/providers/localToolAdapter.spec.ts`（23 例）：覆盖报告原文 XML、多调用/说明文字/实体/内联 JSON、schema 类型转换与白名单、属性/自闭合/动态 MCP 名称、结果合并、原始流式 XML gate；新增 Qwen3 function/parameter（含标准 XML 写法）、Anthropic function_calls/invoke、MiniMax 包裹、DeepSeek DSML calls/invoke/parameter（含类型提示与跨分片 gate）、直接 invoke、直接 Qwen 函数、包裹/围栏 gate 等用例。
- `src/main/services/ai/providers/baseProvider.spec.ts`（24 例）：OpenAI/DeepSeek 的直接 `parseResponse` 文本回退、Anthropic 文本 + 原生 `tool_use` 合并、OpenAI/OpenCode Go 路径流式包裹过滤（含 DeepSeek DSML）。
- `src/main/services/ai/providers/LocalProviders.spec.ts`（4 例）：本地服务商非流式/流式 XML 路径与事件过滤。
- `src/main/services/agent/agentLoop.spec.ts`（26 例）：content 中的 XML/DSML 调用实际执行，下一轮 assistant 消息只保留结构化 `tool_calls`。
- `src/main/skills/builtin/tool-search/toolSearch.spec.ts`（2 例）：DSML 解析后的 `tool-search` 参数经真实处理器匹配并激活 `file-ops`，以及非核心工具激活、空查询与 all 模式。
- `src/shared/skillDraft.spec.ts`（7 例）、`src/main/services/extensions/skillDrafts.spec.ts`（10 例）：全部恢复正常。
- `src/renderer/src/composables/chatSendFlow.spec.ts`（新增 2 例）：确认旧会话授权键不会作为 `allowedTools` 下发，审批响应不写会话白名单。

最终门禁（本机）：

```text
npm test                     # 365 files / 2494 tests passed
npm run typecheck            # passed
npm run lint:check           # passed
npm run format:check         # passed
npm run check:structure      # passed（tests/projectStructure.spec.ts 14 例）
npm run check:docs           # passed，计数已同步为 365 files / 2494 cases
npm run eval                 # passed（agentEval 12 例）
npx electron-vite build      # passed
npm run test:e2e             # passed（隔离 XDG/临时目录/CDP 随机端口）
```

`npm run build:linux` 的 electron-builder 安装包打包在环境内等待超过 10 分钟未能完成，已中止；未观察到编译错误，`electron-vite build` 产物与 CDP 冒烟均正常。

## 5. 限制与说明

- 文本格式支持范围为：根标签 XML、`<tool_call>` JSON、围栏/整段 JSON、Qwen3 function/parameter、Anthropic function_calls/invoke、MiniMax `<minimax:tool_call>`、DeepSeek DSML 标签方言（`<｜DSML｜ calls/invoke/parameter>`，含类型提示）及直接 function/invoke/tool_use 块。未实现 Mistral `[TOOL_CALLS]`、Llama `<|python_tag|>`、Gemini 专有文本格式及其他任意特殊 token；原生工具调用协议仍优先，未改动。
- 根标签 XML 受工具名白名单限制；显式包裹/JSON 协议按格式识别，名称可来自动态 MCP/自定义工具。所有调用仍经过 `allowedTools` 与审批/风险分类。
- 显式包裹样式与围栏 JSON 具有较强标记含义，但若模型在普通说明/代码示例中输出完整可解析的工具包裹，仍会被识别为工具调用；没有跳过 Markdown 围栏中的 XML 示例（`thinking` 不解析）。
- 显式空工具列表在 provider 路径中不启用文本回退；直接调用适配器未传工具列表时，根 XML 使用内置 `TOOL_METADATA` 名称，JSON/显式包裹不受此限制。
- 未连接真实外部/本地模型在 Electron 聊天窗口做人工对话复现；验证覆盖纯函数、跨 provider 解析/流式路径、Agent 循环、构建与隔离 CDP 冒烟。未新增依赖、IPC 契约、数据库迁移或 UI 模板。

## 6. 文件清单

- `src/main/services/ai/providers/localToolAdapter.ts`
- `src/main/services/ai/providers/BaseProvider.ts`
- `src/main/services/ai/providers/AnthropicProvider.ts`
- `src/main/services/ai/providers/LocalProviders.ts`
- `src/main/services/agent/chatModelRuntime.ts`
- `src/main/services/ai/providers/localToolAdapter.spec.ts`
- `src/main/services/ai/providers/baseProvider.spec.ts`
- `src/main/services/ai/providers/LocalProviders.spec.ts`
- `src/main/services/agent/agentLoop.spec.ts`
- `src/main/skills/builtin/tool-search/toolSearch.spec.ts`
- `src/renderer/src/composables/useChatStream.ts`、`src/renderer/src/composables/chatSendFlow.spec.ts`
- `src/shared/skillDraft.ts`、`src/main/services/extensions/skillDrafts.ts`（及对应 spec 的测试夹具）
- `.agents/rules/ai-agent.md`、`tests/AGENTS.md`
- `docs/engineering-baselines/embedded-tool-calls.md`
