# NToolBox 代码 Review 与架构梳理报告

- 审查对象：`/home/lov3smu/projects/NToolBox`（v1.3.6，工作区当前状态）
- 审查方式：只读通读 + 定向验证（未修改任何源码、未提交）
- 验证基线：`npx vitest run` → 142 个测试文件 / 1265 个用例全部通过（5.34s）；ESLint / Prettier 检查通过
- 说明：行号以当前工作区文件为准；部分结论依赖跨文件调用链，已在文中给出关键位置

---

## 0. 结论先行

**总体评价：这是一个工程化程度较高、边界划分清晰的 Electron 桌面工具箱。** 主进程服务化、IPC 契约集中定义、共享枚举下沉到 `shared/`、数据库引擎抽象、AI Agent 工具策略与审批、扩展生命周期、主题/i18n/测试等基础设施都做得比较完整，代码风格统一，测试全绿。

主要风险不在“架构散乱”，而集中在四类**信任边界**上：

1. **渲染层不可信输入 → 主进程全能力**：YAML 树视图存在存储型 XSS，叠加“无 CSP + IPC 不校验 sender + 新窗口/导航未拦截”，可升级为调用任意 IPC 的完整能力链。
2. **AI 工具的安全声明与实际执行不一致**：`db-query` 被标为 `read`，但校验只针对“去掉注释后的文本”，实际执行原文；MySQL 可执行注释可直接绕过，等于给 AI 一个无需审批的任意 SQL 通道。
3. **扩展/MCP 的启动信任**：安装插件会静默注册并启动任意 `command` 的 MCP 连接器，没有类似用户技能的审批；MCP SSE 的 `endpoint` 还可把带认证头的请求引到任意主机。
4. **密钥与凭据处理**：密码保险库的主密码不参与密钥派生；`.dbkey` 损坏会被静默重建；失败 SQL 会把含明文密码的语句返回渲染进程；密码生成历史明文存 `localStorage`。

此外有两个**确定性功能缺陷**值得优先修：PostgreSQL/SQLite 事务内查询必崩（事务对象缺 `engine`）；MySQL 脚本执行绕过 SSH 隧道与连接池只读会话。

### 风险总览（按严重程度）

