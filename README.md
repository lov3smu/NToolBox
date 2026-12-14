# NToolBox

<p align="center">
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

<p align="center">
  <img src="resources/icon.png" width="120" height="120" alt="NToolBox Logo">
</p>

<p align="center">
  <strong>NToolBox</strong> - 开发者工具箱
</p>

<p align="center">
  把数据库客户端、AI 助手、开发小工具与内容处理集成在一个跨平台桌面应用里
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

## ✨ 简介

NToolBox 是一款面向开发者的 Electron + Vue 3 + TypeScript 桌面工具箱：34 个工具页面共享同一套设计系统、中英文界面与主题体系，工具之间可以互相传递内容（暂存架、发送到、分屏），并通过扩展系统加载插件、技能与 MCP 连接器。

- **一个窗口** — 数据库、AI、编码、正则、Markdown、图床、剪贴板等日常工具不再开一堆网页
- **AI 贯穿全局** — 独立的 Agent 助手，同时可对 Markdown / SQL 选中内容就地润色与转换
- **可扩展** — 插件（技能 + 连接器）声明式接入，AI 可调用 MCP 提供的外部工具
- **终端可用** — `ntb` 命令复用应用能力，方便接入 shell 管道与脚本

## 🗂️ 功能地图

侧边栏按「概览 / 核心 / 文件 / 开发工具 / 文本与内容 / 系统与资源」组织，全局搜索 `Ctrl+K` 可按分类检索所有页面与命令。

