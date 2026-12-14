# 配置、存储与数据兼容

## 配置兼容

- 配置键变更必须保留旧键读取兼容，经 `src/main/services/config/` 归一化默认值
- 每类配置在 `src/shared/<domain>.ts` 提供 `normalizeXxx`，`config.ts` 只负责编排调用，不重复定义枚举或默认值
- `app` 下的 `onboarding_done`（首次启动引导）与 `pinned_tools`（侧栏置顶，最多 8 条）：`onboarding_done` 显式设置优先，否则按 `first_launch_done === true` 推断，保证老用户升级后不再弹引导、全新配置仍会引导；`pinned_tools` 经 `normalizePinnedTools` 按注册表校验并去重
- `app.disabled_modules` 持久化被禁用的工具模块 id：核心模块（首页/市场/设置）与未知模块不可写入，依赖被禁用模块的模块不能保持启用；渲染层与主进程模块宿主共同消费该配置，禁用后隐藏导航/搜索/路由并撤销模块 IPC
- `app.disabled_plugin_modules` 持久化被单独停用的插件模块引用（`plugin/module` 小写键），只校验格式与去重，不要求插件/模块当前已安装；渲染层在插件模块列表、全局搜索与直接路由中过滤或提示停用状态
- 新增本机默认项：`app.cli_server_enabled`（默认开启，控制 CLI 伴生服务启动与设置页开关）、`memory.local_embedding`（默认关闭，知识库页面可配置，环境变量优先）、`sql_generator.base_path` 与 `file_manager.root_path` 默认空字符串（不再指向不存在的安装目录；文件管理与 SQL 生成器使用独立根目录）
- 密钥字段（AI `keys`、图床 secret 字段（含自定义 HTTP 的 Headers）、MCP `env` / `headers`）回传渲染层前统一脱敏为 `********`（`shared/secrets.ts` 的 `maskConfigForRenderer`），保存时用 `restoreMaskedAiApiKeys` / `restoreMaskedImageHostSettings` / `restoreMaskedMcpServers` 回填已存密钥；MCP 改名可通过 `previousName` 找回原密钥；同步白名单只包含 `ai.retry` / `ai.usage` 等非敏感字段
- 配置导出时密码类字段同样输出 `********`；同机导入按 `id` / `name` 恢复数据库与 Redis 连接密码（`restoreMaskedDatabaseConnectionPasswords` / `restoreMaskedRedisConnectionPasswords`），不会因为一次配置恢复清空连接密码

## 团队托管配置

- `src/shared/managedProfile.ts` 维护白名单路径（`ai.*` 模型/工具策略、`database.safe_mode|audit|operation_log_enabled`、`network.market_sources`、`extensions.disabled_skills|skill_overrides`）与解析/覆盖逻辑；`services/managedProfile.ts` 在配置目录存放 `managed-profile.json`（本地文件导入或 http/https 拉取，2 MB 上限，uid-local）
- `config.ts` 在加载与保存时统一应用覆盖，托管值始终优先于本机修改；取消托管按 `restore` 快照恢复
- 白名单只能包含策略字段，**禁止纳入密钥、数据库连接或 MCP 凭据**

## 跨设备同步

- `src/shared/syncBundle.ts` 定义可同步分区（appearance、shortcuts、notifications、clipboard、market sources、database preferences、SQL 生成器、AI 行为、memory 开关）与按 `updated_at` 的分区合并；超前 15 分钟以上的时间戳按当前时间封顶
- 本机从未同步过的分区没有本地修改基线，首次同步以共享文件为准（配置 mtime 不冒充编辑）；更换同步文件夹会清空本机分区基线
- `services/sync/syncService.ts` 把非敏感设置快照写入用户选定的共享文件夹（`ntoolbox-sync.json`，1 MB 上限），本机状态存配置目录 `sync-state.json`（0600，state v2：分区哈希、设备 id、分区开关、自动同步、加密口令与最近结果）
- 同步前先 `previewSync` 预览应用/推送/冲突，再由用户确认 `syncNow`；共享文件损坏、过大、不可读或与口令状态不匹配时返回可恢复错误码（`remote-invalid` / `remote-size` / `read-failed` / `locked` / `plaintext`），用户可选择「以本机覆盖」，覆盖前把原文件重命名为 `ntoolbox-sync.json.broken-<时间戳>`
- 分区级开关（`disabled_sections`）让停用分区既不写入本机也不应用远端，但共享文件中的远端副本保留；可设置同步口令，`syncCrypto.ts` 用 scrypt + AES-256-GCM 加密快照，口令经 `utils/crypto` 加密后只存本机 `sync-state.json`；`startAutoSync` 在启动 15 秒后及每 10 分钟自动同步已启用的同步文件夹
- 设置、更换或清除同步口令前先按当前口令读取远端，并立即把远端快照重写为新口令（清空则写明文）；远端已加密且既不能按旧口令也不能按新口令解密时拒绝修改并返回 `locked`，避免仅改本机口令后把共享文件永久锁死
- **应用远端数据时只接受白名单字段**；密钥、数据库连接、MCP 凭据、代理认证与设备路径（如 SQL 生成器 base_path）不得进入同步文件