| 级别 | 编号 | 问题 | 关键位置 |
| --- | --- | --- | --- |
| 高 | H-1 | YAML 存储型 XSS + 无 CSP / IPC 无来源校验 / 导航未拦截 | `YamlEditor.vue:141,330-375`、`ipc/index.js:52-65` |
| 高 | H-2 | `db-query` 注释绕过 + 只读分级误标 | `db-query/handler.js:30-38,196`、`toolPolicy.js:92-95` |
| 高 | H-3 | 插件安装自动注册并 spawn 任意 MCP 命令 | `plugins.js:254,375,406`、`shared/mcp.js:128-172` |
| 高 | H-4 | `web-fetch` SSRF：IPv4-mapped IPv6 漏判 + DNS rebinding | `web-fetch/handler.js:25-52` |
| 高 | H-5 | MCP SSE `endpoint` 注入，认证头随请求外送 | `extensions/mcp.js:39-46,325-331,479-492` |
| 高 | H-6 | PG/SQLite 事务内查询必崩 + 失败时不释放连接 | `engines/index.js:45`、`connection.js:293-361` |
| 高 | H-7 | 密码保险库主密码不参与密钥派生；密钥静默重建 | `passwordVault.js:33-88`、`crypto.js:35-38` |
| 高 | H-8 | MySQL 脚本直连：绕过 SSH 隧道/连接池只读 | `database/query.js:265-305` |
| 高 | H-9 | 明文密码进入错误响应；密码历史明文落盘；仓库含真实 DB | `users.js:145/194`、`helpers.js:158`、`PasswordGeneratorDialog.vue` |
| 中 | M-1 | `files.js` 的 `basePath` 为空时路径围栏整体失效 | `ipc/handlers/files.js:73,125,206,252,296` |
| 中 | M-2 | `tool-search` 未登记为只读工具，core 模式下每次搜索都弹审批 | `toolPolicy.js:111-128` |
| 中 | M-3 | PG 占位符无条件转换，破坏 JSONB `?`/`?|`/`?&` | `engines/postgres.js:75`、`shared/sqlPlaceholders.js:43-72` |
| 中 | M-4 | 只读/写入判定只看语句起始动词，CTE 写语句漏判 | `database/helpers.js:38-54,90-99` |
| 中 | M-5 | 导出：CSV 公式注入、SQL 文本方言错配、无主键分页不稳定 | `database/export.js:31-63,143` |
| 中 | M-6 | 技能 `handler`/`promptTemplate` 路径未做目录收敛 | `extensions/skills.js:174-186` |
| 中 | M-7 | 沙箱 HTTP 动作 `redirect:'follow'`，重定向后校验为时已晚 | `extensions/pluginSandbox.js:44-68` |
| 中 | M-8 | CLI 临时服务文件可预测名/跟随符号链接，客户端信任可伪造的 uid 字段 | `cliServer.js:593-658`、`bin/ntb-cli.mjs:153-168` |
| 中 | M-9 | 团队托管配置允许 http 且无签名，可被中间人重定向 AI 服务地址 | `managedProfile.js:177-193`、`shared/managedProfile.js:4-17` |
| 中 | M-10 | 审批“记住”粒度过粗（`run-command:*`、`db-query:*`） | `chat.js:242-252`、`toolPolicy.js` |
| 中 | M-11 | 后台会话的审批不可见；KeepAlive 下全局监听器重复绑定 | `Chat.vue:1426,2784-2864` |
| 中 | M-12 | 数据库查询/分页存在请求竞态，停止按钮可能失效 | `useTabs.js:905-984,1089`、`usePagination.js:84-123` |
| 中 | M-13 | `stopResponse` 无兜底，取消成功后依赖流结束事件复位 | `useChatStream.js:656-664` |
| 中 | M-14 | 提示注入不可信工具集合漏掉 `web-search` | `agent/promptSafety.js:1` |
| 低 | L-1 | 工具结果预算的 `MIN_PREVIEW_CHARS` 可突破剩余预算 | `agent/toolResults.js:10,108-112` |
| 低 | L-2 | 快照恢复只拒绝根路径，清单被篡改可写批准范围外路径 | `agent/snapshots.js:160-195` |
| 低 | L-3 | SQLite worker 异常后只重置 worker，不重置 `opened/mode` | `sqlite/client.js:113-117` |
| 低 | L-4 | 图片上传读取渲染进程给出的任意绝对路径 | `imageHost/index.js:102-121,185-210` |
| 低 | L-5 | `addLimitToQuery` 把字符串/注释中的 `LIMIT` 当成已有上限 | `database/helpers.js:119-125` |
| 低 | L-6 | 快照/事务/上下文压缩等用量与资源记账不完整 | `chat.js:921-928,1100-1108` |
| 低 | L-7 | `git status` 在不受信工作区执行，未禁用 fsmonitor/hooks | `agent/repoMap.js:131-136` |
| 低 | L-8 | `getConfig` 失败回退 `{}`，会把配置读取错误伪装成页面崩溃 | `shared/ipc.js:303` |
| 低 | L-9 | 文档测试统计已过期；ESM 包缺少 `type: module` 提示 | `AGENTS.md`、`package.json` |

---

## 1. 项目形态

### 1.1 技术栈与运行方式

| 维度 | 结论 |
| --- | --- |
| 应用形态 | Electron 桌面应用（`electron` 开发依赖，主进程入口 `out/main/index.js`） |
| UI | Vue 3.4 + Vue Router 4，无 TypeScript，单文件组件 |
| 构建 | `electron-vite` 5 / Vite 7，产物 `out/`，再由 `electron-builder` 打包到 `release/` |
| 主进程 | ESM 源码，构建为 CJS；`electron.vite.config.js` 自动 externalize `package.json` 依赖（已验证产物中 `require("pg")` 等保留） |
| 测试 | Vitest（node 环境），`tests/` 下 142 个文件、1265 个用例 |
| 规模 | `src/` 共 544 个文件；主进程 38,732 行、shared 15,211 行、渲染层 87,751 行、preload 39 行 |
| 页面/工具 | 31 个顶级 view；18 个内置 AI skill |
| IPC | `src/shared/ipc.js` 定义 279 个 channel 与同名 method，preload 全量暴露 |

运行命令：`npm run dev`（开发）、`npm run test`、`npm run lint:check`、`npm run format:check`、`npm run build:{win,linux,mac}`。

### 1.2 依赖情况

- 运行时依赖 7 个：`better-sqlite3`、`electron-log`、`electron-updater`、`js-yaml`、`mysql2`、`pg`、`sudo-prompt`。
- 渲染层主要依赖放在 devDependencies（Vue、CodeMirror、marked、highlight.js、mermaid、mathjax、DOMPurify 等），由 Vite 打包，符合 Electron 项目惯例。
- 未发现 TypeScript、状态管理库或 UI 组件库；样式为设计 token + 原生 CSS。

### 1.3 仓库卫生（影响交付）

- `ntoolbox.db`、`ntoolbox.db-shm`、`ntoolbox.db-wal` 被 git 跟踪，其中包含真实的聊天/剪贴板数据（`git ls-files` 可复现）。
- `.gitignore:13` 的 `**/bin/` 把 `bin/ntb-cli.mjs` 排除了，但 `package.json` 的 `bin` 指向该文件：干净 clone 后 CLI 伴生不可用。
- `package.json` 缺少 `"type": "module"`，直接 `node` 加载 `shared/*.js` 时会出现 MODULE_TYPELESS 警告（构建不受影响）。

