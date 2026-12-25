# AGENTS.md

NToolBox - Electron + Vue 3 + TypeScript developer toolbox application (all app/test/script/config sources TS; skill handlers are TS and transpiled to JS in `out/skills` at build time; published `bin/*.mjs` CLI launchers stay `.mjs`).

本文件是**规范总纲与路由索引**：只保留命令、架构树与索引，不复述细则。规范按以下层级放置，同一规则只写一份，**更具体的文件优先**（子目录 AGENTS.md > `.agents/rules/` > `.agents/conventions.md` / `.agents/constraints.md`）：

```
AGENTS.md                     # 本文件：总纲 + 路由索引（命令、架构、索引）
.agents/
├── conventions.md            # 代码与文档风格约定（格式化/ESLint/命名/注释/大文件拆分/Git/文档维护）
├── constraints.md            # 禁止事项与硬性约束（依赖/跨平台/安全红线/环境隔离/编码禁令速查）
└── rules/                    # 模块化操作规则（按域拆分）
    ├── structure.md          # 目录结构与分层契约（projectStructure.spec 守卫）
    ├── ui-design.md          # UI 设计规范（样式分层/token/控件/设置系统/浮层/间距/快捷键）
    ├── i18n.md               # 多语言规则
    ├── ipc-tools.md          # IPC 契约流程 + 工具注册 + 侧栏置顶
    ├── capabilities.md       # 能力清单、入口绑定、风险与漂移守卫
    ├── ai-agent.md           # AI 助手模块约束（循环/预算/审批/服务商/压缩/工具策略）
    ├── network.md            # 网络与外部请求
    ├── extensions.md         # 插件、技能授权沙箱、连接器、MCP Server
    ├── database.md           # 数据库客户端（连接安全/JDBC/导出/审计）
    ├── config-storage.md     # 配置兼容/托管/同步/存储布局/迁移/SQLite/保留策略
    ├── testing.md            # 测试、隔离 UI 验证协议、e2e、调试
    ├── release.md            # 发布、升级兼容、回滚演练
    └── features.md           # 功能模块速览（Markdown/剪贴板/图床/凭据/诊断/CLI/通知）
子目录 AGENTS.md（就近生效）:
src/main/skills/AGENTS.md                    # 技能目录、skill.json、handler、加载规则
src/main/services/sqlite/AGENTS.md           # 表三列、迁移只追加、repositoryKit、tableCatalog
src/renderer/src/components/AGENTS.md        # 四层组件、size 五档、AppIcon、反模式
src/renderer/src/views/database/AGENTS.md    # 结果网格、冻结列、编辑边界
src/renderer/src/views/settings/AGENTS.md    # 设置面板结构、深链、保存与脱敏
tests/AGENTS.md                              # 测试放置、契约守卫、文档计数
```

