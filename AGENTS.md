# AGENTS.md

NToolBox - Electron + Vue 3 + TypeScript developer toolbox application (all app/test/script/config sources TS; skill handlers are TS and transpiled to JS in `out/skills` at build time; published `bin/*.mjs` CLI launchers stay `.mjs`).

**开发规范见 [PROJECT.md](./PROJECT.md)，两者冲突时以 PROJECT.md 为准。** 本文件只保留架构速览与实现要点。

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
npm run test:watch   # Run vitest in watch mode
npm run test:e2e     # CDP smoke: routing + 5 real business flows (out/ must be built)
npm run build        # Build all platforms
npm run build:win    # Build Windows (x64)
npm run build:linux  # Build Linux (x64)
npm run build:mac    # Build macOS (x64)
npm run preview      # Preview production build
```

Module specs live beside source as `*.spec.ts`; cross-cutting integration specs live in `tests/` (241 files, 1695 cases). Vitest runs both (`vitest.config.ts`, node environment); `tests/projectStructure.spec.ts` enforces the canonical layout. SQLite repositories share `src/main/services/sqlite/repositoryKit.ts` (write queues, paging, insert/upsert & retention SQL, app_state helpers) and take table columns/relations from `tableCatalog.ts`; do not reintroduce per-repository copies.

## Architecture

```
src/
├── shared/                    # Contracts shared by main / preload / renderer
│   ├── constants/app.ts       # App identity, update interval, config enums/ranges
│   ├── ipc.ts                 # IPC channels + method definitions (source of truth)
│   ├── i18n.ts                # Locale values/default, normalizeLocale, interpolate
│   ├── locales/en-US/         # English catalog files keyed by Chinese source text
│   ├── navTools.ts            # Navigation registry (name, path, icon, menuGroup, trayGroup)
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
│   ├── services/
│   │   ├── ai/                # index (factory), registry, thinking, catalogs, fallback, retry, tokens, providers/*
│   │   ├── agent/             # chat.ts (Agent loop/streaming) + chatMemory/chatUsage/chatTools/chatPlan/chatModelRuntime, contextCompress, prompts, providerRoutes, memory/ (façade + modules), workspace, toolPolicy, toolPreview, toolResults, runTrace, snapshots, promptSafety
│   │   ├── database/          # index.ts re-export barrel + state/helpers/connection/query/sessions/schema/tableData/users/export, sshTunnel, dbAuditLog, backupScheduler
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
    ├── views/<domain>/index.vue # Page entry per route; heavyweight pages own composables/pure utils/styles beside it
    │   ├── chat/              # composables/ (useChat* 7 modules), chatWorkspace.ts, styles/ (chat.css aggregator)
    │   ├── database/          # components/ state/ query/ table/ composables (useTabs/ useTableOps/ useTransfer/) styles/
    │   └── settings/          # panels/, components/ (ImageHost/MCP/ExtensionsManager/ShortcutRecorder), settingsState.ts root factory, state/ domain factories
    ├── components/            # Layered shared components (see PROJECT.md §7.16)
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

## Code Style

- Single quotes, no semicolons, 2-space indent, no trailing commas, print width 120
- ESLint flat config (`eslint.config.ts`, jiti) + Prettier (`.prettierrc`)
- Vue single-word component names allowed
- App-wide enums/defaults/ranges live in `src/shared/constants/app.ts`; renderer UI sizes/icons live in `src/renderer/src/constants/`; domain constants stay with their domain module and normalizers. Never duplicate a shared constant across processes.
- **大文件拆分约定**（零行为变化）：SFC 只留模板 + props/emits + 解构，逻辑入同名目录组合式（`views/chat/composables/`、`components/business/sql-editor/`），scoped SCSS 外链为 `<style scoped lang="scss" src>`，base/layout 组件样式放同名 `.module.scss`，大型 CSS 用纯 `@import` 聚合器按注释边界切分；巨型 JS 状态工厂拆域工厂 `createXxxState(deps)` 并在根解构（`views/settings/state/`）；主进程超大服务用 1–20 行 re-export 门面 + 同名目录子模块（`agent/memory/`、`extensions/skills/`、`extensions/mcp/`、database composables）；`foo.ts` 与 `foo/` 可共存，文件优先于目录解析，importers 无需改动。模板/CSS 拆分必须逐字节一致（sha256 校验）。

## Cross-platform Requirements

All code must work on Windows, Linux, and macOS. Platform-specific behavior needs a verified branch or fallback — never assume Windows.