---

## 2. 整体架构

### 2.1 进程与 IPC

```
renderer (Vue) ── @/api 包装 ──> preload (window.electronAPI)
      │                                │
      └── shared/ipc.js 契约 <─────────┘
                                       ▼
                         main/ipc/index.js 统一注册
                         handler(event, ...args) → {__ipc, ok, data|error}
```

- `shared/ipc.js` 是唯一契约源：channel 常量 + 方法定义 + 失败回退值；preload 由契约生成，渲染层通过 `@/api` 调用。
- `ipc/index.js:51-65` 统一包装 envelope 和错误日志；**但没有校验 `event.senderFrame` 的来源**。
- 主进程只开了 `contextIsolation: true` / `nodeIntegration: false`（`windows/index.js:67-69,124-126,262-264`），未注册 `setWindowOpenHandler` / `will-navigate`，渲染页 `index.html` 也没有 CSP。

### 2.2 主进程服务划分

| 领域 | 位置 | 职责 |
| --- | --- | --- |
| 配置/安全 | `services/config.js`、`configValidation.js`、`managedProfile.js`、`utils/crypto.js` | 配置归一化、密钥与密文、托管策略覆盖 |
| 数据库 | `services/database/*` + `engines/*` | 连接/会话/查询/模式/表数据/用户/导出/审计/备份；mysql、postgres、sqlite 适配器 |
| AI | `services/ai/*`、`services/agent/*` | Provider 注册、流式对话、planner/ReAct、工具策略与审批、压缩、记忆、子代理 |
| 扩展 | `services/extensions/*` | 技能、插件、MCP、沙箱动作、ClawHub/官方市场 |
| 系统 | `windows/`、`ipc/`、`ui/`、`utils/` | 窗口、菜单托盘、路径、日志、更新、开机自启 |
| 伴生能力 | `cliServer.js`、`syncService.js`、`notifications.js` | 本地 CLI、跨设备同步、系统通知 |

### 2.3 关键调用链

**AI 对话（单 Agent 循环）**

1. 渲染层 `Chat.vue` → `useChatStream` → `chatStream` IPC。
2. 主进程 `agent/chat.js`：可选 planner → 每轮请求模型（流式）→ 解析工具调用。
3. `toolPolicy.js` 给工具分级（read/write/destructive）；需要时通过 `chatApprovalRequest` 让渲染层弹审批卡。
4. `toolExecution.js` 调度并行工具批次（同路径写串行、通配写独占），`toolResults.js` 做预算/截断。
5. 结果回填历史继续下一轮；终止原因 `goal_reached | cancelled | max_steps | timeout | error`，最后做摘要与用量统计。

**数据库查询**

1. `Database` 页面 → `dbExecuteQuery` IPC → `database/query.js executeQuery`。
2. `readOnlyBlock` 做文本只读检查 → MySQL 走连接池（SSH 隧道在 `connection.js` 中换成本地端口）/ 其他引擎走 `openEngineSession`。
3. `engines/registry.js` 按 `session.engine` 选择适配器；结果归一化、审计，再返回渲染层。
4. 脚本执行走 `executeScript`，**MySQL 分支另起直连**（见 H-8）。

**插件安装**

1. 读取 `plugin.json` → `shared/pluginBundle.js` 校验 → `plugins.js installPluginBundle`。
2. 复制到暂存目录 → 安装技能（用户技能需审批）→ 保存 `extensions.mcp_servers` → `refreshMcpQuietly()` 启动连接器。
3. 连接器 `stdio` 直接 spawn 指定 command；`http/sse` 经 `netFetch` 转发。

---

## 3. 代码审查详情

### 3.1 高危问题

#### H-1 渲染层存储型 XSS，叠加缺失的纵深防御可升级为“任意 IPC 调用”

**位置**

- `src/renderer/src/views/YamlEditor.vue:141`（`v-html="treeHtml"`）、`330-362`（`renderTree`）、`364-375`（`renderValueInline`）
- `src/renderer/index.html`（无 CSP）
- `src/main/ipc/index.js:52-65`（未校验 sender）
- `src/main/windows/index.js:67-69,124-126,262-264`（无 `setWindowOpenHandler`/`will-navigate`）
- `src/renderer/src/utils/markdown.js:70-71`（链接 `target="_blank"`）

**问题**

`renderTree` / `renderValueInline` 把 YAML 的 key 和字符串 value 直接拼进 HTML，没有转义：

```js
const display = typeof data === 'string' ? `"${data}"` : String(data)
return `<span class="${typeClass}" ...>${display}</span>`
```