| 分类       | 工具                           | 说明                                                          |
| :--------- | :----------------------------- | :------------------------------------------------------------ |
| 概览       | 首页                           | 工作台入口：常用工具、最近使用与全部工具一览                  |
| 核心       | [AI 助手](#-ai-助手)           | 多模型 Agent 对话与工具调用                                   |
| 核心       | 外挂知识库                     | 导入本地资料建立知识库，AI 检索后按来源路径与行号引用         |
| 核心       | [数据库客户端](#-数据库客户端) | MySQL、PostgreSQL、SQLite、JDBC 连接与查询，ER 图与数据传输   |
| 核心       | Redis 客户端                   | 键浏览 / 编辑、命令控制台、发布订阅与服务器信息               |
| 核心       | 终端                           | 多标签本地 Shell（PTY），xterm 渲染与可选 Shell               |
| 核心       | SQL 脚本生成                   | 快速生成规范化的 SQL 脚本文件（FIX / PUBLISH / QUERY）        |
| 文件       | 文件管理器                     | 浏览脚本存储目录，列表 / 平铺 / 紧凑视图与排序搜索            |
| 文件       | 图片浏览器                     | 本地图片缩放、平移与旋转                                      |
| 开发工具   | HTTP 客户端                    | 7 种请求方法，请求头 / 请求体 / 超时，响应头与 JSON 格式化    |
| 开发工具   | JSON 解析器                    | 格式化、校验、树形视图与路径定位                              |
| 开发工具   | YAML 编辑器                    | 格式化、实时校验、YAML 转 JSON                                |
| 开发工具   | HTML 查看器                    | 沙箱化实时预览，支持不同视口尺寸                              |
| 开发工具   | 正则测试器                     | 实时匹配、命中高亮、捕获组与命名分组明细                      |
| 开发工具   | 文本对比                       | 按行比较，可忽略大小写与空白，统计新增 / 删除                 |
| 开发工具   | 编码转换                       | Base64、URL、HTML 实体、Unicode、Hex 与 JSON 双向转换         |
| 开发工具   | 时间戳转换                     | Unix 时间戳与日期互转，秒 / 毫秒与快捷输入                    |
| 开发工具   | Cron 表达式生成器              | 图形化配置、表达式反解析与最近 5 次执行预览                   |
| 文本与内容 | Markdown 编辑器                | 实时预览、大纲与 Frontmatter、自动保存文档、图片直传、就地 AI |
| 文本与内容 | 公众号文章排版                 | Markdown 一键排版、内联样式富文本复制、Mermaid / 公式渲染     |
| 文本与内容 | 文本工具箱                     | 大小写、行处理与空白清理，实时字符 / 行 / 字节统计            |
| 文本与内容 | 链式 Recipe                    | 把编码转换与 13 种文本操作串成可复用的处理链                  |
| 文本与内容 | 暂存架                         | 跨工具收集内容，再发送到任意工具                              |
| 文本与内容 | 模板中心                       | 内置文档 / 配置 / 数据模板，可搜索并发送到目标工具            |
| 系统与资源 | 密码管理                       | 管理密码 + 本机密钥加密的分组密码库，内置密码生成器           |
| 系统与资源 | 项目与环境                     | 按项目维护环境变量，密钥统一以 `{{secret:别名}}` 占位         |
| 系统与资源 | 图床                           | GitHub、Gitee、SM.MS、Imgur、七牛云、OSS、COS、S3 / MinIO     |
| 系统与资源 | 剪贴板管理                     | 文本与图片历史、置顶、类型筛选、持久化开关                    |
| 系统与资源 | 计划任务                       | 定时 HTTP 请求、Recipe / AI 处理写入文件、清理剪贴板历史       |
| 系统与资源 | 本地自动化                     | 剪贴板变化、上传完成或查询成功时触发 Recipe / AI / HTTP 动作   |
| 系统与资源 | 活动时间线                     | 聚合查询、上传、备份、AI 运行与文件改动，可按范围筛选         |
| 系统与资源 | 系统工具                       | 监听端口与进程占用、SSL 证书检查                              |
| 扩展       | [扩展市场](#-扩展系统)         | 插件、技能与连接器（MCP）的发现、安装与管理                   |
| 设置       | 设置                           | 应用配置、模型、网络、图床、快捷键与扩展管理；导航悬停展示名称 |

## 🤖 AI 助手

内置单 Agent 闭环（规划 → 工具调用 → 反思 → 总结），并支持随时中断。

- **多模型** — 百炼、Kimi（Moonshot）、智谱AI、MiniMax、火山方舟、DeepSeek、小米 MiMo、OpenCode / OpenCode Go、OpenAI、Google、Anthropic；本地 Ollama 与 LM Studio 免 Key
- **Agent 能力** — 执行计划（步骤状态实时更新）、并行工具调用、结果反思、成功反思与重规划、执行总结；超过轮次预算可续跑
- **执行链路** — 流式展示思考过程、计划、工具参数与结果，可折叠收起；对话 / 轨迹 / 成本 / 记忆四个标签页分别承载运行记录、按入口与会话的花费统计（含月度预算提醒）与全局 / 项目记忆
- **多模态** — 图片与文本附件，Auto / 思考 / 快速三档模式；各服务商的 thinking 参数按厂商规则自动适配
- **工具审批** — 三档策略（写操作前询问 / 仅高危询问 / 自动执行）；文件写入先出 dry-run 差异预览，保留快照可回滚；每次运行有审计轨迹
- **工具结果预算** — 超限结果截断落盘，支持分页读取；预算与保留天数可配
- **上下文管理** — 达到窗口 70% 自动压缩历史为摘要并保留最近消息；输入框下方展示上下文占比、速率与 token 用量
- **稳定性** — 请求重试退避、备用模型自动切换、上下文窗口按服务商与模型识别
- **会话与记忆** — 会话绑定项目工作区，支持置顶、重命名、分叉、归档；全局 / 项目记忆自动沉淀并可注入对话
- **知识库引用** — 本地资料建库后按关键词检索，引用带来源路径、行号与摘要，可随会话导出 Markdown
- **场景预设** — 省钱 / 长任务 / 严格审批三套预设，一键调整温度、压缩、轮次与工具预算
- **就地 AI** — Markdown 与 SQL 编辑器选中内容后直接润色、摘要、翻译或解释

## 🗄️ 数据库客户端

面向 MySQL、PostgreSQL、SQLite 与通用 JDBC 的连接管理与日常运维工作台，按引擎能力自动隐藏不可用功能。

| 能力                                         | MySQL | PostgreSQL |  SQLite  |
| :------------------------------------------- | :---: | :--------: | :------: |
| 连接（加密存储 / 只读 / SSH 隧道 / SSL）     |  ✅   |     ✅     | 本地文件 |
| SQL 编辑器、参数化查询、历史与收藏           |  ✅   |     ✅     |    ✅    |
| 结果集编辑回写、分页筛选排序、大字段按需加载 |  ✅   |     ✅     |    ✅    |
| 结果图表（柱状 / 折线 / 饼图）与导出脱敏     |  ✅   |     ✅     |    ✅    |
| ER 图、数据传输（结构 / 数据）、导入导出     |  ✅   |     ✅     |    ✅    |
| 执行计划（Explain）                          |  ✅   |     ✅     |    ✅    |
| 触发器                                       |  ✅   |     ✅     |    ✅    |
| 取消执行中的查询                             |  ✅   |     ✅     |    —     |
| 存储过程 / 函数                              |  ✅   |     ✅     |    —     |
| 会话与锁、实例状态、容量健康检查、用户权限   |  ✅   |     —      |    —     |
| 可视化表设计器与新建表                       |  ✅   |     —      |    —     |
| 定时备份、表结构对比                         |  ✅   |     —      |    —     |
| 事件（Events）                               |  ✅   |     —      |    —     |

- **JDBC 引擎** — 运行需 JRE 8+ 与自备驱动 JAR；连接、查询、表浏览、数据编辑、导出与事务经本地桥接执行，SQL 按驱动方言生成
- **查询工作台** — SQL 编辑器、参数化查询、执行历史与收藏夹
- **表数据** — 分页复用总数、筛选排序、字段管理、JSON / 二进制单元格展示
- **安全与审计** — 安全模式、只读连接、SQL 审核规则、操作日志
- **结果可视化** — 当前页数据一键切换表格 / 图表（柱状 / 折线 / 饼图），可拖拽调高结果区；结果网格支持行号、全量搜索与「仅匹配」、冻结列、整行 / 选区 JSON 复制与选区统计

## 🧵 Redis 与终端

- **Redis 客户端** — 与数据库客户端一致的布局（可拖拽与搜索的连接侧栏、展开列出当前连接的全部数据库、右键菜单、主面板页签栏与底部状态栏；双击数据库即选中并打开浏览器，刷新不会断开连接）、连接管理（加密存储密码 / 只读 / TLS / SSH 隧道）、SCAN 键浏览与类型过滤（键列表可按 `:` / `/` 命名空间切换树视图与列表视图，悬停删除、右键打开 / 复制键名 / 重命名 / 过期时间 / 删除）、字符串与集合类型分页查看与编辑（字符串支持复制与一键格式化 JSON）、TTL / 重命名 / 新建 / 删除、命令控制台（`host:port[db]>` 提示符、快捷命令、历史与结果复制）、发布订阅消息流、服务器 INFO 概览
- **本地终端** — node-pty + xterm.js 多标签 Shell，自动列出系统可用 Shell，支持字体 / 滚动缓冲 / 光标闪烁 / 背景配色设置（跟随应用主题或自定义背景，自动匹配可读前景）、选中即复制、链接打开与进程退出提示

## 🧩 扩展系统

扩展市场负责发现与安装，设置 →「扩展管理」负责查看、启用与卸载。

- **插件** — 技能（instructions）+ 连接器（MCP）打包分发，支持本地目录与市场安装
- **声明式贡献点** — `plugin.json` 可声明命令（跳转工具 / 打开设置 / 发送内容）、模板与只读面板（API v2），安装后进入命令面板、模板中心或扩展管理内查看，不执行任意脚本
- **沙箱动作** — 声明由应用内置能力执行的动作（文本与编码转换、HTTP 请求、插件本地存储），按动作派生最小权限，首次运行逐项确认，主机访问受白名单限制
- **插件开发** — 顶部「帮助 → 插件开发说明」内置插件清单、权限、声明式模块与示例参考；文档源码位于 `resources/help/plugin-development.md`
- **技能** — 内置技能离线可用，可安装 ClawHub 开源技能，支持单技能覆盖与禁用
- **Office 文档** — 内置 `word` / `ppt` / `excel` 技能，AI 可按结构化内容生成 DOCX、PPTX、XLSX 到当前工作区
- **Git worktree** — 内置 `git-worktree` 技能可列出/创建/移除隔离工作树；绑定 linked worktree 时工作区面板显示 worktree 标记
- **连接器** — 接入官方 MCP registry，为 AI 助手提供外部工具
- **MCP Server** — 应用自身也可作为 MCP 服务器（仅监听 127.0.0.1 + Bearer 令牌），向外部 AI 客户端提供工具箱、时间戳、Cron、密码生成、网页搜索 / 抓取、知识库检索与只读数据库查询等 9 个工具

## ⌨️ 终端 CLI

`bin/ntb-cli.mjs`（npm bin `ntb`）是零依赖的瘦客户端：自动发现运行中的应用，通过带一次性 token 的本机接口转发命令；应用未运行时以 `--hidden` 自动启动。

```bash
npm link                               # 注册 ntb 命令（或直接 node bin/ntb-cli.mjs）
ntb status                             # 连接状态
echo hello | ntb codec base64          # 编码 / 解码、文本转换、正则、JSON、时间戳
ntb regex "\d+" "订单 42 与 7"
ntb json --file package.json --indent 2
ntb db query local "SELECT * FROM users" --limit 20   # 复用已保存连接，只读
ntb db export local users --out users.csv             # 导出表数据（csv / json / sql / markdown）
ntb sql-template list --status active                 # 列出团队 SQL 模板
ntb recipe list                        # 列出 Recipe 链，recipe run 可直接执行
cat changelog.md | ntb ai summarize
ntb open database                      # 在应用中打开对应页面
```

文本省略或传 `-` 时从标准输入读取；`--json` 输出完整结果；打包版可用 `NTB_APP` 指定可执行文件。CLI 只能调用内置技能（编码转换、正则、数据查询 / 导出、SQL 模板、Recipe 等）、就地 AI 与页面跳转，不提供文件操作、配置写入或凭据读取。

## 📦 安装

### 下载安装

从 [Releases](https://github.com/lov3smu/NToolBox/releases) 下载对应平台安装包：

|    平台    |                 文件格式                  | 说明                   |
| :--------: | :---------------------------------------: | :--------------------- |
| 🪟 Windows |      `.exe` (NSIS 安装程序 / 便携版)      | 标准安装包或免安装版本 |
|  🍎 macOS  |              `.dmg` / `.zip`              | Intel 与 Apple Silicon |
|  🐧 Linux  | `.AppImage` / `.deb` / `.rpm` / `.tar.gz` | 主流发行版通用格式     |

### 系统要求

- **Windows**: Windows 10 或更高版本 (x64)
- **macOS**: macOS 10.15 (Catalina) 或更高版本 (Intel / Apple Silicon)
- **Linux**: Ubuntu 18.04+ 或其他兼容发行版 (x64)
- **内存**: 至少 2GB RAM
- **磁盘空间**: 至少 100MB 可用空间

### 从源码运行

需要 Node.js 20.19+ 或 22.12+。

```bash
git clone https://github.com/lov3smu/NToolBox.git
cd NToolBox
npm install
npm run dev
```

## 🚀 快速开始

### 首次使用

1. `Ctrl+K` 打开全局搜索，按分类查找工具或命令；也可从左侧导航进入
2. 在 设置 →「模型」中填写服务商 API Key 并选择模型，即可使用 AI 助手与就地 AI
3. 在 设置 →「AI 助手」中调整人设、温度、场景模型、审批策略与 Agent 运行参数
4. 数据库客户端新建连接：选择引擎 → 填写地址 / 账户（SQLite 直接选择文件；JDBC 选择驱动 JAR）→ 测试并保存

### 常用配置入口

| 需求                     | 位置            |
| :----------------------- | :-------------- |
| API Key、模型、接口地址  | 设置 → 模型     |
| 人设、审批策略、场景预设 | 设置 → AI 助手  |
| 图床服务商与链接格式     | 设置 → 图床配置 |
| 代理、镜像源             | 设置 → 网络     |
| 同步与托管               | 设置 → 通用     |

## 📝 配置与数据

### 配置文件

开发与打包环境一致，统一使用平台配置目录（仓库根目录的旧 `config.json` 仅在首次启动时作为迁移来源被复制）：

- Linux: `$XDG_CONFIG_HOME/ntoolbox/config.json`（默认 `~/.config/ntoolbox/config.json`）
- Windows: `%APPDATA%\ntoolbox\config.json`
- macOS: `~/Library/Application Support/ntoolbox/config.json`

配置为嵌套结构（`config_version` 标识版本，旧格式启动时自动迁移）；API Key 等密钥经本机密钥（`.dbkey`）加密后落盘。

| 分组                                  | 内容                                                                                                       |
| :------------------------------------ | :--------------------------------------------------------------------------------------------------------- |
| `app`                                 | 开机自启、关闭行为、首页最近工具数、日志级别、快捷键                                                       |
| `appearance`                          | 主题模式、配色主题、字体大小、界面语言                                                                     |
| `update`                              | 自动更新开关与检查间隔                                                                                     |
| `network`                             | 代理模式（系统 / 直连 / 手动）、绕过列表、市场镜像源                                                       |
| `database`                            | 连接与分组、安全模式、分页与刷新、审计规则、备份 / 传输任务、编辑器偏好                                    |
| `sql_generator`                       | 脚本根目录、开发者信息、数据库与脚本类型                                                                   |
| `ai`                                  | 服务商与 Key、模型、兼容地址、备用模型、人设温度、上下文压缩、附件限制、Agent 运行参数与工具预算、审批策略、重试退避、用量显示 |
| `memory`                              | 记忆自动沉淀开关                                                                                           |
| `image_hosting`                       | 图床服务商、当前服务商与链接格式                                                                           |
| `extensions`                          | MCP 连接器、技能禁用与覆盖                                                                                 |
| `notifications` / `clipboard_history` | 通知开关、剪贴板持久化与保留条数                                                                           |

### 数据与日志

配置目录之外的平台数据目录保存运行数据：`ntoolbox.db`（会话、历史、轨迹等 SQLite 数据）、`memory/`、`skills/`、`plugins/`、`agent/`、`mcp/`、`password-vault.json`、MCP Server 访问令牌（`mcp-server.json`）等；缓存与日志分别位于平台 cache / logs 目录。首次启动会自动完成旧目录结构迁移。

### 备份、同步与托管

- **配置导出 / 导入** — 设置 → 通用，导出 JSON 备份或从备份恢复
- **跨设备同步** — 选择网盘共享文件夹，按分组合并（外观、快捷键、通知、剪贴板、镜像源、数据库偏好、AI 行为等）；可设置口令加密，API Key、连接凭据与代理认证不会进入同步文件
- **团队托管** — 从文件或 URL 导入团队策略，托管字段始终以团队配置为准，取消托管后恢复本机设置

### 快捷键

工具不占用全局快捷键，通过侧边栏或全局搜索打开。

| 功能           | 快捷键                   |
| :------------- | :----------------------- |
| 全局搜索       | Ctrl+K                   |
| 设置           | Ctrl+,（可在设置中修改） |
| 数据库执行查询 | Ctrl+Enter               |

macOS 使用 Cmd 替代 Ctrl。

## 🛠️ 开发

### 常用命令

```bash
npm run dev           # 启动开发模式
npm run test          # 运行全部测试（365 个文件 / 2500 个用例）
npm run test:watch    # 监听模式
npm run test:e2e      # 构建产物上的 CDP 冒烟（路由 + 5 条真实业务流）
npm run test:staging  # 隔离 staging 中安装生产依赖并启动构建产物
npm run bench:lists   # Clipboard/FileExplorer 隔离列表基线（需构建产物）
npm run bench:ipc     # 隔离主进程 IPC 负载/频率基线（需构建产物，opt-in 指标）
npm run bench:bundle  # 隔离 renderer chunk/路由懒加载基线（需构建产物；测量时输出 manifest）
npm run bench:startup # 隔离冷启动基线（需构建产物；默认 20 次 visible）
npm run eval          # Agent 评测套件
npm run scaffold:module -- <id> # 生成 ToolModule 最小脚手架（不自动注册）
npm run lint:check    # ESLint 检查
npm run format:check  # Prettier 检查
npm run build         # 构建全部平台
npm run build:win     # 构建 Windows (x64)
npm run build:linux   # 构建 Linux (x64)
npm run build:mac     # 构建 macOS (x64)
npm run build:jdbc    # 重新编译 JDBC 桥接（目标 Java 8）
```

### 常量管理

- 跨进程应用常量（应用标识、更新间隔、配置枚举/范围）统一放在 `src/shared/constants/app.ts`。
- 渲染层 UI 尺寸、图标尺寸与 `normalizeComponentSize` 统一放在 `src/renderer/src/constants/`。
- 领域常量与对应 `normalizeXxx` 保持在领域模块内，不建立巨型常量 barrel。

### 项目结构

```
NToolBox/
├── bin/ntb-cli.mjs         # 终端 CLI 瘦客户端
├── bin/ntb-module-init.mjs # ToolModule 脚手架（ntb-module / scaffold:module）
├── scripts/                # e2e 冒烟与 JDBC 桥接构建脚本
├── src/
│   ├── shared/             # 主进程与渲染进程共享契约
│   │   ├── constants/app.ts    # 应用标识、更新间隔、配置枚举/范围
│   │   ├── ipc.ts          # IPC 聚合 barrel（四个公开导出）
│   │   ├── ipc/            # IPC 按 owner 域拆分的契约子文件
│   │   ├── navTools.ts     # 导航注册表（侧边栏 / 菜单 / 托盘 / 搜索）
│   │   ├── databaseEngines.ts  # 数据库引擎与能力矩阵
│   │   ├── aiBehavior.ts   # 人设、温度、场景模型、审批策略
│   │   ├── network.ts      # 代理模式与镜像源
│   │   ├── imageHosts.ts   # 图床服务商与链接格式
│   │   ├── mcpServer.ts    # 对外 MCP 服务的工具目录与默认配置
│   │   └── …               # i18n、pluginBundle、notifications 等
│   ├── main/               # Electron 主进程（ESM / TypeScript；技能 handler.ts 构建为 handler.js）
│   │   ├── ipc/            # IPC 注册（handlers/ 按域拆分）
│   │   ├── services/
│   │   │   ├── ai/         # Provider 注册、能力、重试、降级、用量
│   │   │   ├── agent/      # Agent 循环、上下文压缩、记忆、工作区、工具策略 / 预览 / 结果、轨迹、快照
│   │   │   ├── database/   # 多引擎驱动与方言、连接 / 查询 / 传输 / 会话、SSH 隧道、审计、备份调度、JDBC 桥接
│   │   │   ├── extensions/ # 技能、插件安装、ClawHub、MCP 注册与连接
│   │   │   ├── config/     # 配置读写、归一化、校验、迁移、导入导出
│   │   │   ├── network/    # 代理应用、netFetch / createRequest、HTTP 客户端
│   │   │   ├── clipboard/  # 剪贴板采集、历史与路径
│   │   │   ├── sync/       # 跨设备同步与快照加密
│   │   │   ├── servers/    # 对外 MCP 服务与 CLI 本机接口
│   │   │   ├── activity/   # 活动事件
│   │   │   ├── automation/ # 自动化引擎与计划任务
│   │   │   └── …           # imageHost、templates、updater 等
│   │   ├── skills/builtin/ # 内置 AI 技能（skill.json + handler.ts，构建为 handler.js）
│   │   ├── utils/          # 路径、存储布局、图标、日志、加解密
│   │   ├── windows/        # 窗口管理
│   │   └── ui/             # 菜单、托盘
│   ├── preload/            # 预加载脚本（由 shared/ipc.ts 生成桥接）
│   └── renderer/src/
│       ├── views/          # 页面组件（<domain>/index.vue；database/、settings/ 等域内拆分）
│       ├── constants/      # UI 尺寸/图标常量与 normalizeComponentSize
│       ├── components/     # 分层公共组件（base/layout/business/electron，见 components/AGENTS.md）
│       ├── composables/    # useConfig、useSidebar、useToast 等
│       ├── styles/         # global/ 全局 CSS 变量、scss/ 工具层、按功能 CSS
│       └── …               # api、utils、router、i18n
├── tests/                  # vitest 测试（365 文件 / 2500 用例）
├── resources/              # 应用图标、JDBC 桥接产物与 Java 源码
├── AGENTS.md               # 规范总纲与路由索引（命令、架构、规则索引）
├── .agents/                # 规范详情库（conventions / constraints / rules/）
└── …
```

### 文档

- [AGENTS.md](./AGENTS.md) — 规范总纲：命令、架构树与规则索引
- [.agents/](./.agents) — 规范详情库：代码与文档风格约定、禁止事项、模块化操作规则
- [README.en.md](./README.en.md) — English README

## 🔧 技术栈

| 技术                                                                                                                | 说明                      |
| :------------------------------------------------------------------------------------------------------------------ | :------------------------ |
| [Electron](https://www.electronjs.org/)                                                                             | 跨平台桌面应用框架        |
| [Vue 3](https://vuejs.org/) / [Vue Router](https://router.vuejs.org/)                                               | 渐进式框架与路由          |
| [electron-vite](https://electron-vite.org/) / [Vite](https://vitejs.dev/)                                           | 构建方案与构建工具        |
| [TypeScript](https://www.typescriptlang.org/) / [vue-tsc](https://github.com/vuejs/language-tools)                   | 类型系统（全层已迁移）     |
| [Sass](https://sass-lang.com/) / CSS Modules                                                                        | 四层样式体系              |
| [electron-builder](https://www.electron.build/)                                                                     | 应用打包                  |
| [electron-updater](https://github.com/electron-userland/electron-updater)                                           | 自动更新                  |
| [mysql2](https://github.com/sidorares/node-mysql2)                                                                  | MySQL 客户端              |
| [pg](https://github.com/brianc/node-postgres)                                                                       | PostgreSQL 客户端         |
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)                                                       | SQLite 驱动（N-API）      |
| [JDBC](https://docs.oracle.com/javase/tutorial/jdbc/)                                                               | 通用数据库接入（JRE 8+，自备驱动 JAR） |
| [CodeMirror 6](https://codemirror.net/)                                                                             | 代码编辑器                |
| [marked](https://github.com/markedjs/marked) / [DOMPurify](https://github.com/cure53/DOMPurify)                     | Markdown 渲染与 HTML 过滤 |
| [highlight.js](https://highlightjs.org/) / [Mermaid](https://mermaid.js.org/) / [MathJax](https://www.mathjax.org/) | 高亮、图表与公式          |
| [js-yaml](https://github.com/nodeca/js-yaml)                                                                        | YAML 解析                 |
| [Vitest](https://vitest.dev/)                                                                                       | 单元测试                  |

## 📄 许可证

本项目基于 [MIT 许可证](LICENSE.txt) 开源。

## 👨‍💻 作者

**lov3smu** — Email: [imancoka@gmail.com](mailto:imancoka@gmail.com) · GitHub: [@lov3smu](https://github.com/lov3smu)

## 🙏 致谢

感谢所有为这个项目提供建议和帮助的朋友们！如果觉得有帮助，欢迎点个 ⭐ Star。
