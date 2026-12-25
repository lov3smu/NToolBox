# NToolBox

<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <img src="resources/icon.png" width="120" height="120" alt="NToolBox Logo">
</p>

<p align="center">
  <strong>NToolBox</strong> - Developer Toolbox
</p>

<p align="center">
  A cross-platform desktop app that brings a database client, AI assistant, developer utilities and content tools together
</p>

<p align="center">
  <a href="https://github.com/lov3smu/NToolBox/releases">
    <img src="https://img.shields.io/github/v/release/lov3smu/NToolBox?style=flat-square" alt="Release">
  </a>
  <a href="LICENSE.txt">
    <img src="https://img.shields.io/github/license/lov3smu/NToolBox?style=flat-square" alt="License">
  </a>
</p>

---

## ✨ Overview

NToolBox is an Electron + Vue 3 + TypeScript desktop toolbox for developers: 34 tool pages share one design system, bilingual UI and theming, tools can pass content to each other (staging shelf, send-to, split view), and an extension system loads plugins, skills and MCP connectors.

- **One window** — database, AI, codec, regex, Markdown, image hosting, clipboard and other daily tools without a pile of browser tabs
- **AI everywhere** — a standalone Agent assistant, plus in-place polishing and transformation of selected Markdown / SQL text
- **Extensible** — plugins (skills + connectors) plug in declaratively, and the AI can call external tools provided over MCP
- **Terminal-ready** — the `ntb` command reuses app capabilities and fits into shell pipelines and scripts

## 🗂️ Feature Map

The sidebar is organized as Overview / Core / Files / Dev Tools / Text & Content / System & Resources, and global search `Ctrl+K` finds every page and command by category.