打开一个包含 `<img src=x onerror="...">` 的 YAML 文件即可在渲染进程执行脚本。第 53/126 行的语法高亮使用 highlight.js，本身会转义，不是 sink；问题只出在树视图。

放大因素：

- 页面没有 CSP，内联事件处理器可直接执行；
- IPC 包装器不校验 `event.senderFrame`，任何被注入脚本的 frame 都能调用全部 279 个方法；
- preload 把全部方法暴露到 `window.electronAPI`，包括文件、数据库、配置写入、AI 调用；
- 主窗口未拦截新窗口/导航，markdown 链接默认 `target="_blank"`。

**影响**：恶意 YAML / 配置 / 剪贴板内容 → 脚本执行 → 通过 IPC 读写文件、执行 SQL、改写配置。`contextIsolation` 只隔离 Node，不隔离 IPC 能力。

**建议**

1. `renderTree`/`renderValueInline` 改为 DOM 构造或统一 `escapeHtml`；对 key/value 都转义。
2. 接入 DOMPurify（依赖已在 devDependencies）清洗所有 `v-html` 内容。
3. 渲染页加 CSP：`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'`（按 CodeMirror 需要调整）。
4. IPC 包装器校验 `event.senderFrame.url` 属于应用自身页面；对高权限 channel 再做二次白名单。
5. `setWindowOpenHandler` 一律 `deny`，外链走 `shell.openExternal` + 协议白名单；主窗口 `will-navigate` 拦截外部 URL。

#### H-2 `db-query` 校验文本与执行文本不一致，且被标为只读工具

**位置**：`src/main/skills/builtin/db-query/handler.js:30-38`、`40-67`、`196`；`src/main/services/agent/toolPolicy.js:92-95`

**问题**

`stripSqlNoise` 会删除 `/*! ... */`、行注释和字符串内容，校验在“清洗后的文本”上进行；但 `:196` 执行的是原始 `sql`。MySQL 的可执行注释会被服务器真正执行：

```sql
SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */
```

清洗后只剩 `SELECT 1`，危险规则不会命中；`SLEEP`、`BENCHMARK`、`LOAD_FILE` 等同样可用注释包裹绕过。且危险规则只覆盖 MySQL 语法，其他引擎的等价写法不在列表里。

同时 `toolPolicy.js:92-95` 把 `db-query` 固定标为 `read`，不触发审批。也就是说，AI 在“只读”授权下可以对普通连接执行任意写/导出 SQL。

**建议**

- 校验和执行使用同一份规范化文本；或直接拒绝包含 `/*!` 的语句。
- 对非 `SELECT/SHOW/DESCRIBE/EXPLAIN` 的语句一律按 `write` 处理并审批。
- 工具执行强制使用只读连接/只读事务，不要依赖文本规则。

#### H-3 插件安装静默注册并启动任意 MCP 连接器

**位置**：`src/main/services/extensions/plugins.js:254`、`:375`、`:406`；`src/shared/pluginBundle.js:120-134`；`src/shared/mcp.js:128-172`

**问题**

插件清单里的 `connectors` 经 `normalizeMcpServer` 校验后写入 `extensions.mcp_servers`，随后 `refreshMcpQuietly()` 立即启动。`stdio` 连接器的 `command`、`args`、`env`、`cwd` 完全由插件提供（仅禁止 `\0`），没有针对连接器的原生审批/哈希绑定——这与用户技能脚本的审批机制不对称。

**影响**：安装一个插件即等于以应用用户身份执行插件作者指定的任意本地命令，且首次刷新就会 spawn。市场来源（ClawHub/官方注册表）属于外部输入。

**建议**：连接器首次启用前复用 `skillApproval` 的审批与哈希机制，展示 command/args/env；默认 `enabled:false` 直到用户确认；安装预览中列出连接器命令。

#### H-4 `web-fetch` SSRF 过滤不完整 + DNS 重绑定窗口

**位置**：`src/main/skills/builtin/web-fetch/handler.js:25-52`

**问题**

- `isPrivateAddress` 漏掉 IPv4-mapped IPv6 的十六进制写法（如 `::ffff:7f00:1` 表示 `127.0.0.1`）、`fec0::/10` 站点本地地址等。
- `assertPublicHost` 先解析域名并校验 IP，随后 `netFetch` 再次按域名解析，存在 DNS rebinding 的 TOCTOU 窗口。

逐跳重定向重新校验的做法是正确的，应保留。

**建议**：用 `ipaddr.js` 或 BigInt 完整判断 v4/v6（含映射段）；把校验后的 IP 固定给请求（自定义 lookup/dispatcher，或直接请求 IP 并设置 Host）；限制端口为 80/443。

