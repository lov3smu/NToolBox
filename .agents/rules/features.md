# 功能模块速览

既有功能模块的关键事实与边界；新增功能按对应域补入本文件或对应 rules。

## Markdown 文档

- 打开/保存/另存与文档绑定，900ms 防抖自动保存；最近文档存 `markdown-recents.json`（上限 12）
- 文件夹可作为工作区打开（最近文件夹上限 8，文件夹内文件保持可读），左侧树列出 `.md/.markdown/.mdown/.txt`（跳过隐藏目录、`node_modules` 与符号链接；条目上限 `MARKDOWN_DOCUMENT_LIMITS.treeMaxEntries/treeMaxDepth`）；最近列表可从打开菜单清空，本次会话打开的文件夹重启前始终可用
- 大纲与 frontmatter 解析在 `shared/markdownDocument.ts`；粘贴图片经 `imageHostUploadData` 上传
- 「清空」与「示例」都会先弹确认；「示例」会解除当前文件关联并用示例内容替换，避免无提示丢失正在编辑的文档
- 内容预览主题 `data-md-theme` 默认跟随全局主题（dark → `dark`，否则 `paper`），可用户自选（规则见 [ui-design.md](./ui-design.md#主题与字体缩放)）

## 剪贴板历史

- 持久化开关 + 可配置保留条数：默认 120、最小 50、**没有固定上限**（安全整数范围内任意整数；设置页为数字输入，并提示 `50/120/200/300/500/1000/2000/5000` 常用值）。旧配置/同步/导入导出统一经 `shared/clipboardSettings.ts` 归一化；主进程加载与裁剪不再有 300 条硬上限（省略 limit 的仓储分页默认仍为 300）。
- 长列表采用 120 条分段渲染窗口：初始只挂载 120 条，列表底部“显示更多”每次追加 120 条；搜索、类型筛选和计数覆盖完整历史，搜索词或筛选变化时窗口重置为 120，clipboard 状态刷新保留当前窗口、不自动扩到全部。全选作用于当前筛选结果的全部条目（包括尚未渲染的记录），批量栏显式展示范围；选中集合跨窗口保留。
- 主进程 `clipboardHistory` 读取及变更事件仍返回完整状态，未做服务端分页/搜索；批量置顶/删除仍按选中 id 逐条调用 IPC，片段列表沿用自身上限。

## 图床

- 页面负责上传与历史（历史上限 100、≤ 30 MB、png/jpg/jpeg/gif/webp/bmp/svg/avif）；服务商与链接格式在 `shared/imageHosts.ts`，配置在 设置 → 图床配置（功能页与配置分离，见 [ui-design.md](./ui-design.md#功能页与配置分离)）
- 插件可以通过 `plugin.json` 的 `providers` 贡献声明式 `image-host` 预设（`providers` 权限 + API v2）；设置页在「填入并启用」前确认会覆盖自定义 HTTP 字段，确认后填入、自动保存并切换到该图床，实际请求仍由内置 `uploadCustom` 执行；插件只提供元数据，不提供任何可执行 UI

## 凭据概览

- `shared/credentialOverview.ts` 的 `buildCredentialOverview(config)` 只返回计数与名称（绝不返回值），覆盖 AI keys、图床 password 字段、代理 URL 凭据、MCP `env`/`headers` 与已保存的数据库连接密码；由 `credentialsOverview` IPC 提供，渲染在 设置 → 通用（带跳转）

## 诊断信息导出

- `shared/diagnostics.ts` 构建脱敏支持报告（应用/运行时版本、locale/主题/日志级别、最近配置错误、存储体积/表/行摘要、扩展计数、脱敏日志尾部）；`services/diagnostics.ts` 采集（`main.log` 末 200 行、`homeDir` → `~`、Bearer/sk-/gh\_/URL 凭据/key=value 密钥全部剥除），`diagnosticsExport` IPC 弹保存框写出 `ntoolbox-diagnostics-<stamp>.txt`，入口在 设置 → 关于。报告文本为英文技术产物，不走 i18n

## CLI 伴生

- `bin/ntb-cli.mjs`（npm bin `ntb`）为无依赖瘦客户端：扫描临时目录 `ntoolbox-cli-<pid>.json`，向主进程 `services/servers/cliServer.ts` 的 loopback 服务 POST `{ cmd, args }`（Bearer token，127.0.0.1，服务文件 0600，应用 ready 启动、退出停止）；启动受 `app.cli_server_enabled` 控制，设置 → 通用提供运行状态与启停开关，关闭后不监听也不写服务文件
- 命令只映射内置技能（`toolbox` / `timestamp` / `db-query` / `db-schema`）、`runInlineAi` 或 `navigateTo` 事件；**绝不暴露文件操作、配置写入或凭据**；DB 命令自动以只读模式打开已保存连接
- 无可用服务时以 `--hidden` 启动应用（`NTB_APP` 可覆盖可执行文件）

## HTTP 客户端

- 发送请求时只在主进程解析环境变量和 `{{secret:...}}`；历史保存编辑器里的完整原始请求快照（method/url/headers/body/timeout，保留环境变量与凭据占位符），按快照去重以便同 URL 不同请求体可分别恢复；解析后的真实 URL/Headers 不进入历史、活动记录或返回值

## 项目环境

- `views/profiles` 管理项目、环境变量与凭据别名；切换项目、刷新、新建/清空表单前会比较表单与基线，存在未保存修改时先弹确认，保存或成功切换后重置基线

## 文件管理

- `sql_generator.base_path` 与独立文件管理目录 `file_manager.root_path` 均默认空字符串，不再指向不存在的安装目录；FileExplorer 区分「未配置」与「目录不存在」两种空态
- 文件管理页使用 `file_manager.root_path` 并通过 `operations` 开启新建文件夹、重命名、移动到…与删除；主进程按 scope 校验目标位于文件管理目录内、拒绝重命名/删除/移动根目录并拒绝移入自身或子目录；SQL 生成器复用 FileExplorer 时保持只读操作集与脚本根目录
- HTTP 技能复用同一安全边界：发送成功后活动和返回内容使用原始 URL，不把解析后的凭据写回工具结果

## 运行产物（Output）

- 后台 Agent 任务的每次终态运行（完成/失败/取消）写入 SQLite `work_outputs`，字段含 `source`、`source_id`、`run_id`、`kind`、`title`、`content`、`excerpt`、`status`、`workspace`、`files_json`；`source + source_id + run_id` 幂等
- 带任务上下文的 Chat 运行与文件改动也会写入 `chat-run` Output；后台 Agent 任务写入 `agent-task` Output
- 表、FTS 与索引声明在 `sqlite/tableCatalog.ts`；仓储 `sqlite/workOutputRepository.ts` 负责写入、查询、幂等与裁剪，服务门面 `services/workOutputs.ts` 的列表/搜索只返回摘要和元数据，`workOutputsGet` 才返回完整内容
- `work_outputs_fts` 使用 trigram 全文索引，短查询走 LIKE 兜底；固定保留 1000 条 / 30 天，接入 `services/retention.ts`
- 只保存在本地，不进入配置同步、团队资源包、配置导出或日志正文；IPC 为 `workOutputsList` / `workOutputsSearch` / `workOutputsGet`
- 全局搜索（`Ctrl/Cmd+K`）把 Output 作为「成果」分类、Work 作为资源分类展示，并提供「打开任务总览」命令；空查询时「全部」计数只统计工具与最近动作，与初始结果列表一致

## 任务总览（Work）

- `shared/work.ts` + `services/workIndex.ts` 把带任务元数据的 AI 会话、计划任务与自动化运行聚合为只读 Work 摘要，统一状态映射与来源筛选；来源分别是 `chat`、`scheduled`、`automation`，不建立第二套任务持久化
- IPC `workList` 返回 `{ items, total, offset, counts, sources, generatedAt }`，支持 `offset` 分页；`WorkOverviewDialog` 是全局弹层（由 `composables/useWorkOverview.ts` 单例状态控制），不占路由与侧栏入口，从首页「任务总览」、Chat 任务面板与搜索结果进入，列表按 30 条分页加载更多
- Work 弹层可按来源筛选并跳回来源（Chat 会话、计划任务、本地自动化），跳转携带 `session` / `task` / `run` 标识以便页面对应项定位；选中 Output 时显示详情，支持复制内容、发送到暂存架 / AI 助手与打开来源任务，`team-share` 来源不提供来源任务跳转
- 计划任务页的 Agent 任务提供「查看产物」按钮，读取该任务最近一条 Output 并打开任务总览的 Output 详情；`workOutputsList` 支持 `sourceId` 过滤

## 团队资源共享

- 团队共享包（format `ntoolbox-team-share`，当前 version 3）包含 Recipe、SQL 模板、邮件模板、知识库来源、聊天任务模板（`ai.task_templates`）与可选的 Output 资源包；常规导出仍不包含密钥、数据库连接、MCP 凭据或 Output 正文
- 导出会移除邮件模板的 `to` / `cc` 收件人字段；知识库路径用 `redactDiagnosticText` 脱敏 home 目录，其他绝对路径只保留 `…/文件名`，避免泄露本机路径
- 导入先预览再确认；任务模板按 id / 名称去重、只追加不覆盖并遵守 20 个上限，导入项重置为 `draft` 状态；知识库来源仍按路径存在性与重复性筛选
- 导入会汇总 Recipe/SQL/邮件/知识库/任务模板/产物的失败情况；任一部分失败时返回 `success: false` 并保留已导入的 `summary`，不会把部分失败报告成完全成功
- 团队资源包支持可选 `signature`（`{ algorithm: 'ed25519', keyId, value(base64) }`）；签名内容为去除 `signature` 后的规范化 bundle（`buildShareBundleSignaturePayload`），导入时用团队托管公钥 `managed-profile.pub`（或 `NTOOLBOX_MANAGED_PROFILE_PUBLIC_KEY`）校验，签名错误或缺少公钥会拒绝导入；预览会显示签名校验通过/未签名
- 团队签名工作流在设置 → 通用：生成 Ed25519 密钥保存在本机配置目录（`team-signing.key`），之后导出团队资源/运行产物时自动签名；界面提供复制公钥，接收方将其保存为 `managed-profile.pub` 即可校验
- 共享与预览逻辑在 `shared/shareBundle.ts` 与 `services/teamShare.ts`；任务模板合并的纯函数在 `shared/agentTask.ts` 的 `mergeAgentTaskTemplates`
- Output 资源包既可从任务总览的产物详情单独导出，也可从任务总览列表工具栏批量导出最近最多 20 个产物；导入仍走团队资源导入；导出时用 `redactDiagnosticText` 脱敏令牌与密钥、将 home 目录替换为 `~`，不带 workspace 与来源任务引用，导入后 source 记为 `team-share`，按 id 去重

## 自动化与计划任务

- `services/automation/` 为自动化引擎 + 定时任务调度；任务消息支持 HTTP 请求、Recipe、剪贴板清理等动作（e2e 覆盖计划任务与暂存架业务流）
- 计划任务页的 Agent 任务「查看产物」通过全局 `openWorkOutput(output.id)` 打开任务总览详情；Chat 任务面板的模板点击事件由页面监听并创建带任务元数据的新会话

## Redis 客户端

- 布局对齐数据库客户端：`components/RedisSidebar.vue`（`.main-content` 左栏，可拖拽宽度持久化 `redisSidebarWidth`（`usePaneResize`）、底部搜索 200ms 防抖、连接节点展开数据库子节点、右键菜单）、`components/RedisTabBar.vue`（`.panel-header` 只放页签：数据库切换与连接/断开按钮已移除，入口在侧栏双击与右键菜单）、`components/RedisStatusBar.vue`（`.status-bar`，按 `--redis-sidebar-width` 对齐）；数据库列表与过滤纯函数在 `redisSidebarModel.ts`
- 数据库子节点列出当前连接的**全部**库（数量取 INFO `Server` 段的 `databases`，缺省 16，`buildRedisDbNodes`），不显示键数/过期统计；单击 `applyDb` 选中，双击选中并切到浏览器页签（连接与切换库后仍静默 `server.refresh({ silent: true })` 以刷新库数）
- 刷新（侧栏/头部/右键的 `refreshSidebar` → `loadConnections`）保留仍在会话中的连接 `active` 标记，不会把已连接显示成已断开；编辑保存后若 host/port/ssh/tls 变化，先 `redisDisconnect` 旧会话（主进程 `ensureRedisSession` 按名称复用，不关会沿用旧端点）
- 会话按连接名常驻主进程，离开 Redis 页面/切换路由不断开；重新进入时渲染层经 `redisSessions` IPC 读取存活会话（`listRedisSessions`），恢复在线状态与当前库（`redisConnectionsModel.ts`），当前库以会话为准而不是配置默认库
- 右键菜单样式（`.context-menu`/`.menu-item`）在 `views/redis/styles/redis.css` 内另写一份：`views/database/styles/menus.css` 受 `@scope (.database-page)` 限制，跨页不可复用
- `services/redis/`：`ioredis` 会话按连接名复用（`db` 切换走 `SELECT`），SSH 隧道复用 `database/sshTunnel`；首次连接事件式判定 + 超时，连上后仅有限重连（≤10 次）；`enableOfflineQueue:false` 防积压
- 只读连接由 `shared/redisClient.isRedisReadCommand` 白名单拦截写命令（含发布），渲染层与主进程双重校验；值读取按类型分页（SCAN/HSCAN/SSCAN/ZSCAN/XRANGE，字符串超 1 MB 截断）
- 键详情「过期时间」每秒本地倒计时自动刷新（`useRedisBrowser.liveTtl` + `redisFormat.computeLiveTtl`，不做轮询）；倒计时归零自动重读键信息，键已消失则收起详情并从键列表移除；永不过期（PTTL -1）显示 `-1`
- 键列表支持树视图 / 列表视图（`redisKeyTree.ts` 按 `:` `/` 拆命名空间，默认全部展开、折叠态仅内存；视图选择持久化在 `localStorage.redisKeyViewMode`，默认树视图）；键行悬停删除、右键菜单（打开 / 复制键名 / 重命名 / 过期时间 / 删除）与详情头共用 `useRedisBrowser` 的重命名 / TTL / 删除对话框状态（只读连接禁用写操作）
- 字符串值编辑器提供复制与一键格式化 JSON（`redisFormat.formatJsonText` 仅美化 `{` / `[` 开头的合法 JSON）；控制台提示符取 `host:port[db]>`，快捷命令 chips 填充输入框，历史与每条输出均可复制
- 键重命名使用 `RENAMENX`，目标键已存在时返回错误并拒绝覆盖
- 订阅使用 `duplicate()` 独立连接按 webContents 持有，消息经 `redisMessage` 推送；`redisStateChanged` 广播连接状态
- 连接配置在 `config.redis`（密码随 `savePassword` 加密），扫描数量 `scan_count` 与页面页签共享配置
- 侧栏分组：命名分组按名称排序、未分组固定末尾（`redisSidebarModel.buildRedisGroupSections`，搜索在组内过滤并隐藏空组），组头可折叠并持久化到 `localStorage.redisCollapsedGroups`（搜索时自动展开）；连接右键「移动到分组 / 新建分组…」走 `useRedisSidebar` 对话框，组头右键可重命名、删除分组（仅清空组内连接的 `group` 字段）或新建连接到此分组；分组变更只重写 `redis.connections`，不影响按名称常驻的会话
- 连接编辑对话框含「分组」字段（`normalizeRedisConnection` 已归一 `group`），分组无需单独建模

## 本地终端

- `services/terminal/`：`node-pty` 会话按 webContents 持有，退出/窗口销毁/应用退出时统一回收；Shell 列表取 `/etc/shells`（Windows 取 ComSpec + PATH 探测）
- PTY 环境由 `terminal/env.ts` 构建：声明 `TERM`/`COLORTERM`；`LC_ALL` 非 UTF-8 时移除并按 `LC_CTYPE`/`LANG` 兜底（Linux `C.UTF-8`、macOS `en_US.UTF-8`），避免非 ASCII 输出乱码
- 渲染层 `views/terminal/useTerminal.ts` 用 xterm.js（FitAddon/WebLinksAddon/Unicode11Addon），Unicode 11 宽度表保证 emoji/旗帜/组合字符按 2 格排版；字体栈在 `--font-mono` 后追加 Nerd Font/emoji/CJK 回退。主题色取自 CSS 变量并监听 `data-theme` 变化；终端实例存于原始 `Map`（不进 Vue 响应式）
- 终端页与 Chat 一同纳入 `App.vue` 的 `KeepAlive`，切换路由返回时保留标签与 PTY 会话，并在 `onActivated` 重新适配尺寸/聚焦；窗口销毁仍由主进程 `webContents.destroyed` 统一回收会话
- 字体/滚动缓冲/光标闪烁/选中即复制/配色在 `config.terminal`（`shared/terminalSettings.ts` 归一：`theme_mode` 为 `auto | custom`，`background` 只接受十六进制色），链接经 IPC `openExternal` 打开
- 终端配色由 `shared/terminalTheme.ts` 推导：`auto` 取 `--editor-bg` 等主题 token，`custom` 用自选背景并按亮度匹配深/浅 ANSI 调色板与可读前景；改动实时应用到所有已开终端并同步面板底色

## 开发工具数据正确性

- JSON 解析失败会清空已解析模型并切到错误状态，不允许继续折叠/查询上一次的合法结果
- HTML 格式化与压缩先保护 `pre` / `textarea` / `script` / `style` / `xmp` 原始块；压缩保留标签间一个空格，避免删除内联元素之间的语义空白
- YAML 校验以 `yaml.load` 结果为准，不再用冒号空格启发式拒绝块标量等合法内容
- 正则文本超过 `REGEX_MAX_TEXT_LENGTH` 时界面明确提示只扫描前 100000 字符；`RENAMENX` 拒绝覆盖已有 Redis 键
- 剪贴板/暂存架置顶提示按目标状态显示；片段与暂存内容保存失败时通过 toast 显式反馈

## 通知

- `services/notifications.ts` 的 `notify(key)` 键表与开关归一见 [ai-agent.md](./ai-agent.md#通知)

## 首页工作台

- 工具卡片由 `shared/navTools` 注册表驱动（`useDashboardTools.ts` 排除首页与扩展，`TOOL_GROUPS` 定义五个分组的标题/描述/`tone`）；统计瓦片在 `useDashboardStats.ts`（可用工具/技能/MCP/数据库连接/模型服务商）
- Hero 为 bento 布局：左侧文案 + 主操作行，「继续上次使用 / 推荐上手」为主操作行末的虚线胶囊；右侧 3×2 固定六个统计瓦片（工具 / 技能 / MCP / 数据库 / Redis / 模型服务商，Redis 用品牌红数据色）
- Hero 底部为 AI 快捷提问条（`AppInput` 输入 + 4 个预设 chips）：回车或点 chip 调 `useDashboardTools.askAi` 跳转 `/chat?tab=chat&prompt=…`，Chat 侧由 `consumeRouteState` 读取 `route.query.prompt` 预填输入框并清理 URL
- 分组前的粘性 chip 导航吸附在滚动容器顶部；滚动监听在 `useDashboardGroups.ts`（rAF 节流），滚动位置 → 当前分组由 `dashboardGroups.resolveActiveGroupIndex` 计算（含导航偏移；触底直接高亮末组，分节用 `scroll-margin-top` 对齐）
- 最近使用为空时显示单行占位（图标 + 提示 + 搜索按钮），不占大块空白
- 分组色板 `.tone-accent/sky/emerald/amber/slate`（`--group-tone`，浅/深两套）是分类识别用的自包含数据色，属 [ui-design.md](./ui-design.md) 允许的局部颜色例外，不参与主题语义

## UI 常量与图标

- 渲染层 UI 尺寸与图标常量在 `src/renderer/src/constants/`；导航图标取 `navTools.icon`，通用图标用 `AppIcon` 命名图标集（约定见 [ui-design.md](./ui-design.md#设计-tokensrcenderersrcstylesglobaltokenscss)）