## 存储布局

- 存储目录由 `src/main/utils/appPaths.ts` 解析、`storageLayout.ts` 在启动最早期应用：目录名固定为 `ntoolbox`，不随 app name 变化；Linux 遵循 XDG（配置 `$XDG_CONFIG_HOME/ntoolbox`、数据 `$XDG_DATA_HOME/ntoolbox`、缓存 `$XDG_CACHE_HOME/ntoolbox`、日志 `$XDG_STATE_HOME/ntoolbox/logs`），Windows 配置在 `%APPDATA%\ntoolbox`、数据/缓存/日志在 `%LOCALAPPDATA%\ntoolbox`，macOS 用 `~/Library/Application Support|Caches|Logs`
- 角色分离：配置目录放 `config.json`（及 `.bak` / `.previous`）、`.dbkey`（及 `.previous`）、`sync-state.json` 与一次性 `.layout-migrated` 标记；数据目录放 SQLite（`ntoolbox.db`）、`memory/`、`skills/`、`plugins/`、`agent/{runs,results,snapshots}/`、`mcp/`、`password-vault.json`；Chromium profile 走缓存目录；日志走日志目录

## 布局迁移

- 旧布局（userData 根目录平铺）由 `layoutMigration.ts` 一次性迁移，并同步改写 SQLite 内的绝对路径
- 新 Chromium profile 已有同名条目时，纯缓存（`Cache`、`Code Cache` 等）直接删除旧副本，状态数据重命名为 `<name>.previous` 保留；迁移后清理空的旧根目录与配置目录空壳，配置目录若仍出现已知 Chromium 条目则按体积告警
- 迁前无 `.layout-migrated` 标记时，开发版仓库根 `config.json` 若比目标文件更新则接管（原文件备份为 `config.json.previous`）；随后 `storageLayout.ts` 用配置中的真实密文在候选密钥（配置目录、仓库根、旧 userData 根）中选出能解密的那把替换为 `.dbkey`（被替换的密钥保留为 `.dbkey.previous`），标记写入后不再重复接管
- 禁止在 userData 根目录新增散落文件；禁止重新引入按 app name 推导的目录

## SQLite 约定

- 本地 SQLite 表统一约定：每张表必须包含 `id`、`created_at`、`updated_at` 三列，仓储写入时同步维护；schema 变更只能向 `src/main/services/sqlite/schema.ts` 追加迁移条目（`PRAGMA user_version`），不得改写既有条目，由 `src/main/services/sqlite/sqlite.spec.ts` 校验（细则见 [src/main/services/sqlite/AGENTS.md](../../src/main/services/sqlite/AGENTS.md)）
- 仓储通用层在 `src/main/services/sqlite/repositoryKit.ts`：串行写队列（`createWriteQueue` / `createStorageWriter`）、分页（`resolvePage` / `queryPage`）、插入与 upsert（`insertStatement`）、保留裁剪（`retentionStatement`）、`app_state` 读写与 JSON 行解析统一复用；仓储文件不得再各自维护 `writeQueue` / `clampLimit` / `parsePayload` 副本，由 `tests/repositoryKit.spec.ts` 校验
- 软件表结构与关系集中在 `src/main/services/sqlite/tableCatalog.ts`：`TABLE_SPECS` 声明列、主键、索引与逻辑关系（`cascade` / `none`），`TABLE_COLUMNS` 供仓储取列名，`cascadeDeleteStatements` / `truncateTableStatements` 按关系生成删除语句；`tests/tableCatalog.spec.ts` 校验目录与迁移后的实际 schema 一致，仓储不得再写本地列名数组

## 保留策略

- `app.retention`（`shared/retention.ts`，字段 `chat_days | activity_days | usage_days`）驱动 `services/retention.ts` 的 `applyRetentionPolicy()` 在启动时执行：`pruneChatSessions`（置顶会话永不清理，级联消息与 FTS）、`pruneActivityEventsBefore`、`pruneAiUsageEvents`；默认保守（chat 0 关闭、activity 90 天、usage 180 天），在 设置 → 存储 →「保留策略」编辑
- `clipboard_history.max_entries`（`shared/clipboardSettings.ts`，默认 120、最小 50、无固定上限）同时驱动旧 JSON 导入、SQLite 历史裁剪与主进程加载；显式加载 limit 不再被 300 截断（省略 limit 的分页默认仍为 300），既有图片容量、置顶例外和按天 retention 语义不变