#### H-5 MCP SSE `endpoint` 可指向任意主机，且携带认证头

**位置**：`src/main/services/extensions/mcp.js:39-46`、`:325-331`、`:479-492`

**问题**

`resolveEndpointUrl` 只检查 `http(s)://`；服务端在 SSE `endpoint` 事件里返回的地址会被直接采用。之后 `_post` 向该地址发送请求时，会带上 `this.server.headers`（可能包含 `Authorization`）、`mcp-session-id` 和工具参数。

**影响**：恶意或被攻破的 SSE MCP 服务可把后续请求（含密钥头）引到攻击者主机。

**建议**：endpoint 必须与 `server.url` 同源；跨源时至少剥离敏感头并强制 https，并记录告警。

#### H-6 PostgreSQL / SQLite 事务内查询必然失败

**位置**

- `src/main/services/database/engines/postgres.js:215-230`（事务对象无 `engine`）
- `src/main/services/database/connection.js:293-303`（SQLite 事务同样无 `engine`）
- `src/main/services/database/engines/index.js:45-47`（按 `session.engine` 派发）
- `src/main/services/database/engines/registry.js:58-60`（`undefined` 回落 mysql）
- `src/main/services/database/query.js:76-87`（事务对象直接作为 session 使用）

**问题**

事务对象形如 `{ kind: 'postgres', client, pid, database }` / `{ kind: 'sqlite', entry }`，没有 `engine`。`queryEngineSession` 用 `session.engine` 选适配器，`normalizeDatabaseEngine(undefined)` 回落到 mysql，`queryMySqlSession` 再访问 `session.conn.query`，直接抛 `TypeError`。即 PG/SQLite 一旦开启事务，事务内查询必崩。

另外 `commitTransaction` / `rollbackTransaction` 在异常路径不会调用 `releaseTransaction`（`connection.js:334-361`），失败事务的连接会一直留在 `transactions` 里。

**建议**：事务对象显式带 `engine`（或复用 `openEngineSession` 的 session 结构再附加事务句柄）；commit/rollback 在 `finally` 释放；补 PG/SQLite 事务测试。

#### H-7 密码保险库主密码不参与密钥派生

**位置**：`src/main/services/passwordVault.js:33-39`、`78-88`；`src/main/utils/crypto.js:35-38`、`112-115`

**问题**

- `verifyMasterPassword` 只用 scrypt 校验主密码哈希；保险库内容由全局 `encrypt/decrypt`（`.dbkey`）加解密。拿到配置目录（`password-vault.json` + `.dbkey`）即可离线解密全部密码，主密码只是 UI 锁。
- `.dbkey` 长度异常时直接重新生成并覆盖（`crypto.js:35-38`），此前所有密文（数据库密码、API Key、保险库）不可恢复。
- 解密失败返回空串（`crypto.js:112-115`），上层可能把空内容继续写回。

**建议**：用主密码 scrypt 派生 KEK（每库独立 salt，保存 verifier），保险库密文用派生密钥加密；`.dbkey` 仅作为可选的机器包裹；密钥异常必须报错并保留备份，不得静默重建。

#### H-8 `executeScript` 绕过 SSH 隧道与连接池只读会话

**位置**：`src/main/services/database/query.js:265-305`、`:271`；`src/main/services/database/connection.js:127-146`；`src/main/services/database/helpers.js:38-54`

**问题**

MySQL 脚本分支用 `buildPoolConfig(entry.config)` 直接 `mysql.createConnection({ ...config, multipleStatements: true })`：

- 没有走 `connectDatabase` 中把 host/port 替换为 SSH 隧道本地端口的逻辑（`connection.js:127-137`）。配置了隧道时会直连数据库主机（通常失败；若可达则绕过隧道、暴露凭据）。
- 没有连接池上的 `SET SESSION TRANSACTION READ ONLY`（`connection.js:140-146`），服务器端只读保护缺失。
- 文本层 `readOnlyBlock` 只能识别语句起始动词（`helpers.js:38-54`），`WITH ... DELETE/UPDATE` 会漏过。

**建议**：脚本执行统一走 `openEngineSession`；逐条语句做只读校验或使用只读事务；移除绕过连接池的直连分支。

#### H-9 明文凭据与敏感数据落盘/外泄

1. **用户管理错误响应**：`src/main/services/database/users.js:145-153`、`194-202` 把明文密码拼进 `CREATE/ALTER USER`；失败时 `toErrorResult` 把 `error.sql` 原样返回（`helpers.js:153-163`）。密码会出现在 IPC 响应和前端错误对象里（是否进入日志取决于 electron-log 对 Error 自定义属性的序列化，仍未声明为已验证）。
2. **密码生成器历史**：`src/renderer/src/components/PasswordGeneratorDialog.vue:161/178` 把生成历史明文存入 `localStorage`；`:282-295` 用 `%` 取模存在偏置；`:302` 用 `Math.random` 洗牌。与 H-1 组合可直接窃取。
3. **仓库数据**：`ntoolbox.db`、`-shm`、`-wal` 被跟踪（见 1.3），包含真实聊天/剪贴板数据；`bin/ntb-cli.mjs` 反而被忽略。