新增规范时按此分层落位：全局风格 → `.agents/conventions.md`；红线 → `.agents/constraints.md`；跨模块流程 → `.agents/rules/<domain>.md`；单模块特例 → 该子目录 `AGENTS.md`（详见 [.agents/conventions.md § 文档维护](.agents/conventions.md#文档维护)）。

## Commands

```bash
npm run dev          # Start development server
npm run lint:check   # Check linting (no fix)
npm run lint         # Lint with auto-fix
npm run format:check # Check formatting (no fix)
npm run format       # Format with Prettier
npm run typecheck    # vue-tsc --noEmit (Vue SFC + TS)
npm run test         # Run vitest suite once
npm run check:structure # Enforce the electron-vite directory contract
npm run check:docs   # Verify test counts in docs (-- --update to sync)
npm run test:watch   # Run vitest in watch mode
npm run test:e2e     # CDP smoke: routing + 5 real business flows (out/ must be built)
npm run test:staging # Production-only staging install + startup smoke (out/ must be built)
npm run bench:lists  # Isolated Clipboard/FileExplorer list baseline (out/ must be built)
npm run bench:ipc    # Isolated main-process IPC baseline (out/ must be built; opt-in metrics)
npm run bench:bundle # Isolated renderer chunk / lazy-route baseline (out/ must be built; manifest during measurement)
npm run bench:startup # Isolated cold-start baseline (out/ must be built; 20 visible runs by default)
npm run eval         # Agent eval baseline (src/shared/agentEval.spec.ts)
npm run scaffold:module -- <id> # Generate a minimal ToolModule scaffold (does not auto-register)
npm run build        # Build all platforms
npm run build:win    # Build Windows (x64)
npm run build:linux  # Build Linux (x64)
npm run build:mac    # Build macOS (x64)
npm run build:jdbc   # Rebuild resources/jdbc/NtbJdbcBridge.class (Java 8 target)
npm run preview      # Preview production build
```

Module specs live beside source as `*.spec.ts`; cross-cutting integration specs live in `tests/` (365 files, 2500 cases). Vitest runs both (`vitest.config.ts`, node environment); `tests/projectStructure.spec.ts` enforces the canonical layout (see [.agents/rules/structure.md](.agents/rules/structure.md)). SQLite repositories share `src/main/services/sqlite/repositoryKit.ts` and take table columns/relations from `tableCatalog.ts` — do not reintroduce per-repository copies (see [.agents/rules/config-storage.md](.agents/rules/config-storage.md)).

## Architecture

```
src/
├── shared/                    # Contracts shared by main / preload / renderer
│   ├── constants/app.ts       # App identity, update interval, config enums/ranges
│   ├── ipc.ts                 # IPC aggregate barrel (four public exports)
│   ├── ipc/                   # Owner-domain IPC contract fragments
│   ├── i18n.ts                # Locale values/default, normalizeLocale, interpolate
│   ├── locales/en-US/         # English catalog files keyed by Chinese source text
│   ├── navTools.ts            # Navigation registry derived from toolModules manifests
│   ├── toolModules/           # Per-tool manifests (route, nav, icon, capabilities, skills, dependencies)
│   ├── aiBehavior.ts          # Persona/temperature/scenario models/tool policy + normalizers
│   ├── logLevels.ts           # Log level values/options + normalizeLogLevel (app.log_level)
│   ├── network.ts             # Proxy modes, mirror sources, net config normalizers
│   ├── notifications.ts       # Notification keys + config normalizer
│   ├── clipboardSettings.ts   # Clipboard history limits + normalizer
│   ├── pluginBundle.ts        # Plugin manifest schema/validation
│   ├── skillOverrides.ts      # Per-skill overrides + disabled skills
│   ├── imageHosts.ts          # Image host providers, link formats, limits
│   ├── databaseEditor.ts      # Database editor preferences
│   ├── backupTasks.ts         # Backup task schema
│   ├── sqlAudit.ts            # SQL audit rule catalog
│   └── mcp.ts                 # MCP server config normalizer
├── main/                      # Electron main process (ESM / TypeScript; skills/**/handler.ts builds to handler.js)
│   ├── index.ts               # Entry point
│   ├── ipc/                   # IPC registration (index.ts + handlers/*.ts per domain)
│   ├── toolModules/           # Main-process module sidecars (page-domain IPC ownership)
│   ├── services/
│   │   ├── ai/                # index (factory), registry, thinking, catalogs, fallback, retry, tokens, providers/*
│   │   ├── agent/             # chat.ts (Agent loop/streaming) + chatMemory/chatUsage/chatTools/chatPlan/chatModelRuntime, contextCompress, prompts, providerRoutes, memory/ (façade + modules), workspace, toolPolicy, toolPreview, toolResults, runTrace, snapshots, promptSafety
│   │   ├── database/          # index.ts re-export barrel + state/helpers/connection/query/sessions/schema/tableData/users/export, sshTunnel, dbAuditLog, backupScheduler
│   │   ├── redis/             # ioredis sessions/pub-sub + reply normalization (reply.ts)
│   │   ├── terminal/          # node-pty sessions keyed by webContents + shell detection (shells.ts)
│   │   ├── extensions/        # skills.ts + mcp.ts are barrels over skills/ and mcp/ modules; skillSchema / plugins / pluginInstaller / clawhub, mcpRegistry
│   │   ├── templates/         # index (template definitions), sqlGenerator, sqlScriptFile
│   │   ├── activity/          # activity events + activity repository façade
│   │   ├── automation/        # automation engine + scheduled tasks
│   │   ├── clipboard/         # clipboard + history/paths and their specs
│   │   ├── config/            # config read/normalize/write + validation/migrations/transfer
│   │   ├── network/           # proxy applier, netFetch/createRequest, HTTP client
│   │   ├── servers/           # loopback MCP server + CLI companion server
│   │   ├── sync/              # sync service + snapshot crypto
│   │   ├── i18n.ts            # Main-process t/getLocale/setLocale (synced from config)
│   │   ├── fileOpener.ts      # Open file/folder via system or configured editor
│   │   ├── imageHost/         # Upload providers (GitHub/S3/…)
│   │   ├── notifications.ts   # System notifications (notify(key))
│   │   └── updater.ts / autostart.ts
│   ├── utils/                 # Paths/assets, icons, logging, sanitize, crypto, elevate/ (index + command)
│   ├── windows/               # Window management (refreshWindowTheme)
│   ├── ui/                    # Menu, tray
│   └── skills/builtin/        # AI tool definitions (skill.json + handler.ts -> out handler.js)
├── preload/                   # Preload scripts (IPC bridge generated from shared/ipc.ts)
└── renderer/src/
    ├── views/<domain>/{index.vue,module.ts} # Page entry plus module sidecar; heavyweight pages own composables/pure utils/styles beside it
    │   ├── chat/              # composables/ (useChat* 7 modules), chatWorkspace.ts, styles/ (chat.css aggregator)
    │   ├── database/          # components/ state/ query/ table/ composables (useTabs/ useTableOps/ useTransfer/) styles/
    │   ├── redis/             # useRedisPage shell + connections/browser/console/pubsub/server composables, components/, styles/redis.css
    │   ├── terminal/          # useTerminal (xterm runtime + tabs) + styles/terminal.css
    │   └── settings/          # panels/, components/ (ImageHost/MCP/ExtensionsManager/ShortcutRecorder), settingsState.ts root factory, state/ domain factories
    ├── components/            # Layered shared components (see .agents rules & components/AGENTS.md)
    │   ├── base/              # AppInput/… folderized primitives, all with colocated specs
    │   ├── layout/            # PageLayout, SplitHandle, SplitPicker (pure layout)
    │   ├── business/          # AppShell/AppTitleBar/SplitPane + cross-page components; page-specific ones live in views/*/components
    │   ├── electron/          # Capability dirs with index/mock/spec (WindowControls/ NotificationCenter/ UpdateDialog/)
    │   └── index.ts           # Public entry: only cross-directory components
    ├── constants/             # UI size/icon constants + normalizeComponentSize
    ├── composables/           # useConfig, useSidebar, useToast, usePaneResize…
    ├── ipc/                   # preload IPC facade
    ├── api/                   # HTTP client only
    ├── stores/                # Pinia stores
    ├── styles/                # global.css 全局层（纯 CSS + 变量）、scss/ 工具层、按功能 CSS
    ├── utils/                 # theme.ts, path.ts (joinPath), markdown, format, clampViewport.ts
    ├── router/                # Vue Router config
    └── i18n.ts                # t/getLocale/setLocale + localStorage fallback
```

## 规范索引

| 主题 | 文件 |
| --- | --- |
| 目录/分层/别名契约、CI 顺序 | [.agents/rules/structure.md](.agents/rules/structure.md) |
| 代码风格、命名、注释、大文件拆分、Git 提交、文档维护 | [.agents/conventions.md](.agents/conventions.md) |
| 依赖、跨平台、安全红线、环境隔离、编码禁令速查 | [.agents/constraints.md](.agents/constraints.md) |
| UI 设计系统（token、控件五档、设置页、浮层、间距、快捷键、主题） | [.agents/rules/ui-design.md](.agents/rules/ui-design.md) |
| i18n（键即中文原文、en-US 目录、主进程错误翻译） | [.agents/rules/i18n.md](.agents/rules/i18n.md) |
| IPC 四处同步、navTool/skill/aiTool 区分、侧栏置顶 | [.agents/rules/ipc-tools.md](.agents/rules/ipc-tools.md) |
| AI 助手（循环、预算、审批、服务商思考参数、压缩、工具加载） | [.agents/rules/ai-agent.md](.agents/rules/ai-agent.md) |
| 网络（netFetch/createRequest、代理、镜像源） | [.agents/rules/network.md](.agents/rules/network.md) |
| 插件与扩展（生命周期、沙箱、连接器、MCP Server） | [.agents/rules/extensions.md](.agents/rules/extensions.md) |
| 数据库（SSH/SSL、JDBC 桥、方言、审计、只读连接） | [.agents/rules/database.md](.agents/rules/database.md) |
| 配置兼容、托管、同步、存储布局、迁移、SQLite、保留策略 | [.agents/rules/config-storage.md](.agents/rules/config-storage.md) |
| 测试门禁、隔离 UI 验证、e2e、评测、调试 | [.agents/rules/testing.md](.agents/rules/testing.md) |
| 发布清单、升级兼容、回滚演练、发布说明模板 | [.agents/rules/release.md](.agents/rules/release.md) |
| 功能模块速览（Markdown/剪贴板/图床/凭据/诊断/CLI/通知） | [.agents/rules/features.md](.agents/rules/features.md) |
| 能力清单与入口绑定（元数据、风险、漂移守卫） | [.agents/rules/capabilities.md](.agents/rules/capabilities.md) |

## 子模块规则（就近生效）

| 目录 | 文件 | 要点 |
| --- | --- | --- |
| `src/main/skills/` | [AGENTS.md](src/main/skills/AGENTS.md) | skill.json 字段、handler 约定、加载规则、内置技能清单 |
| `src/main/services/sqlite/` | [AGENTS.md](src/main/services/sqlite/AGENTS.md) | 三列约定、迁移只追加、repositoryKit、tableCatalog |
| `src/renderer/src/components/` | [AGENTS.md](src/renderer/src/components/AGENTS.md) | 四层判定、公共出口、size 五档、AppIcon、反模式 |
| `src/renderer/src/views/database/` | [AGENTS.md](src/renderer/src/views/database/AGENTS.md) | 结果网格纯函数、冻结列、TypedCellInput 例外 |
| `src/renderer/src/views/settings/` | [AGENTS.md](src/renderer/src/views/settings/AGENTS.md) | 面板无 scoped、settings.css @scope、?tab= 深链、保存/脱敏 |
| `tests/` | [AGENTS.md](tests/AGENTS.md) | 测试放置、契约守卫清单、文档计数、验收习惯 |

## 关键速查

- **IPC 新功能**：`shared/ipc/<host|module>/<domain>.ts`（`shared/ipc.ts` 为兼容聚合 barrel）+ `main/ipc/` + `preload/`（运行时生成）+ `renderer/src/ipc/` 四处同步，见 rules/ipc-tools.md
- **新增工具页**：`shared/toolModules/<id>.ts` 清单 + 视图 `index.vue` 与 `module.ts` + `main/toolModules/<id>.ts` sidecar，见 rules/ipc-tools.md
- **新增 AI 技能**：`src/main/skills/builtin/<name>/`（skill.json + handler.ts），见 skills/AGENTS.md；工具风险必须在 `classifyToolRisk` 登记
- **共享常量唯一源**：枚举/默认值/`normalizeXxx` 只放 `src/shared/`，见 conventions.md
- **业务 HTTP 只走** `services/network/`（netFetch/createRequest），见 rules/network.md
- **UI 改动必须隔离实例验证**（独立端口 + XDG 目录 + CDP 截图），见 rules/testing.md 与 constraints.md
- **不主动 commit、不碰用户容器（mysql57/redis）、不打扰 5173 开发实例**，见 constraints.md

## 文档维护

- 测试计数标记（`(365 files, 2500 cases)` 等）由 `npm run check:docs` 校验，测试数变化后运行 `npm run check:docs -- --update` 自动同步全部位置
- `README.md` / `README.en.md` 为手工维护文档，不要对其运行 Prettier 格式化
- 架构决策记录位于 `docs/adr/`
- 新增/移动规范文件时同步更新本文件的索引表与相关相对链接