- **Paths (main/preload)**: use `path.join`, `path.resolve`, and `path.sep`. Never hardcode `/`, `\`, drive letters, or home directories.
- **Paths (renderer)**: no `node:path`; use `joinPath` from `src/renderer/src/utils/path.ts`.
- **Dev vs production**: detect dev mode via `process.env.ELECTRON_RENDERER_URL`, not `!app.isPackaged`.
- **Shell commands**: branch on `process.platform`; see `src/main/utils/elevate/command.ts` for the POSIX counterpart.
- **Path guards**: every renderer-supplied path must pass `isPathWithinBase` (`src/main/utils/sanitize.ts`) before filesystem access.
- **Platform-limited APIs**: `app.setLoginItemSettings` only works on Windows/macOS; guard it and document the Linux fallback.
- **App identity**: top-level `package.json` `name` is `NToolBox` (do not reintroduce `productName`). Keep builder `appId` in sync with `APP_ID` in `src/shared/constants/app.ts`.
- **Icons**: resolve through `getAssetsDir()`, `getIconPath()`, `getWindowIcon()`; packaged assets in `process.resourcesPath/assets`. Windows `.ico`, macOS/Linux `.png`; Linux window icons resized to 128×128; tray icons 18px (macOS) / 22px (Linux).

## Settings & UI System

- Tabs, in order: 通用 → 外观 → 快捷键 → 模型 → AI 助手 → 网络 → 数据库客户端 → SQL 脚本生成 → 图床配置 → 扩展管理 → 关于. New tabs are inserted into the matching functional group.
- The settings sidebar has a search box filtering tabs by label / `keywords` (`src/shared/settingsTabs.ts`) / id, showing 没有匹配的设置项 when empty. Palette settings entries and deep links use `?tab=<id>`; `Settings` watches `route.query.tab`, flushes autosave first, and still resolves legacy aliases (`database-editor` / `database` / `scripttype` / `mcp`).
- First-launch onboarding (`components/business/OnboardingDialog.vue`) shows once per device and is gated by `app.onboarding_done`; any entry action or Esc/跳过 sets it. Config inference keeps existing profiles (derived from `first_launch_done === true`) from seeing it again.
- Settings panels live in `views/settings/panels/*.vue` driven by the `settingsState.ts` factory; their styles are plain CSS in `views/settings/styles/settings.css` scoped with `@scope (.settings-layout)` — do not add `<style scoped>` to panels.
- Rows use the design system classes: `setting-section*`, `setting-row`, `setting-row-text/label/desc`, `setting-row-control`, `input-field`, `switch`.
- Binary settings use `.switch`; multi-select uses the globally themed checkbox (`input[type='checkbox']:not(.switch)` in `styles/global/controls.css`). Never restyle it with `accent-color` or a custom indicator.
- Radio choices use `components/base/RadioOption.vue` (`default | block | pill` variants) backed by the global `input[type='radio']` theme in `styles/global/controls.css`; never hand-roll a bare radio.
- **Never use native `<select>`/`datalist` in Settings.** Use `AppSelect` (label + hint/icon/tone options, auto search at ≥ 8 options) or `SettingModelPicker.vue` (`provider:model`, type-to-filter, free text allowed). Panels teleport to `body`, `position: fixed`, z-index 1200, flip upward near the viewport bottom, close on Esc / outside click / scroll.
- **Floating layers stay inside the viewport.** Menus/dialogs get the global `v-clamp-viewport` directive (`utils/clampViewport.ts`: 8px margin, `translate` + max width/height clamp, re-runs on resize and 120ms after mount; `is-clamped-x/y` classes drive directional flips like database submenus). Components that position themselves (`AppSelect` / `SettingModelPicker` / `HoverPopover`) must not double-apply it. Modal content scrolls internally via `max-height: calc(100vh - 32px)`.
- **`HoverPopover` placement**: `top|bottom|left|right` plus `-start|-center|-end`, auto-flips near viewport edges. `boundary` (selector) pins the card outside that element with an `offset` gap and shrinks instead of flipping back — the session-rail workspace card uses `boundary=".chat-rail"` and must never cover the rail.
- **Settings hover labels**: settings navigation (sidebar menu items including 返回应用, and the topbar collapse/back/forward buttons) uses the native `title` attribute, so names show on hover in both expanded and icon-collapsed modes — do not wrap them in `HoverPopover`. OS tooltips ignore the theme and render black, which is accepted for Settings. Elsewhere hover popovers take `--surface` / `--text-secondary`, never a fixed dark chip.
- z-index scale: in-page layer 1000, dropdown/popover/panel 1200, context menu 2000 (submenu 2001), modal overlay / MessageDialog 9999, Toast 10000. Reuse these; do not invent larger values.
- Dialogs with input/edit fields never dismiss on overlay click or focus loss (`v-modal-shell="{ onClose, closeOnOutside: false }"`, no `@click.self`); they keep an explicit close button and Escape. Only read-only message/search dialogs close on outside click. Details in PROJECT.md §7.10.
- Feature pages stay functional; configuration lives in Settings (e.g. 图床 page = upload + history, providers configured in Settings → 图床配置; callout links to `/settings?tab=image-hosting`).
- Design tokens (`styles/global/tokens.css`): `--font-size-*`, `--font-mono`, `--control-height`(`-xl/-lg/-sm/-xs`), `--radius-xs/sm/md/lg/pill`, `--surface*`, `--text-*`, `--accent-color`, `--shadow-*`, `--motion-*`, `--spinner-*`; colors must come from theme tokens (no hardcoded light colors), honor `prefers-reduced-motion`.
- **Style layers** (PROJECT.md §7.1): global CSS variables/reset in `styles/global/`; SCSS variables/mixins in `styles/scss/` (auto-injected by Vite); business SFCs use `<style scoped lang="scss">`; `components/base|layout` own styles live in sibling `.module.scss` bound through `$style` (stable public classes like `app-shell` / `page-layout` / `app-input` stay raw for global layout hooks).
- **Component layers** (PROJECT.md §7.16): `components/` is split into `base | layout | business | electron` by coupling; place by consumer, not appearance. Pages and shell import cross-directory components from `@/components` (`index.ts`); layer-internal imports use explicit paths (never the barrel). Business components never touch `window.electronAPI` — system capabilities live in `electron/` (or `@/ipc`). `tests/componentLayers.spec.ts` enforces the tree, dependency direction and barrel consistency.
- **Shared components & sizes**: when two pages share the same structure/interaction/visual, extract one shared component (never copy markup/styles); every shared component takes a `size` prop with `xl | lg | md | sm | xs` (default `md`) and only scales height/font/padding/icon via tokens. When the existing component doesn't fit, you must consider and implement a generic extension first (optional props/slots/events with defaults, existing callers unchanged, reusable without page-specific flags, verified in an isolated instance) — never a one-off per-page variant, style override, or duplicate. Details in PROJECT.md §7.14.
- **Native controls are banned in templates**: use `AppInput` / `AppTextarea` / `AppSelect` / `AppCheckbox` / `AppSwitch` / `AppColorPicker` / `AppRangeSlider` / `AppFilePicker` / `AppDateTimePicker` / `RadioOption`, and `AppButton` for every `btn` / `btn-icon` button (only `views/database/components/TypedCellInput.vue` may render raw inputs — it depends on native focus/submit). `tests/sharedControls.spec.ts` enforces this statically; do not add allowlist entries without a documented reason.
- **Spacing & height baseline** (PROJECT.md §7.15): page-body blocks 12px apart (gap or `.panel + .panel`, never both); panel stacks 12, card/list rows 8, field grids 12, label→control 6 with `.field-label` (xs/600/tertiary); one control tier per row (page toolbar & card rows `sm`, form action rows `md`); selectable chips/tabs = `--control-height-sm` + `--radius-sm`, solid accent when active, `aria-pressed`; no hardcoded 26px controls or mixed 28+32 rows.
- **Line icons**: render through `components/base/AppIcon.vue` with a name from `icons/index.ts` (`<AppIcon name="copy" />`); never re-copy inline SVGs. The set owns the 24×24 viewBox, `fill="none" stroke="currentColor"`, `stroke-width: 2`, round caps/joins — override only for intentional exceptions. Nav/tool entry icons still come from `navTools.icon`.
- Settings grid: `minmax(200px, 320px) 1fr`; `is-top` / `is-block` modifiers; dashed separators; rows stack at ≤900px (nested) and ≤720px (all).
- Renderer config loads asynchronously (`useConfig` starts as `null`): read nested fields with `config.value?.app?...` and defaults. An unguarded read at first paint throws, breaks the route transition chain, and blanks every page.

## Internationalization (i18n)

- `t()` keys are the Chinese source text (no dotted keys): renderer `src/renderer/src/i18n.ts`, main `src/main/services/i18n.ts`. Locales: `zh-CN` (default) / `en-US`, config key `appearance.language`, normalized via `normalizeLocale` from `src/shared/i18n.ts`.
- English entries live in `src/shared/locales/en-US/*.ts` (one file per domain, merged in `index.ts`). Every literal `t('…')` key in `src/renderer/src` and `src/main` must have an entry with matching `{placeholder}` names — enforced by `tests/i18n.spec.ts`.
- Shared contracts return Chinese templates with `{p0}`-style placeholders; they never call `t()` — consumers translate at the boundary.
- Main-process user-facing errors (IPC results, dialogs) also go through `t()` from `services/i18n.ts`; renderer-facing error strings must not be hardcoded (English shows up in the UI when `appearance.language=en-US`).
- Renderer keeps locale in a reactive ref (localStorage `ntb_locale` fallback) and re-applies config language on config change; main syncs at startup from the loaded config.
- Never hardcode user-visible UI strings; never rename/translate catalog keys; a new locale needs `LOCALE_VALUES`/`LOCALE_OPTIONS`, a full catalog, both runtime modules, and test coverage.

## Theming & Font Size

- Config keys `appearance.theme` (`system|light|dark`), `appearance.theme_style` (`sapphire|forest|mint|bee|parchment`), `appearance.font_size` (`small|medium|large|xlarge`) are normalized in `src/main/services/config/`.
- `src/renderer/src/utils/theme.ts` applies them as `data-theme`, `data-theme-style`, `data-font-size`, and `--font-scale` on `<html>`.
- Main-process windows get title-bar overlay/background from `refreshWindowTheme()`; new theme-affecting config must call it.
- Font-size switching sets a temporary `data-font-size-changing` attribute (CSS disables transitions); do not remove that guard.
- `appearance.content_width` (`standard|wide`) only affects tool pages (`html[data-content-width] .page-layout`); the Settings page content is always capped at 1120px regardless of that setting.

## AI Assistant

- **Single-agent loop** in `src/main/services/agent/chat.ts`: optional planner (input ≥ 8 chars) → ReAct streaming loop → reflection on tool results → execution summary. Limits come from config (`ai_agent_max_iterations` 20, `ai_agent_timeout_min` 5, `ai_agent_plan_steps` 8, `ai_agent_parallel_tools` 4 by default); termination is `goal_reached | cancelled | max_steps | timeout | error`. The round budget (`agent/budget.ts`) is `max(steps + 4, ceil(max_iterations × 0.7))` clamped to `[6, max_iterations]`; a replan raises it to `max_iterations`, auto-promoted-tool retries do not consume a round, and a one-time wrap-up notice is injected at 80% usage; the task deadline is folded into `shouldStop`, approval waiting time is excluded, and a timeout still runs one tool-free wrap-up request (`TIMEOUT_FINAL_PROMPT`).
- **Streaming event kinds** consumed by `Chat.vue`: `thinking`, `content`, `tool_start`, `tool_end`, `status`, `plan`, `reflection`, `summary`, `usage`, `progress`, `deadline`. Status/notice payloads carry `{ text, source }` (`model | tool | system`) so the UI can group them. New kinds must be handled in both the main emitter and `handleStreamChunk`.
- **Providers** live in `src/main/services/ai/providers/*`; every service provider is one entry in `services/ai/registry.ts` (metadata, capabilities, `autoPriority`, `contextWindow`, `Provider` class), which derives `PROVIDER_TYPES` / `PROVIDER_INFO` / `AUTO_PRIORITY`. Thinking support rules live only in `services/ai/thinking.ts` (`THINKING_RULES`); `capabilities.ts` re-exports both for compatibility. OpenCode Zen/Go model lists split into `catalogs/base.ts` + `zen.ts`/`go.ts` overlays. `getProvider()` returns a fresh instance per call (never a shared mutable one). `tokens.ts` provides `estimate*Tokens` / `normalizeUsage`; `retry.ts` / `fallback.ts` handle backoff and backup models, and the fallback chain is built once per session (`modelChain`) and reused across agent iterations.
- **Token accounting**: planner and every loop iteration aggregate into agent state (`prompt_tokens`, `completion_tokens`, `total_tokens`, `calls`, `contextTokens`, `estimated`). Only Bailian opts into `stream_options.include_usage`; others fall back to local estimates marked `estimated`.
- **Context windows** (`getContextWindow` fallback, overridable per model via `contextWindow`): 1000000 for bailian/moonshot/deepseek, 204800 for zhipu/minimax, 262144 for volcengine. Built-in catalogs set per-model values from vendor docs.
- **Thinking params are provider-specific** (`BaseProvider.applyThinkingOptions`): bailian `enable_thinking`; zhipu `glm-5.3` always `thinking.type=enabled` + `reasoning_effort`, older GLMs `enabled|disabled`; moonshot Kimi K3 only `reasoning_effort` (temperature omitted, fixed at 1.0); minimax M3 `adaptive|disabled` with `reasoning_split: true` (M3.1-Flash adaptive-only + `reasoning_effort`); volcengine/deepseek `thinking.type=enabled|disabled`. DeepSeek/MiniMax/Kimi require `reasoning_content` echoed on assistant tool-call turns. OpenAI GPT-6 only supports function tools with `reasoning_effort=none` (auto-applied when tools are sent).
- **Anthropic uses the native `/v1/messages` protocol** (`AnthropicProvider`): Open-AI style history is converted to system + content blocks (`text`/`image` base64 or URL/`tool_use`/`tool_result`), tools become `{name, description, input_schema}`, `max_tokens` is always sent, and headers use `x-api-key` + `anthropic-version` (no `Authorization`/temperature). Streaming parses `content_block_start/delta/stop` (`text_delta` / `thinking_delta` / `input_json_delta`) and `message_start/delta` usage; `BaseProvider` exposes `createStreamState()` / `handleStreamLine()` for per-protocol SSE parsing.
- **Context compression**: `agent/contextCompress.ts` `compressChatContext` triggers at `ai_compress_threshold` (70% default) of the window before sending, summarizes all but the last `ai_compress_keep_recent` (6 default) visible messages, and persists `session.context = { summary, upToIndex, beforeTokens, afterTokens, compressedAt }`. Keep it out of the streaming agent path.
- **Behavior config** (`src/shared/aiBehavior.ts`): persona (≤ 4000 chars), temperature (`null` = provider default), scenario models (`planner` / `compression`, `provider:model`), tool policy `all | high-risk | auto` with legacy aliases, agent runtime limits, tool-result budget, and `AI_PRESETS` (省钱 / 长任务 / 严格审批); all normalized in `config.ts`. Inline AI (`ai/inline.ts`) runs with the same behavior config as chat.
- **Tunables & logging**: `ai.retry { attempts 0–5, base_delay_ms 200–5000 }` feeds `ai/retry.ts` backoff, `ai.usage.show` toggles the chat usage footer, and `app.log_level` (`shared/logLevels.ts`) is applied via `applyLogLevel` in `utils/logger.ts` whenever config loads or saves.
- **Tool risk & approval**: `services/agent/toolPolicy.ts` classifies every tool (`read | write | destructive`); unknown tools default to `write`. `needsApprovalForPolicy` gates execution; file writes ship a dry-run preview (`agent/toolPreview.ts`) and a rollback snapshot (`agent/snapshots.ts`); runs are recorded in `agent/runTrace.ts`. **Parallel tool batches** are scheduled by `agent/toolExecution.ts`: all-read batches double the configured parallelism (cap 8), same-path read/write and write/write are serialized via `toolWriteScope`, and wildcard writers run alone; `agent/fileMap.ts` records every file-ops read into a per-run map (invalidated by writes/moves/deletes) that the file-ops `map` action exposes as a constant-size list. `chatApprovalRequest` carries `expiresAt`/`timeoutMs` (card countdown), and main always pushes `chatApprovalResolved` on settle with `reason` `allowed | denied | timeout | cancelled` so the card distinguishes 已超时未确认 / 已随任务停止. `approval_needed` notifies once per run only when the window is unfocused and links to the session. Tool output is budgeted/truncated/paged by `agent/toolResults.ts` (budget and retention from `ai_tool_result_*`).
- **Shell attention**: `src/renderer/src/composables/chatAttention.ts` holds `{ running, approvals, unread }`; `AppTitleBar` renders the pill and `AppShell` renders the `/chat` nav badge from it. Abnormal termination summaries auto-expand with a 重试 / 调整轮次与时长 action; Esc stops a run when no menu/dialog is open.
- **Chat rendering**: `views/chat/MessageList.vue` bounds the DOM to the latest 60 messages; earlier ones load in 60-message steps with scroll-height preservation, and the question rail jump auto-reveals the target (`revealMessage`) before scrolling — `data-message-index` keeps absolute indices.
- **Tool loading**: `ai.agent.tool_loading` (`core` default | `all`) from `shared/aiBehavior.ts`. In `core` mode each round sends only `CORE_TOOL_NAMES` plus activated tools (max 12, 20% of the context window); other tools/MCP connectors are retrieved and activated via the builtin `tool-search` skill (`agent/toolCatalog.ts`), and calling an unloaded tool auto-promotes it and asks for a retry. Passing `options.tools` explicitly (e.g. subagents) forces `all`; subagents receive only those read-only definitions and `executeToolCall` rejects names outside `allowedTools`. Tools that must always be present belong in `CORE_TOOL_NAMES`.
- **Other agent services**: memory (`agent/memory.ts`), workspaces (`agent/workspace.ts`), subagents (read-only allowlist, max 6 inner rounds), MCP tools (`mcp__server__tool` from `services/extensions/mcp.ts`), web fetching (`skills/builtin/web-fetch`), Office generation (`skills/builtin/word|ppt|excel`, emits DOCX/PPTX/XLSX into the workspace), Git worktree management (`skills/builtin/git-worktree`, list/create/remove; linked worktree metadata comes from `workspace.ts`), prompt-injection markers (`agent/promptSafety.ts`). Provider routing helpers (config + scenario routes) live in `agent/providerRoutes.ts`.
- **Knowledge search & citations**: `agent/memory.ts` `searchKnowledge` indexes source files into `knowledge_files` + `knowledge_files_fts` (`sqlite/knowledgeRepository.ts`; trigram, SHA-1 signature refresh, 64 MB cap, LIKE fallback with partial-index scan) and attaches structured citations `{id, path, label, sourceLabel, line, excerpt, score}` to knowledge-search tool metadata. `ChatResultCard` renders 知识库引用 (+ `索引不完整` chip), `KnowledgeSources` shows line numbers, and `buildSessionMarkdown` exports them.
- **Eval baseline**: `src/shared/agentEval.spec.ts` runs 8 fixed agent scenarios through an in-memory run trace and asserts `EVAL_BASELINE` min scores via `shared/traceEval.ts` `evaluateRunTrace`; the scenario set must match exactly (afterAll check). `npm run eval` runs just this suite; update thresholds only for intentional behavior changes.
- **Notifications**: `services/notifications.ts` `notify(key)` with keys `upload_done`, `backup_done`, `update_found`, `agent_done`, `approval_needed`, `scheduled_task_done`, `budget_alert` (all toggleable in Settings, normalized in `shared/notifications.ts`). `agent_done` maps termination to level (success / warning / error) and carries a `/chat?session=…` target; the notification center and native click both navigate to it.

## Network

- All outbound HTTP from business code goes through `services/network/` (`netFetch` / `createRequest`), which prefers the configured Electron session and falls back to global `fetch`; direct `fetch` elsewhere in business code is forbidden.
- Proxy modes: `system | direct | manual` (HTTP/SOCKS5, bypass list); mirror sources for ClawHub, MCP registry and update feed live in `shared/network.ts` and Settings → 网络. `applyNetworkConfig()` applies them to the Electron session; `getNetworkEnv()` injects proxy env vars into MCP child processes.

## Plugins & Extensions

- A plugin = skills (instructions) + connectors (MCP); manifest schema/validation in `shared/pluginBundle.ts`. All extension services live under `services/extensions/`.
- Install/uninstall via `extensions/pluginInstaller.ts` (never hand-roll writes); `extensions/plugins.ts` tracks the registry, `extensions/skills.ts` + `skillSchema.ts` manage skills, `extensions/mcp.ts` reloads connectors.
- **Plugin lifecycle**: updates back up the previous version (skills, connectors, bundle) and restore it automatically on failure; `setPluginEnabled` mirrors state into `extensions.disabled_skills` and connector `enabled`; `rollbackPlugin` restores the backup; uninstall also clears sandbox storage. Disabled skills cannot be executed (`skillsExecute` rejects with 已停用) and disabled connectors are skipped during MCP reload — no execution path bypasses the registry.
- **Credentials & script approval**: `shared/secrets.ts` masks AI keys, image-host password fields and MCP `env`/`headers` in `maskConfigForRenderer`, and `restoreMasked*` back-fills the stored secret when the renderer saves (`SECRET_MASK = '********'`). Non-builtin skill handlers require an explicit native approval first (`extensions/skillApproval.ts`, hash-bound in `skill-approvals.json`, re-asked after the script changes) and then run in a child-process sandbox (`extensions/skillSandbox.ts`): Node `--permission` restricts fs reads to the skill dir, writes to the workspace plus a dedicated sandbox tmp dir, and blocks child processes; self-contained handlers only — relative imports or `require` are rejected (fail closed) with an error instead of falling back inline, and database/snapshots/runChat context capabilities are unavailable inside the sandbox. `"sandbox": "inline"` in `skill.json` (or `NTB_SKILL_SANDBOX=off`) opts out explicitly. `skillsApproval` / `skillsApprove` expose status and approval.
- **Connector transports**: `stdio | http | sse` (`shared/mcp.ts`; `streamable-http` / `http-sse` normalize), HTTP/SSE routed through `netFetch` with custom headers, SSE waits for the `endpoint` event and reports transport loss. Every MCP tool call is audited to `mcp/audit.jsonl` (`extensions/mcpAudit.ts`, 500 entries, argument keys only, 0600) and exposed via `mcpAudit` / `mcpAuditClear`.
- **MCP Server（对外提供工具）**: `services/servers/mcpServer.ts` serves the builtin read-only tools over loopback HTTP JSON-RPC (`POST /mcp`, protocol `2025-03-26`, 2 MB body cap, any Origin rejected, Bearer token stored in dataDir `mcp-server.json` 0600); catalog/defaults in `shared/mcpServer.ts` (9 `ntb_*` tools, port 39217) and DB tools open saved connections read-only. `applyMcpServerConfig()` runs at startup and after every config save; UI is 扩展管理 → 连接器 → `McpServerPanel`.
- **Sandbox actions**: `plugin.json` `sandbox.actions` are declarative (toolbox / http / storage ops), normalized in `shared/pluginSandbox.ts` with derived permissions; `extensions/pluginSandbox.ts` executes them with clipboard/text and host allowlists, never running plugin code. First run per plugin version asks for approval via a native dialog (hash stored in the registry); results go to clipboard or a system notification. UI surfaces them in 扩展管理 cards and the Ctrl/Cmd+K palette.
- 扩展管理 UI groups 插件 / 技能 / 连接器; the 扩展 market page installs from ClawHub (`extensions/clawhub.ts`) or the official MCP registry (`extensions/mcpRegistry.ts`). User skill overrides/disabled state use `shared/skillOverrides.ts`.

## IPC & Tool Registry

- **IPC contract**: `src/shared/ipc.ts` defines every channel (`IPC_CHANNELS`) and method fallback (`IPC_METHODS`); preload generates the bridge and the renderer consumes `@/ipc`. A new feature adds channel + method + handler + api wrapper together.
- `tests/ipcContract.spec.ts` fails unless every method has a handler and channels are unique; `tests/ipcRegistration.spec.ts` covers registration.
- **Navigation registry**: `src/shared/navTools.ts` drives sidebar, app menu, tray menu, dashboard, and Ctrl/Cmd+K search (32 visible entries; groups `primary | file | dev | content | system | extensions | settings`; tray groups `top | tools`). Adding a tool = view + route + registry entry. Terminology: navTool = user-facing page; skill = AI capability under `main/skills`; aiTool = model-callable function gated by `agent/toolPolicy.ts` — do not mix registries.
- **Pinned tools**: `app.pinned_tools` (max 8, `normalizePinnedTools`; only `isPinnableTool` pages — no home/Settings/hidden/extensions) render as a 已置顶 section at the top of `AppShell`; the per-row pin button is hidden in collapsed or narrow rails.

## Database Client

- Page split under `views/database/` (components/state/styles); connections, queries, transfer, sessions/locks, user privileges, table designer, result-set editing, large-field lazy loading, filters/sort, field/column management, saved queries/favorites.
- Result view switches table ↔ dependency-free SVG charts (`components/business/QueryChart.vue`); export/transfer masking uses presets + keyword matching from `shared/dataMasking.ts` (applied in main export and in renderer copy paths). Ad-hoc query results are hard-capped at `DATABASE_RESULT_ROW_LIMIT` (20000) by `capResultRows` inside `normalizeResult`; overflow sets `truncated` and the result footer shows 已截断.
- **结果网格易用性** (`views/database/resultGrid.ts`, 单测 `src/renderer/src/views/database/dbResultGrid.spec.ts`): 行号列按分页偏移 `rowNumberBase` 计数；搜索防抖 180ms 扫描全部结果（不止已渲染行），命中按行对象身份定位并自动扩大渲染窗口，「仅匹配」筛选基于同一身份集合；冻结前 1–6 列按连接|库记忆（`ntoolbox-db-result-frozen`），sticky 偏移 = 行选择列 + 行号列 + 已冻结列宽，`table-layout: fixed` 仅在冻结时启用；右键可复制整行/选区为 JSON，底部显示选区行列数与数值统计。不要在模板里重算这些几何，统一走 `resultGrid.ts` 的纯函数。
- Connection security: SSH tunnel (`services/database/sshTunnel.ts`) and SSL options; backup tasks persist via `shared/backupTasks.ts` and run in `database/backupScheduler.ts`; schema/operation changes are audited in `database/dbAuditLog.ts` with rules from `shared/sqlAudit.ts`.
- **JDBC engine** (`jdbc` in `shared/databaseEngines.ts`, default capabilities are conservative: 连接/查询/表浏览/数据编辑/导出/事务 on, server-level features off): runtime needs JRE 8+ plus user-supplied driver JARs. The bridge ships compiled as `resources/jdbc/NtbJdbcBridge.class` (source `NtbJdbcBridge.java` next to it; rebuild with `npm run build:jdbc`, target Java 8). `services/database/engines/jdbcBridge.ts` spawns `java -cp <resources/jdbc>:<jars> NtbJdbcBridge` per connection, speaks JSON-lines over stdin/stdout (`connect/info/ping/databases/tables/columns/tableMeta/query/begin/commit/rollback/close`), rejects pending calls with `bridgeExited` when the child dies (lazy re-spawn in `openJdbcSession`), and `shutdownJdbcBridges()` runs on quit so no orphan Java remains.
- Driver JARs come from the native multi-select `dbSelectJdbcDriverFiles` picker and are validated by `validateJdbcDriverPaths` (absolute existing `.jar`); never read driver paths in the renderer. SQL generation for JDBC must go through `dialectOf(entry)` / `jdbcDialect` (driver `quoteString`, castText, null-safe equals, placeholder conversion) and `jdbcTableRef` — never hardcode quote chars. Always quote aliases too: some drivers (H2) uppercase unquoted aliases, e.g. `SELECT COUNT(*) AS ${dialect.quote('total')}`.
- Verify DB features on a disposable container; never touch the user's running containers (mysql57:3306, redis:6379).

## Shortcuts

- No global (system-wide) accelerators (project policy). In-app shortcuts are recorded in Settings → 快捷键: `shortcuts.settings` (default `CmdOrCtrl+,`), plus the action keys in `src/shared/shortcutActions.ts` — `chat_send` (default `Enter`), `database_run` (default `CmdOrCtrl+Enter`), `global_search` (default `CmdOrCtrl+K`, matched in `App.vue` via `matchesAccelerator`). `ALL_SHORTCUT_KEYS` also carries per-tool navigation shortcuts from `navTools.ts`.

## Development

- **DevTools**: open only via `toggleDevTools()` or `DEVTOOLS_MODE` in `src/main/windows/index.ts` (docked at the bottom). Main/settings windows use `titleBarStyle: 'hidden'` with self-drawn controls (`WindowControls.vue`).
- **Storage layout**: resolved by `src/main/utils/appPaths.ts` and applied first thing at startup by `src/main/utils/storageLayout.ts`. The directory name is fixed `ntoolbox` (never derived from app name). Linux follows XDG (`$XDG_CONFIG_HOME`, `$XDG_DATA_HOME`, `$XDG_CACHE_HOME`, `$XDG_STATE_HOME`); Windows uses `%APPDATA%` for config and `%LOCALAPPDATA%` for data/cache/logs; macOS uses `~/Library/Application Support|Caches|Logs`. Roles: config (`config.json`, `.dbkey`), data (`ntoolbox.db`, `memory/`, `skills/`, `plugins/`, `agent/{runs,results,snapshots}/`, `mcp/`, `password-vault.json`), cache (Chromium `sessionData`), logs.
- **Layout migration**: `src/main/utils/layoutMigration.ts` moves a legacy flat profile (db, agent dirs, memory, skills, plugins, Chromium profile) into the new layout once at startup and rewrites absolute artifact paths stored in SQLite; a dev `config.json`/`plugins.json` at the repo root is copied, never deleted. When the new Chromium profile already has an item, pure caches (`Cache`, `Code Cache`, …) are deleted and state data is kept as `<name>.previous`; empty legacy dirs are removed and any remaining known Chromium entry in the config dir produces a size warning. On the first run (no `.layout-migrated` marker) a dev repo `config.json` newer than the target takes over and the previous file is kept as `config.json.previous`; `storageLayout.ts` then picks the key that actually decrypts the active config from all candidates (config dir, repo root, legacy userData roots) and swaps it in, keeping the replaced key as `.dbkey.previous`. Do not reintroduce a `userData` pin or write stray files at the userData root.
- **Build output**: `out/` (electron-vite) → `release/` (electron-builder).
- **UI verification**: run an isolated instance (separate port + `XDG_CONFIG_HOME`), verify with CDP screenshots at wide/narrow widths and both themes, then stop by verified PGID and clean temp files. Never disturb the user's dev instance (5173) or containers.

## Key Details

- **Main process uses ESM**, not CommonJS
- **External modules** for main must be added to `electron.vite.config.ts` → `main.build.rollupOptions.external`
- **Skills system**: AI tools defined in `src/main/skills/builtin/*/skill.json` with `handler.ts` (transpiled to `handler.js` in `out/skills` by `electron.vite.config.ts`)
- **Supported AI providers**: 百炼, Moonshot, 智谱, MiniMax, 火山引擎, DeepSeek, 小米 MiMo, OpenCode, OpenCode Go, OpenAI, Google, Anthropic, Ollama, LM Studio (local providers are keyless: `requiresApiKey: false`, empty key omits `Authorization`)
- **Image hosting**: page does upload + history (limit 100, ≤ 30 MB, png/jpg/jpeg/gif/webp/bmp/svg/avif); providers/link formats in `shared/imageHosts.ts`, configuration in Settings → 图床配置
- **Markdown 文件**: open/save/save-as bound documents with 900ms debounced autosave and recents (`markdown-recents.json`, limit 12) via `services/markdownDocuments.ts`; folders can be opened as a workspace (recent folders limit 8, files under them stay readable) and listed as a left-side tree of `.md/.markdown/.mdown/.txt` files (hidden dirs, `node_modules` and symlinks skipped; entries capped by `MARKDOWN_DOCUMENT_LIMITS.treeMaxEntries/treeMaxDepth`); both recent lists clear from the open menu while folders opened this session stay usable until restart; outline + frontmatter parsing in `shared/markdownDocument.ts`; pasted images upload through `imageHostUploadData`
- **Clipboard history**: persistence toggle + limits `50 | 120 | 200 | 300` (`shared/clipboardSettings.ts`)
- **保留策略**: `app.retention` (`shared/retention.ts`, fields `chat_days | activity_days | usage_days`) drives `services/retention.ts` `applyRetentionPolicy()` at startup: `pruneChatSessions` (pinned sessions always kept, cascade to messages + FTS), `pruneActivityEventsBefore`, and `pruneAiUsageEvents`. Defaults are conservative (chat 0 = off, activity 90 days, usage 180 days); Settings → 存储 →「保留策略」edits them via `patchConfig`.
- **凭据概览**: `shared/credentialOverview.ts` `buildCredentialOverview(config)` returns counts/names only (never secret values) for AI keys, image-host password fields, proxy URL credentials, MCP `env`/`headers`, and saved DB connection passwords; served by the `credentialsOverview` IPC and rendered in Settings → 通用 with links to the owning tabs.
- **诊断信息导出**: `shared/diagnostics.ts` builds the redacted support report (app/runtime versions, locale/theme/log level, last config error, storage size/table/row summary with top tables, extension counts, redacted log tail); `services/diagnostics.ts` gathers it (main.log last 200 lines, `homeDir` → `~`, Bearer/sk-/gh_/URL credentials/key=value secrets stripped), the `diagnosticsExport` IPC opens a save dialog and writes `ntoolbox-diagnostics-<stamp>.txt`, triggered from Settings → 关于. The report text is an English-labeled technical artifact, not localized UI.
- **团队托管配置**: `shared/managedProfile.ts` owns the allowlisted policy paths (`ai.*` model/tool policy, `database.safe_mode|audit|operation_log_enabled`, `network.market_sources`, `extensions.disabled_skills|skill_overrides`) — never add secrets or connection/MCP credentials. `services/managedProfile.ts` stores `managed-profile.json` in the config dir (imported from file or fetched over http/https via `netFetch`, 2 MB cap, uid-local), keeps the pre-management snapshot in `restore`, and `config.ts` re-applies the overlay on every load and save so managed values always win; unloading restores the snapshot. Settings → 通用 →「团队托管配置」exposes status, URL sync, refresh and stop-managing.
- **跨设备同步**: `shared/syncBundle.ts` defines the syncable sections (appearance, shortcuts, notifications, clipboard, market sources, database preferences, SQL generator, AI behavior, memory toggle) and per-section merge by `updated_at`, with timestamps more than 15 minutes in the future clamped to now; sections this device has never synced carry no local modification baseline, so the first sync takes the shared file as the source of truth (config mtime never masquerades as an edit), and changing the sync folder clears the baselines. `services/sync/syncService.ts` writes `ntoolbox-sync.json` into a user-chosen shared folder (any cloud/sync drive, 1 MB cap) and keeps `sync-state.json` (0600, state v2) in the config dir with section hashes, device id, per-section toggles, auto-sync flag, encrypted passphrase and last result. `previewSync()` reports applied/pushed/conflicts before `syncNow()` confirms; recoverable remote errors (`remote-invalid` / `remote-size` / `read-failed` / `locked` / `plaintext`) offer 「以本机覆盖」, which renames the original to `<file>.broken-<timestamp>` first. Disabled sections are neither written nor applied (remote copies stay in the file); `syncCrypto.ts` encrypts the snapshot with scrypt + AES-256-GCM when a passphrase is set (passphrase encrypted via `utils/crypto`, local only); `startAutoSync` runs 15 s after startup and every 10 minutes. Applying a remote snapshot only accepts whitelisted fields — API keys, DB connections, MCP credentials, proxy auth and device paths never enter the file. Settings → 通用 →「跨设备同步」exposes the folder, device name, section toggles, auto sync, passphrase, last-sync summary and manual 立即同步.
- **CLI 伴生**: `bin/ntb-cli.mjs` (npm bin `ntb`) is a dependency-free thin client — it scans the temp dir for `ntoolbox-cli-<pid>.json`, then POSTs `{ cmd, args }` with a Bearer token to the main-process server in `services/servers/cliServer.ts` (127.0.0.1 only, started on app ready, stopped on quit, service file 0600). Commands map only to builtin skills (`toolbox` / `timestamp` / `db-query` / `db-schema`), `runInlineAi`, or the `navigateTo` event — never file ops, config writes, or credentials. DB commands auto-open a saved connection in read-only mode (`shared/databaseConnection.ts` `buildConnectionConfig(..., { forceReadOnly: true })`). The client launches the app with `--hidden` when no live endpoint exists (`NTB_APP` overrides the executable).