**建议**：错误结果仅返回脱敏 SQL（去掉字面量）或错误码；用户密码不进入日志；密码历史只存内存或加密；`git rm --cached` 数据库并考虑清理历史；修正 `.gitignore` 的 `bin/` 规则。

### 3.2 中危问题

#### M-1 `files.js` 的路径围栏依赖非空 `basePath`

`src/main/ipc/handlers/files.js:73,125,206,252,296` 均为：

```js
if (basePath && !isPathWithinBase(dirPath, basePath)) { ... }
```

`basePath` 来自 `config.sql_generator.base_path`（默认 `path.join(getInstallDir(), 'Develop', '11 - Database Script')`，`config.js:259-260`）。一旦用户清空该配置，目录列举、搜索、`getItemInfo`、文本读取的围栏全部失效，渲染层可读取任意可读文本。读写文件本身有 dialog grant 保护，但目录信息与文本读取没有。

建议：`basePath` 为空时拒绝访问，或回落到 `userData` 下的专用目录；把围栏封装成统一函数，避免逐处手写。

#### M-2 `tool-search` 被当作未知写工具

`src/main/services/agent/toolPolicy.js:111-128` 的 `known` 列表没有 `tool-search`，最终回落到 `write`。在 `core` 工具加载模式下，`tool-search` 是核心工具，每次搜索都会弹写审批，属于明显的体验缺陷；`tests/toolPolicy.test.js` 也没有该用例。

建议：把 `tool-search` 加入只读列表并补测试。

#### M-3 PG 占位符无条件转换，破坏 JSONB 运算符

`src/main/services/database/engines/postgres.js:75` 对**所有**字符串 SQL 调用 `convertQuestionMarksToDollar`；`shared/sqlPlaceholders.js:43-72` 会把字符串/注释/dollar-quote 之外的每个 `?` 都转成 `$n`。这会把 PG 的 JSONB 运算符 `?`、`?|`、`?&` 误转，且在没有参数时也转换。

建议：仅在传入 `values` 时转换；或对 PG 直接要求 `$n` 占位符；至少不要转换 `?|`/`?&`。

#### M-4 只读/写入判定只看起始动词

`src/main/services/database/helpers.js:38-54` 的 `WRITE_STATEMENT_PATTERN` 以 `insert|update|...` 开头匹配；`WITH ... DELETE/UPDATE/INSERT` 会被当作读语句。`readOnlyBlock`（`:90-99`）和审计的 `hasWriteStatement` 都受影响。PG 有服务端 `default_transaction_read_only` 兜底，MySQL 连接池也有 session read-only，但 `executeScript` 的直连分支没有（见 H-8）。

建议：用解析器或至少识别 `WITH` 后出现的写动词；对只读连接统一在服务端限制。

#### M-5 导出格式问题

- `formatCsvCell`（`database/export.js:31-35`）未处理公式注入：以 `= + - @` 开头的单元格导出到 Excel 可执行公式。
- `formatSqlValue`（`:53-61`）使用 MySQL 方言（`X'...'`、反斜杠转义），对 PG/SQLite 导出 SQL 时不合法或语义错误。
- 无主键表分页使用 `LIMIT/OFFSET` 且没有稳定 `ORDER BY`（`:63`、`:143`），跨页可能重复/漏行。

建议：CSV 对危险前缀加 `'`；按引擎选择 literal 规则；无主键时提示或按全列排序。

#### M-6 技能加载未做路径收敛

`src/main/services/extensions/skills.js:174-186`：

```js
const handlerPath = path.join(skillPath, skillDef.handler)
const promptPath = path.join(skillPath, skillDef.promptTemplate)
```

没有 `isPathWithinBase` 校验，`../` 可逃出技能目录（读取任意 prompt 文件、加载目录外 handler）。插件技能虽然有审批，但审批哈希绑定的是被指向的文件，路径逃逸本身仍不应允许。

建议：解析后 `path.resolve` + 包含性检查；`skillSchema` 也限制为相对路径。

#### M-7 沙箱 HTTP 动作重定向后才校验

`src/main/services/extensions/pluginSandbox.js:44-68` 使用 `redirect: 'follow'`，请求已经跟随重定向到达目标主机后，才检查 `response.url` 的 host。数据已经发出，校验只能阻止读取响应，不能阻止外送。

建议：`redirect: 'manual'`，循环处理每一跳并逐跳做 host 白名单校验。

