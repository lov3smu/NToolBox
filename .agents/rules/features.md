# 功能模块速览

既有功能模块的关键事实与边界；新增功能按对应域补入本文件或对应 rules。

## Markdown 文档

- 打开/保存/另存与文档绑定，900ms 防抖自动保存；最近文档存 `markdown-recents.json`（上限 12）
- 文件夹可作为工作区打开（最近文件夹上限 8，文件夹内文件保持可读），左侧树列出 `.md/.markdown/.mdown/.txt`（跳过隐藏目录、`node_modules` 与符号链接；条目上限 `MARKDOWN_DOCUMENT_LIMITS.treeMaxEntries/treeMaxDepth`）；最近列表可从打开菜单清空，本次会话打开的文件夹重启前始终可用
- 大纲与 frontmatter 解析在 `shared/markdownDocument.ts`；粘贴图片经 `imageHostUploadData` 上传
- 内容预览主题 `data-md-theme` 默认跟随全局主题（dark → `dark`，否则 `paper`），可用户自选（规则见 [ui-design.md](./ui-design.md#主题与字体缩放)）

## 剪贴板历史

- 持久化开关 + 条数档位 `50 | 120 | 200 | 300`（`shared/clipboardSettings.ts`）

## 图床

- 页面负责上传与历史（历史上限 100、≤ 30 MB、png/jpg/jpeg/gif/webp/bmp/svg/avif）；服务商与链接格式在 `shared/imageHosts.ts`，配置在 设置 → 图床配置（功能页与配置分离，见 [ui-design.md](./ui-design.md#功能页与配置分离)）

## 凭据概览

- `shared/credentialOverview.ts` 的 `buildCredentialOverview(config)` 只返回计数与名称（绝不返回值），覆盖 AI keys、图床 password 字段、代理 URL 凭据、MCP `env`/`headers` 与已保存的数据库连接密码；由 `credentialsOverview` IPC 提供，渲染在 设置 → 通用（带跳转）

## 诊断信息导出

- `shared/diagnostics.ts` 构建脱敏支持报告（应用/运行时版本、locale/主题/日志级别、最近配置错误、存储体积/表/行摘要、扩展计数、脱敏日志尾部）；`services/diagnostics.ts` 采集（`main.log` 末 200 行、`homeDir` → `~`、Bearer/sk-/gh_/URL 凭据/key=value 密钥全部剥除），`diagnosticsExport` IPC 弹保存框写出 `ntoolbox-diagnostics-<stamp>.txt`，入口在 设置 → 关于。报告文本为英文技术产物，不走 i18n

## CLI 伴生

- `bin/ntb-cli.mjs`（npm bin `ntb`）为无依赖瘦客户端：扫描临时目录 `ntoolbox-cli-<pid>.json`，向主进程 `services/servers/cliServer.ts` 的 loopback 服务 POST `{ cmd, args }`（Bearer token，127.0.0.1，服务文件 0600，应用 ready 启动、退出停止）
- 命令只映射内置技能（`toolbox` / `timestamp` / `db-query` / `db-schema`）、`runInlineAi` 或 `navigateTo` 事件；**绝不暴露文件操作、配置写入或凭据**；DB 命令自动以只读模式打开已保存连接
- 无可用服务时以 `--hidden` 启动应用（`NTB_APP` 可覆盖可执行文件）

## 自动化与计划任务

- `services/automation/` 为自动化引擎 + 定时任务调度；任务消息支持 HTTP 请求、Recipe、剪贴板清理等动作（e2e 覆盖计划任务与暂存架业务流）

## 通知

- `services/notifications.ts` 的 `notify(key)` 键表与开关归一见 [ai-agent.md](./ai-agent.md#通知)

## UI 常量与图标

- 渲染层 UI 尺寸与图标常量在 `src/renderer/src/constants/`；导航图标取 `navTools.icon`，通用图标用 `AppIcon` 命名图标集（约定见 [ui-design.md](./ui-design.md#设计-tokensrcenderersrcstylesglobaltokenscss)）