| Category            | Tool                              | Description                                                                     |
| :------------------ | :-------------------------------- | :------------------------------------------------------------------------------ |
| Overview            | Home                              | Workbench entry: frequently used tools, recents and the full tool list         |
| Core                | [AI Assistant](#-ai-assistant)    | Multi-model Agent chat and tool calling                                         |
| Core                | Knowledge Base                    | Import local documents into a knowledge base; AI answers cite source paths and line numbers |
| Core                | [Database Client](#-database-client) | MySQL, PostgreSQL, SQLite and JDBC connections, queries, ER diagrams and data transfer |
| Core                | Redis Client                      | Key browsing / editing, command console, pub/sub and server info                |
| Core                | Terminal                          | Multi-tab local shell (PTY) rendered with xterm and selectable shells           |
| Core                | SQL Script Generator              | Quickly generate standardized SQL script files (FIX / PUBLISH / QUERY)          |
| Files               | File Manager                      | Browse the script storage directory with list / tile / compact views and search |
| Files               | Image Viewer                      | Zoom, pan and rotate local images                                               |
| Dev Tools           | HTTP Client                       | 7 request methods, headers / body / timeout, response headers and JSON formatting |
| Dev Tools           | JSON Parser                       | Format, validate, tree view and path lookup                                     |
| Dev Tools           | YAML Editor                       | Format, live validation, YAML to JSON                                           |
| Dev Tools           | HTML Viewer                       | Sandboxed live preview at different viewport sizes                              |
| Dev Tools           | Regex Tester                      | Live matching, hit highlighting, capture groups and named groups                |
| Dev Tools           | Text Diff                         | Line-by-line comparison, optional case and whitespace ignore, added / removed counts |
| Dev Tools           | Codec                             | Two-way Base64, URL, HTML entity, Unicode, Hex and JSON conversion              |
| Dev Tools           | Timestamp Converter               | Unix timestamp and date conversion, seconds / milliseconds and quick input      |
| Dev Tools           | Cron Expression Builder           | Visual configuration, expression parsing and preview of the next 5 runs         |
| Text & Content      | Markdown Editor                   | Live preview, outline and frontmatter, autosaved documents, direct image upload, in-place AI |
| Text & Content      | WeChat Article Formatter          | One-click Markdown formatting, inline-styled rich-text copy, Mermaid / formula rendering |
| Text & Content      | Text Toolbox                      | Case conversion, line and whitespace cleanup, live character / line / byte counts |
| Text & Content      | Recipe Chains                     | Chain the codec with 13 text operations into reusable processing pipelines      |
| Text & Content      | Staging Shelf                     | Collect content across tools, then send it to any tool                          |
| Text & Content      | Template Center                   | Built-in document / config / data templates, searchable and sendable to target tools |
| System & Resources  | Password Manager                  | Password + local-key-encrypted grouped vault, with a built-in password generator |
| System & Resources  | Projects & Environments           | Per-project environment variables with `{{secret:alias}}` placeholders for secrets |
| System & Resources  | Image Hosting                     | GitHub, Gitee, SM.MS, Imgur, Qiniu, OSS, COS, S3 / MinIO                        |
| System & Resources  | Clipboard Manager                 | Text and image history, pinning, type filters, persistence toggle                |
| System & Resources  | Scheduled Tasks                   | Timed HTTP requests, Recipe / AI processing written to files, clipboard history cleanup |
| System & Resources  | Local Automation                  | Trigger Recipe / AI / HTTP actions on clipboard changes, finished uploads or successful queries |
| System & Resources  | Activity Timeline                 | Aggregates queries, uploads, backups, AI runs and file changes, filterable by range |
| System & Resources  | System Tools                      | Listening ports and process usage, SSL certificate checks                       |
| Extensions          | [Extension Market](#-extension-system) | Discover, install and manage plugins, skills and connectors (MCP)          |
| Settings            | Settings                          | App configuration, models, network, image hosting, shortcuts and extension management; hover names on navigation |

## 🤖 AI Assistant

A built-in single-Agent loop (plan → tool calls → reflection → summary) that can be interrupted at any time.

- **Multi-model** — Bailian, Kimi (Moonshot), Zhipu AI, MiniMax, Volcano Ark, DeepSeek, Xiaomi MiMo, OpenCode / OpenCode Go, OpenAI, Google, Anthropic; local Ollama and LM Studio need no API key
- **Agent capabilities** — execution plans (live step status), parallel tool calls, result reflection, success reflection and replanning, execution summary; runs can continue after exceeding the step budget
- **Execution chain** — streamed thinking, plans, tool arguments and results with collapsible sections; Chat / Traces / Cost / Memory tabs hold run records, spend grouped by entry and session (with monthly budget alerts) and global / project memory
- **Multimodal** — image and text attachments, Auto / Thinking / Fast modes; thinking parameters adapt to each vendor's rules automatically
- **Tool approval** — three policies (ask before writes / ask only for high-risk / auto-run); file writes show a dry-run diff first and keep rollback snapshots; every run has an audit trail
- **Tool result budget** — oversized results are truncated to disk with paged reads; budget and retention are configurable
- **Context management** — history is compressed into a summary at 70% of the context window while recent messages are kept; context usage, rate and token counts sit below the input box
- **Reliability** — request retry with backoff, automatic fallback models, per-provider and per-model context window detection
- **Sessions & memory** — sessions bind to project workspaces with pinning, rename, fork and archive; global / project memory is captured automatically and can be injected into conversations
- **Knowledge citations** — local documents are indexed and searched by keyword; citations carry source path, line number and excerpt, and export with the conversation as Markdown
- **Scenario presets** — Thrifty / Long task / Strict approval presets adjust temperature, compression, steps and tool budget in one click
- **In-place AI** — select text in the Markdown or SQL editor to polish, summarize, translate or explain it directly

## 🗄️ Database Client

A connection manager and daily operations workbench for MySQL, PostgreSQL, SQLite and generic JDBC, hiding unavailable features per engine capability.

| Capability                                                                  | MySQL | PostgreSQL |  SQLite  |
| :-------------------------------------------------------------------------- | :---: | :--------: | :------: |
| Connection (encrypted storage / read-only / SSH tunnel / SSL)               |  ✅   |     ✅     | Local file |
| SQL editor, parameterized queries, history and favorites                    |  ✅   |     ✅     |    ✅    |
| Result-set editing write-back, paging / filtering / sorting, lazy large fields | ✅ |     ✅     |    ✅    |
| Result charts (bar / line / pie) and masked exports                         |  ✅   |     ✅     |    ✅    |
| ER diagram, data transfer (schema / data), import / export                  |  ✅   |     ✅     |    ✅    |
| Execution plan (Explain)                                                    |  ✅   |     ✅     |    ✅    |
| Triggers                                                                    |  ✅   |     ✅     |    ✅    |
| Cancel running queries                                                      |  ✅   |     ✅     |    —     |
| Stored procedures / functions                                               |  ✅   |     ✅     |    —     |
| Sessions & locks, instance status, capacity health checks, user privileges  |  ✅   |     —      |    —     |
| Visual table designer and create table                                      |  ✅   |     —      |    —     |
| Scheduled backups, schema comparison                                        |  ✅   |     —      |    —     |
| Events                                                                      |  ✅   |     —      |    —     |

- **JDBC engine** — requires JRE 8+ and user-supplied driver JARs; connections, queries, table browsing, data editing, exports and transactions run through a local bridge, with SQL generated per driver dialect
- **Query workbench** — SQL editor, parameterized queries, execution history and favorites
- **Table data** — total count reused across pages, filtering and sorting, field management, JSON / binary cell display
- **Safety & audit** — safe mode, read-only connections, SQL audit rules, operation log
- **Result visualization** — switch the current page between table and chart (bar / line / pie) with a vertically resizable result area; the grid supports row numbers, full-result search with "matches only", frozen columns, whole-row / selection JSON copy and selection stats

## 🧵 Redis & Terminal

- **Redis client** — same layout as the database client (draggable searchable connection sidebar listing every database of the current connection, right-click menu, tab bar in the main panel and a bottom status bar; double-click a database to select it and open the browser, refreshing never drops a live connection), connection management (encrypted password storage / read-only / TLS / SSH tunnel), SCAN key browsing with type filters (switch between a tree view grouped by `:` / `/` namespaces and a flat list, hover to delete, right-click to open / copy key name / rename / set TTL / delete), paged viewing and editing for string and collection types (strings support copy and one-click JSON formatting), TTL / rename / create / delete, command console (`host:port[db]>` prompt, quick commands, history and copyable output), pub/sub message stream, server INFO overview
- **Local terminal** — multi-tab shell on node-pty + xterm.js, automatically lists available system shells, with font / scrollback / cursor blink / background color settings (follow the app theme or pick a custom background with a readable foreground), copy-on-select, link opening and process exit notices

## 🧩 Extension System

The Extension Market discovers and installs; Settings → "Extension Management" reviews, enables and uninstalls.

- **Plugins** — skills (instructions) + connectors (MCP) packaged together, installable from a local directory or the market
- **Declarative contribution points** — `plugin.json` can declare commands (navigate to a tool / open settings / send content), templates and read-only panels (API v2) that join the command palette, Template Center or Extension Manager after install, without running arbitrary scripts
- **Sandbox actions** — declare actions executed by built-in app capabilities (text and codec transforms, HTTP requests, plugin-local storage) with least-privilege permissions, per-action confirmation on first run and host allowlists
- **Plugin development** — Help → Plugin development guide opens a built-in reference for manifests, permissions, declarative modules and samples; the source document is `resources/help/plugin-development.md`
- **Skills** — built-in skills work offline, open-source skills can be installed from ClawHub, and single skills support overrides and disabling
- **Office documents** — built-in `word` / `ppt` / `excel` skills generate DOCX, PPTX and XLSX into the current workspace
- **Git worktree** — the built-in `git-worktree` skill lists/creates/removes isolated worktrees; linked worktrees are marked in the workspace panel
- **Connectors** — connects to the official MCP registry to give the AI assistant external tools
- **MCP Server** — the app itself can also act as an MCP server (loopback 127.0.0.1 only, Bearer token) exposing 9 tools to external AI clients: toolbox, timestamp, cron, password generator, web search / fetch, knowledge search and read-only database queries

## ⌨️ Terminal CLI

`bin/ntb-cli.mjs` (npm bin `ntb`) is a zero-dependency thin client: it discovers the running app and forwards commands through a localhost interface protected by a one-time token; when the app is not running it launches it with `--hidden`.

```bash
npm link                               # register the ntb command (or run node bin/ntb-cli.mjs directly)
ntb status                             # connection status
echo hello | ntb codec base64          # encode / decode, text transforms, regex, JSON, timestamps
ntb regex "\d+" "Order 42 and 7"
ntb json --file package.json --indent 2
ntb db query local "SELECT * FROM users" --limit 20   # reuse a saved connection, read-only
ntb db export local users --out users.csv             # export table data (csv / json / sql / markdown)
ntb sql-template list --status active                 # list team SQL templates
ntb recipe list                        # list Recipe chains; recipe run executes one
cat changelog.md | ntb ai summarize
ntb open database                      # open the page in the app
```

When text is omitted or passed as `-`, it is read from stdin; `--json` prints the full result; packaged builds can point to the executable via `NTB_APP`. The CLI can only invoke built-in skills (codec, regex, data query / export, SQL templates, Recipes, etc.), in-place AI and page navigation — no file operations, config writes or credential reads.

## 📦 Installation

### Download

Download the installer for your platform from [Releases](https://github.com/lov3smu/NToolBox/releases):

|    Platform    |                File formats                | Notes                          |
| :------------: | :----------------------------------------: | :----------------------------- |
| 🪟 Windows     |     `.exe` (NSIS installer / portable)     | Standard installer or portable |
|  🍎 macOS      |              `.dmg` / `.zip`               | Intel and Apple Silicon        |
|  🐧 Linux      | `.AppImage` / `.deb` / `.rpm` / `.tar.gz`  | Common formats for major distributions |

### System Requirements

- **Windows**: Windows 10 or later (x64)
- **macOS**: macOS 10.15 (Catalina) or later (Intel / Apple Silicon)
- **Linux**: Ubuntu 18.04+ or other compatible distributions (x64)
- **Memory**: at least 2 GB RAM
- **Disk space**: at least 100 MB free

### Run from Source

Requires Node.js 20.19+ or 22.12+.

```bash
git clone https://github.com/lov3smu/NToolBox.git
cd NToolBox
npm install
npm run dev
```

## 🚀 Quick Start

### First Use

1. Press `Ctrl+K` to open global search and find tools or commands by category; the left sidebar works too
2. Enter provider API keys and pick models in Settings → "Models" to use the AI assistant and in-place AI
3. Tune persona, temperature, scenario models, approval policy and Agent runtime settings in Settings → "AI Assistant"
4. Create a database connection: choose the engine → fill in host / account (pick a file for SQLite; pick driver JARs for JDBC) → test and save

### Common Configuration

| Need                                  | Location                       |
| :------------------------------------ | :----------------------------- |
| API keys, models, endpoint URLs       | Settings → Models              |
| Persona, approval policy, presets     | Settings → AI Assistant        |
| Image hosting providers and link formats | Settings → Image Hosting    |
| Proxy, mirror sources                 | Settings → Network             |
| Sync and managed profile              | Settings → General             |

## 📝 Configuration & Data

### Config File

Development and packaged builds behave the same and use the platform config directory (a legacy `config.json` at the repository root is only copied once as a migration source on first launch):

- Linux: `$XDG_CONFIG_HOME/ntoolbox/config.json` (default `~/.config/ntoolbox/config.json`)
- Windows: `%APPDATA%\ntoolbox\config.json`
- macOS: `~/Library/Application Support/ntoolbox/config.json`

The config is a nested structure (`config_version` identifies the version, older formats migrate automatically at startup); secrets such as API keys are encrypted with the local key (`.dbkey`) before being written to disk.

| Group                                 | Contents                                                                                                                                    |
| :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------ |
| `app`                                 | Launch at login, close behavior, recent tools count on Home, log level, shortcuts                                                           |
| `appearance`                          | Theme mode, color theme, font size, UI language                                                                                             |
| `update`                              | Auto-update toggle and check interval                                                                                                       |
| `network`                             | Proxy mode (system / direct / manual), bypass list, market mirror sources                                                                   |
| `database`                            | Connections and groups, safe mode, paging and refresh, audit rules, backup / transfer tasks, editor preferences                             |
| `sql_generator`                       | Script root directory, developer info, database and script types                                                                            |
| `ai`                                  | Providers and keys, models, compatible endpoints, fallback models, persona and temperature, context compression, attachment limits, Agent runtime and tool budget, approval policy, retry backoff, usage display |
| `memory`                              | Automatic memory capture toggle                                                                                                             |
| `image_hosting`                       | Image hosting providers, active provider and link format                                                                                    |
| `extensions`                          | MCP connectors, disabled and overridden skills                                                                                              |
| `notifications` / `clipboard_history` | Notification toggles, clipboard persistence and retention count                                                                             |

### Data & Logs

Outside the config directory, the platform data directory holds runtime data: `ntoolbox.db` (sessions, history, traces and other SQLite data), `memory/`, `skills/`, `plugins/`, `agent/`, `mcp/`, `password-vault.json`, the MCP Server access token (`mcp-server.json`) and more; caches and logs live in the platform cache / logs directories. The legacy directory layout is migrated automatically on first launch.

### Backup, Sync & Managed Profile

- **Config export / import** — Settings → General, export a JSON backup or restore from one
- **Cross-device sync** — pick a cloud-drive shared folder and merge per section (appearance, shortcuts, notifications, clipboard, mirror sources, database preferences, AI behavior, etc.); optional passphrase encryption, and API keys, connection credentials and proxy auth never enter the sync file
- **Team managed profile** — import team policy from a file or URL; managed fields always win until management is stopped, which restores local settings

### Keyboard Shortcuts

Tools do not take global shortcuts; open them from the sidebar or global search.

| Action              | Shortcut                        |
| :------------------ | :------------------------------ |
| Global search       | Ctrl+K                          |
| Settings            | Ctrl+, (customizable in Settings) |
| Run query (database) | Ctrl+Enter                     |

macOS uses Cmd instead of Ctrl.

## 🛠️ Development

### Commands

```bash
npm run dev           # start development mode
npm run test          # run the full test suite (365 files / 2500 cases)
npm run test:watch    # watch mode
npm run test:e2e      # CDP smoke on the build output (routes + 5 real business flows)
npm run test:staging  # production-only staging install and startup smoke
npm run bench:lists   # isolated Clipboard/FileExplorer list baseline (needs build output)
npm run bench:ipc     # isolated main-process IPC baseline (needs build output; opt-in metrics)
npm run bench:bundle  # isolated renderer chunk / lazy-route baseline (needs build output; manifest during measurement)
npm run bench:startup # isolated cold-start baseline (needs build output; 20 visible runs by default)
npm run eval          # Agent evaluation suite
npm run scaffold:module -- <id> # generate a minimal ToolModule scaffold (registration remains manual)
npm run lint:check    # ESLint check
npm run format:check  # Prettier check
npm run build         # build all platforms
npm run build:win     # build Windows (x64)
npm run build:linux   # build Linux (x64)
npm run build:mac     # build macOS (x64)
npm run build:jdbc    # rebuild the JDBC bridge (target Java 8)
```

### Constants

- App-wide constants (identity, update interval, config enums/ranges) live in `src/shared/constants/app.ts`.
- Renderer UI sizes, icon sizes and `normalizeComponentSize` live in `src/renderer/src/constants/`.
- Domain constants stay beside their domain module and normalizers; do not create a giant constants barrel.

### Project Structure

```
NToolBox/
├── bin/ntb-cli.mjs         # terminal CLI thin client
├── bin/ntb-module-init.mjs # ToolModule scaffold (ntb-module / scaffold:module)
├── scripts/                # e2e smoke and JDBC bridge build scripts
├── src/
│   ├── shared/             # contracts shared by main and renderer
│   │   ├── constants/app.ts    # app identity, update interval, config enums/ranges
│   │   ├── ipc.ts          # IPC aggregate barrel (four public exports)
│   │   ├── ipc/            # owner-domain IPC contract fragments
│   │   ├── navTools.ts     # navigation registry (sidebar / menu / tray / search)
│   │   ├── databaseEngines.ts  # database engines and capability matrix
│   │   ├── aiBehavior.ts   # persona, temperature, scenario models, approval policy
│   │   ├── network.ts      # proxy modes and mirror sources
│   │   ├── imageHosts.ts   # image hosting providers and link formats
│   │   ├── mcpServer.ts    # catalog and defaults of the outbound MCP server
│   │   └── …               # i18n, pluginBundle, notifications, etc.
│   ├── main/               # Electron main process (ESM / TypeScript; skill handler.ts builds to handler.js)
│   │   ├── ipc/            # IPC registration (handlers/ split by domain)
│   │   ├── services/
│   │   │   ├── ai/         # provider registry, capabilities, retry, fallback, usage
│   │   │   ├── agent/      # Agent loop, context compression, memory, workspaces, tool policy / preview / results, traces, snapshots
│   │   │   ├── database/   # multi-engine drivers and dialects, JDBC bridge, connection / query / transfer / sessions, SSH tunnel, audit, backup scheduler
│   │   │   ├── extensions/ # skills, plugin installer, ClawHub, MCP registry and connections
│   │   │   ├── config/     # config read/write, normalization, validation, migration, transfer
│   │   │   ├── network/    # proxy application, netFetch / createRequest, HTTP client
│   │   │   ├── clipboard/  # clipboard capture, history and paths
│   │   │   ├── sync/       # cross-device sync and snapshot crypto
│   │   │   ├── servers/    # outbound MCP server and CLI localhost interface
│   │   │   ├── activity/   # activity events
│   │   │   ├── automation/ # automation engine and scheduled tasks
│   │   │   └── …           # imageHost, templates, updater, etc.
│   │   ├── skills/builtin/ # built-in AI skills (skill.json + handler.ts, built to handler.js)
│   │   ├── utils/          # paths, storage layout, icons, logging, crypto
│   │   ├── windows/        # window management
│   │   └── ui/             # menu, tray
│   ├── preload/            # preload scripts (bridge generated from shared/ipc.ts)
│   └── renderer/src/
│       ├── views/          # page components (<domain>/index.vue; database/, settings/ split by domain)
│       ├── constants/      # UI size/icon constants and normalizeComponentSize
│       ├── components/     # layered shared components (base/layout/business/electron, see components/AGENTS.md)
│       ├── composables/    # useConfig, useSidebar, useToast, etc.
│       ├── styles/         # global/ CSS variables, scss/ tool layer, feature CSS
│       └── …               # api, utils, router, i18n
├── resources/              # app icons, JDBC bridge artifact and Java source
├── tests/                  # vitest tests (365 files / 2500 cases)
├── AGENTS.md               # standards index (commands, architecture, rule routing)
├── .agents/                # detailed standards (conventions / constraints / rules/)
└── …
```

### Documentation

- [AGENTS.md](./AGENTS.md) — standards index: commands, architecture tree, rule routing
- [.agents/](./.agents) — detailed standards: code & docs conventions, constraints, per-domain rules
- [README.md](./README.md) — 简体中文 README

## 🔧 Tech Stack

| Technology                                                                                                          | Purpose                        |
| :------------------------------------------------------------------------------------------------------------------ | :----------------------------- |
| [Electron](https://www.electronjs.org/)                                                                             | Cross-platform desktop framework |
| [Vue 3](https://vuejs.org/) / [Vue Router](https://router.vuejs.org/)                                               | Progressive framework and routing |
| [electron-vite](https://electron-vite.org/) / [Vite](https://vitejs.dev/)                                           | Build setup and tooling        |
| [TypeScript](https://www.typescriptlang.org/) / [vue-tsc](https://github.com/vuejs/language-tools)                   | Type system (all layers migrated) |
| [Sass](https://sass-lang.com/) / CSS Modules                                                                        | Four-layer style system        |
| [electron-builder](https://www.electron.build/)                                                                     | App packaging                  |
| [electron-updater](https://github.com/electron-userland/electron-updater)                                           | Auto update                    |
| [mysql2](https://github.com/sidorares/node-mysql2)                                                                  | MySQL client                   |
| [pg](https://github.com/brianc/node-postgres)                                                                       | PostgreSQL client              |
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)                                                       | SQLite driver (N-API)          |
| [JDBC](https://docs.oracle.com/javase/tutorial/jdbc/)                                                               | Generic database access (JRE 8+, user-supplied driver JARs) |
| [CodeMirror 6](https://codemirror.net/)                                                                             | Code editor                    |
| [marked](https://github.com/markedjs/marked) / [DOMPurify](https://github.com/cure53/DOMPurify)                     | Markdown rendering and HTML sanitizing |
| [highlight.js](https://highlightjs.org/) / [Mermaid](https://mermaid.js.org/) / [MathJax](https://www.mathjax.org/) | Highlighting, diagrams and formulas |
| [js-yaml](https://github.com/nodeca/js-yaml)                                                                        | YAML parsing                   |
| [Vitest](https://vitest.dev/)                                                                                       | Unit testing                   |

## 📄 License

This project is open source under the [MIT License](LICENSE.txt).

## 👨‍💻 Author

**lov3smu** — Email: [imancoka@gmail.com](mailto:imancoka@gmail.com) · GitHub: [@lov3smu](https://github.com/lov3smu)

## 🙏 Acknowledgements

Thanks to everyone who offered suggestions and help for this project! If you find it useful, a ⭐ Star is always welcome.