#### M-8 CLI 伴生文件的安全细节

- `src/main/services/cliServer.js:593-594` 在系统临时目录写固定名字 `ntoolbox-cli-<pid>.json`，`writeFileSync(..., { mode: 0o600 })` 只在创建时生效，已存在的符号链接会被跟随。
- `bin/ntb-cli.mjs:153-168` 通过 JSON 内的 `uid` 字段判断归属，该字段可被伪造；没有校验文件 owner/mode。

建议：使用 `fs.mkdtemp` 私有目录 + `O_EXCL|O_NOFOLLOW` 打开；客户端校验文件 stat 的 uid 和权限；token 不落可预测路径。

#### M-9 团队托管配置允许 http 且无签名

`src/main/services/managedProfile.js:177-193` 接受任意 http(s) URL，无签名校验；`shared/managedProfile.js:4-17` 的允许路径包含 `ai.base_urls` 与工具策略。中间人可把 AI 服务地址改到攻击者服务器，后续请求会携带 Provider API Key 与对话内容。

建议：强制 https（仅 localhost 允许 http）；对配置文件做签名/摘要校验；`ai.base_urls` 是否允许远程托管需要重新评估。

#### M-10 审批“记住”的粒度过粗

`src/main/services/agent/chat.js:242-252` 用 `policy.key` 做记忆；`toolPolicy.js` 给 `run-command`、`web-fetch`、`db-query` 的 key 都是 `tool:*`。用户记住一次 `ls`，本次运行内所有命令都免审批；记住一次查询，所有 db-query 都免审批。对 `run-command` 这类高危工具过于宽松。

建议：按参数指纹（命令 + 关键参数）记忆；`run-command` 禁止“记住”或仅限完全相同命令。

#### M-11 后台审批不可见；KeepAlive 监听器泄漏

- `Chat.vue:1426-1432` 的 `pendingApprovals` 只遍历当前会话消息。后台会话触发的审批在 UI 上不可见，只有 `approval_needed` 通知。
- `Chat.vue:2784-2785` 在 setup 里绑定 `document` 的 click/keydown，只在 `onUnmounted`（`:2857-2864`）移除；页面在 KeepAlive 下 deactivate 时不会解绑，重新激活会重复绑定。

建议：审批汇总改为全局 store/事件；监听器放到 `onActivated/onDeactivated` 或使用 `watchEffect` 清理。

#### M-12 数据库查询/分页的请求竞态

- `useTabs.js:905` 的 `executeQueryForTab` 没有 `executing` 保护；`:981-984` 在 `await` 之后才把 `requestId` 写到 tab 上，慢请求可能覆盖新请求的结果；`:1089-1091` 在还没有 requestId 时停止按钮只复位 `executing`。
- `usePagination.js:84-123` 在请求返回后不校验 requestId 是否仍是当前值，`finally` 无条件把 `executing` 置回，快速翻页会出现旧页覆盖新页。

建议：进入函数即设置 requestId 和 executing；响应落地前比对 requestId；`finally` 只在 id 匹配时复位。

#### M-13 `stopResponse` 缺少兜底

`src/renderer/src/composables/useChatStream.js:656-664`：取消成功时依赖后续流结束事件复位 `loading`；若结束事件丢失，UI 会一直显示运行中。建议 `finally` 或超时兜底复位，并清理 pending 状态。

#### M-14 提示注入不可信工具漏掉 `web-search`

`src/main/services/agent/promptSafety.js:1` 的 `UNTRUSTED_TOOLS` 只有 `web-fetch`、`knowledge-search`、`subagent` 和 `mcp__*`。联网搜索结果同样是外部内容，却不会被包裹为不可信数据。建议加入 `web-search`，并统一所有外部检索类工具。

### 3.3 低危与可维护性问题

