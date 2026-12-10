# 发布、升级与回滚

## 发布清单

- 版本号只改 `package.json` 的 `version`；`appId` 固定为 `APP_ID`（`src/shared/constants/app.ts`），不得随版本变化
- 必须全绿：`npm run test`、`npm run lint:check`、`npm run format:check`、`npm run test:e2e`（真实业务流：HTTP 请求、HTTP 工作区、计划任务、暂存架、文件管理器）
- 三平台分别 `npm run build:win` / `build:linux` / `build:mac`，产物在 `release/`；构建前确认 `npm run build:jdbc` 产出的 `resources/jdbc` 为最新
- 发布说明必须覆盖：新功能、修复、安全/权限变化、配置或数据迁移、回滚须知；涉及配置键、SQLite schema、存储布局的改动必须单独列出
- 安全修复未公开前不在发布说明中给出复现细节

## 升级兼容保证

- 旧配置键只增不改：由 `services/config/` + `src/shared/<domain>.ts` 的 `normalize*` 归一化，旧键读取兼容（见 [config-storage.md](./config-storage.md#配置兼容)）
- SQLite 只追加迁移（`schema.ts`，`PRAGMA user_version`），不得改写既有条目（`src/main/services/sqlite/sqlite.spec.ts` 校验）
- 存储布局迁移（`layoutMigration.ts`）只在首次运行执行并写入 `.layout-migrated` 标记；`config.json.previous` / `.dbkey.previous` 是自动接管前的回滚备份，发布说明需提示保留
- 引导与置顶等用户可见状态按 `first_launch_done` 等推断，升级后不得重复弹引导
- 升级前建议在 设置 → 存储 执行一次应用备份（manifest 带 sha256 校验，恢复前自动校验）

## 回滚演练（每次正式发布前至少一次）

1. 用上一个正式版本启动全新隔离实例，写入测试数据（连接、HTTP 集合、计划任务、暂存架），退出
2. 用应用备份功能把配置 + `.dbkey` + 数据库快照到临时目录
3. 安装当前版本启动同一 profile，确认：引导不重复、配置/凭据可用、SQLite 打开无迁移错误、旧数据可见、设置页与诊断导出正常
4. 模拟回滚：恢复第 2 步备份（或重装上一版本后用其备份恢复），确认上一版本仍能读取数据；若上一版本不识别新 schema，回滚必须依赖升级前的应用备份，而不是直接降级安装
5. 把演练结论（通过 / 发现的问题与处理）写入当次发布说明

- 降级安装不支持自动 schema 回退：SQLite 迁移不可逆，回滚路径 = 升级前应用备份 + 重新安装旧版本
- 演练必须使用隔离 `XDG_CONFIG_HOME` / `XDG_DATA_HOME` 目录，不得操作用户日常 profile

## 发布说明模板

```md
## vX.Y.Z (YYYY-MM-DD)

### 新功能
- ...

### 修复
- ...

### 安全与权限
- ...

### 配置与数据迁移
- 配置键 / SQLite schema / 存储布局是否有变化；升级前备份提示

### 回滚须知
- 是否引入不可逆 schema 迁移；回滚步骤与备份位置
```