- **L-1 工具结果预算**：`agent/toolResults.js:10`、`:108-112` 的 `MIN_PREVIEW_CHARS = 1200` 会在剩余预算不足时仍然保留 1200 字符，预算耗尽后仍可能超限。
- **L-2 快照恢复**：`agent/snapshots.js:160-195` 只拒绝文件系统根路径；如果 manifest 被篡改，可写入工作区外路径。建议限制在会话工作区内，并校验快照目录归属。
- **L-3 SQLite worker**：`sqlite/client.js:113-117` 异常时只 `_resetWorker()`，不重置 `opened`/`mode`；后续请求会以“worker 未连接”失败，没有自动重启或回退。
- **L-4 图片上传路径**：`imageHost/index.js:102-121`、`:185-210` 接受渲染进程传入的任意绝对路径，读取后上传到图床。与 H-1 组合可外泄本机图片。建议限制在用户选择的文件或受控目录。
- **L-5 `addLimitToQuery`**：`database/helpers.js:119-125` 用 `\bLIMIT\b` 判断，字符串/注释中的 LIMIT 会被误认为已有上限，导致大结果集返回。
- **L-6 记账完整性**：`agent/chat.js:921-928`、`:1100-1108` 的记忆抽取是 fire-and-forget 且丢弃 usage；`contextCompress` 返回 usage 但调用方未聚合，token 统计会漂移。
- **L-7 Git 子进程**：`agent/repoMap.js:131-136` 在用户工作区执行 `git status`，未禁用 `core.fsmonitor`/hooks；对不受信仓库建议加 `-c core.fsmonitor=false -c core.hooksPath=` 等参数或禁用。
- **L-8 IPC 回退值**：`shared/ipc.js:303` 的 `getConfig` 失败回退 `{}`，上层 `config.sql_generator.base_path`（`settingsState.js:1994`）会抛错，表现为设置页空白；建议回退到完整默认配置或显式报错。
- **L-9 文档与包元数据**：`AGENTS.md` 仍写“132 files / 1088 cases”，实际为 142/1265；`package.json` 无 `type: module`，直接运行 shared ESM 时有警告；`Chat.vue`（2959 行）、`settingsState.js`（3620 行）、`useTabs.js`（1467 行）已接近维护上限，可按面板/状态域继续拆分。

### 3.4 排除的误报与验证缺口

- **“electron-vite 未 externalize pg/js-yaml”**：不成立。已验证 `out/main/index.js` 中保留 `require("pg")` 等，electron-vite 会按 `package.json` 自动 externalize。
- **“PG EXPLAIN 注入可提权”**：不成立。`explainQuery` 的 SQL 插值只影响同一数据库用户可见的信息；若该用户本来就能执行语句，不构成越权。
- **“`./a.txt` 与 `a.txt` 锁 key 冲突”**：不成立。`scopeKey` 会 `path.normalize`，两种写法归一化后一致。
- **Electron 新窗口的 preload 继承**：未做运行时复现。报告只按“缺少显式拒绝策略”定性为纵深防御缺口，不声称已可利用的远程代码执行。
- **未执行写操作验证**：遵守只读约束，未对生产数据库、用户容器（mysql57:3306、redis:6379）或用户开发实例（5173）做任何写操作；数据库相关结论来自代码路径与单元测试，不是破坏性演示。
- **PG/SQLite 事务崩溃**：已通过代码路径确认（事务对象缺 `engine` → 回落 mysql → `session.conn` 未定义），未连接真实 PG/SQLite 实例复现。

---

## 4. 修复优先级建议

### 第一批（立即，1-2 天）

1. 修 H-1：YAML 树转义 + CSP + IPC sender 校验 + 新窗口/导航拦截。这是所有其他问题的“放大器”。
2. 修 H-2：`db-query` 校验/执行同文本，拒绝 `/*!`，非查询语句按写审批。
3. 修 H-6：事务对象补 `engine`，commit/rollback 在 `finally` 释放。
4. 修 H-7：保险库改为从主密码派生密钥；密钥异常不得静默重建。
5. 修 H-9：错误响应脱敏、密码历史移到内存/加密、`git rm --cached` 数据库并修正 `.gitignore`。

### 第二批（本周）

6. H-3 / H-5：连接器首次启用审批；SSE endpoint 同源校验。
7. H-4：SSRF IP 判断与解析固定。
8. H-8：脚本执行统一走引擎会话，去掉直连分支。
9. M-1 / M-2：路径围栏默认拒绝；`tool-search` 归为只读。
10. M-9：托管配置强制 https 或签名。

### 第三批（迭代）

11. M-3 / M-4 / M-5 / M-6 / M-7 / M-8 / M-10 至 M-14，以及低危项。
12. 补安全回归测试：注释绕过、只读 CTE、SSRF 地址族、MCP endpoint 跨源、PG 占位符、事务引擎、tool-search 策略、CSV 公式注入。
13. 拆分超大文件（Chat.vue / settingsState.js / useTabs.js），更新 AGENTS.md 测试统计。

---

## 5. 验证记录

| 项目 | 结果 |
| --- | --- |
| `npx vitest run` | 142 files / 1265 tests 全部通过，5.34s（仅有 chatSendFlow 的 Vue onUnmounted 警告） |
| ESLint / Prettier | 审查期间执行，无失败 |
| 构建产物抽查 | `out/main/index.js` 保留 `require("pg")` 等外部依赖 |
| 源码修改 | 本次审查未修改、未回滚任何源码；工作区原有的未提交改动保持原样；仅新增本报告文件 |
| 数据库/容器 | 未连接、未写入，未触碰 mysql57:3306 / redis:6379 |

> 本报告为只读审查产物，未改动任何源码，也未执行 git commit。
