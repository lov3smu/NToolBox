# 禁止事项与硬性约束

不可协商的红线。相关风格约定见 [conventions.md](./conventions.md)，按模块的流程规则见 [rules/](./rules/)。

## 依赖管理

- **禁止随意新增第三方依赖**；确需引入时先说明理由并征得同意
- 主进程新外部模块必须同步加入 `electron.vite.config.ts` → `main.build.rollupOptions.external`
- 优先使用现有依赖能力（如 mysql2、electron 内置模块）解决问题
- 不引入 pnpm/yarn workspace

## 跨平台

所有代码必须同时支持 Windows / Linux / macOS，绝不假设 Windows：

- 路径：主进程用 `path.join / path.resolve / path.sep`，不硬编码 `/`、`\`、盘符或家目录；渲染层用 `src/renderer/src/utils/path.ts` 的 `joinPath`，禁止手拼分隔符
- 开发模式判定用 `process.env.ELECTRON_RENDERER_URL`，不用 `!app.isPackaged`
- Shell 命令按 `process.platform` 分支；Windows 专属命令（`cmd /c`、powershell）必须有 POSIX 等价实现（参考 `src/main/utils/elevate/command.ts`）
- 渲染层传入的路径必须先过 `isPathWithinBase`（`src/main/utils/sanitize.ts`）才可触达文件系统
- 平台受限 API（如 `app.setLoginItemSettings`）必须加平台守卫并注释降级行为
- 图标经 `getAssetsDir()/getIconPath()/getWindowIcon()` 解析，不硬编码路径；打包资源在 `process.resourcesPath/assets`。Windows `.ico`、macOS/Linux `.png`；Linux 窗口图标 128×128；托盘图标 macOS 18px / Linux 22px
- 应用身份：顶层 `package.json` 的 `name` 固定为 `NToolBox`（不得重新引入 `productName`）；builder `appId` 与 `APP_ID`（`src/shared/constants/app.ts`）保持同步
- 存储目录名固定 `ntoolbox`，不按 app name 推导；禁止在 userData 根目录新增散落文件（见 [rules/config-storage.md](./rules/config-storage.md)）

## 安全红线

- 不提交密钥、token、`config.json` 等敏感文件
- 所有 IPC handler 校验入参；外部内容（网页、MCP 返回、AI 输出）按不可信数据处理，提示注入标记走 `services/agent/promptSafety.ts`
- 文件操作必须走 dry-run / 审批门控：`agent/toolPreview.ts` 生成预览、`agent/snapshots.ts` 生成可回滚快照、`agent/runTrace.ts` 记录运行轨迹
- 数据库变更写入 `services/database/dbAuditLog.ts` 审计日志；不做绕过审计的破坏性快捷实现
- 凭据轮换：AI Key、图床密码字段、MCP `env` / `headers`、数据库连接密码都在设置页重新保存即完成轮换，旧密文不再保留；不提供自动轮换与历史版本留存（避免多份密文并存扩大攻击面）。审计覆盖 MCP 工具调用（`mcp/audit.jsonl`）、敏感复制（活动时间线，只记事件不记内容）与数据库结构/操作变更（`dbAuditLog`）
- 密钥字段回传渲染层前统一脱敏 `********`（`shared/secrets.ts`），同步与托管白名单不得纳入密钥、数据库连接、MCP 凭据、代理认证或设备路径（见 [rules/config-storage.md](./rules/config-storage.md)）
- 第三方技能脚本必须经哈希绑定的原生授权 + 子进程沙箱；`skillsExecute` 不得绕过 `disabled_skills`，MCP 重载不得启动未启用连接器（见 [rules/extensions.md](./rules/extensions.md)）
- 业务代码禁止直接 `fetch`，一律走 `services/network/` 的 `netFetch` / `createRequest`（见 [rules/network.md](./rules/network.md)）
- 安全修复未公开前不在发布说明中给出复现细节

## Git 红线

- **未经明确要求不创建 commit**
- 不使用 `--no-verify` 跳过钩子；不 force push 主干分支；合并冲突必须手动解决，禁止丢弃他人改动

## 环境与数据隔离

- **绝不触碰用户运行中的数据库容器**（mysql57:3306、redis:6379）；数据库功能用一次性容器验证
- **UI 验证只用隔离实例**：独立调试端口 + 独立四个 XDG 目录，不得占用或干扰用户正在运行的开发实例（5173）；结束后按已验证的 PGID 终止并清理临时目录与截图（见 [rules/testing.md](./rules/testing.md)）
- 回滚演练必须使用隔离 `XDG_CONFIG_HOME` / `XDG_DATA_HOME`，不得操作用户日常 profile（见 [rules/release.md](./rules/release.md)）
- 不得用破坏性动作（删文件、`git reset --hard` 等）绕过障碍；先查根因，疑似用户改动的现场保留或先备份

## 编码禁令速查

| 禁止 | 应当使用 | 详见 |
| --- | --- | --- |
| 新增第五个顶层运行域、未登记别名 | 固定 `main/preload/renderer/shared` 与三个别名 | rules/structure.md |
| 渲染层导入 `src/main` / `node:*`，`shared` 导入 `electron` | 单向依赖 `renderer·main·preload → shared` | rules/structure.md |
| 业务组件直连 `window.electronAPI` | 经 `electron/` 层组件或 `@/ipc` | components/AGENTS.md |
| 手写 IPC 通道字符串 / 直接访问 `ipcRenderer` | `IPC_CHANNELS` + `@/ipc` 包装 | rules/ipc-tools.md |
| 绕过 `navTools.ts` 硬编码导航入口 | 注册表驱动（视图+路由+注册项） | rules/ipc-tools.md |
| 模板裸写原生控件（`input/textarea/select/button.switch` 等） | `AppInput` / `AppSelect` / `AppButton` 等通用组件；唯一例外 `TypedCellInput` | rules/ui-design.md |
| 设置页使用原生 `<select>` / `datalist` | `AppSelect` / `SettingModelPicker` | rules/ui-design.md |
| 复制组件、页面覆盖通用组件样式/高度 | 扩展通用组件可选能力 + `size` 五档 | rules/ui-design.md |
| 硬编码颜色 / 字号 / 圆角 / 阴影 / 浅色 | 主题 token（`--accent-color` 等） | rules/ui-design.md |
| 手写内联 SVG | `AppIcon`（`icons/index.ts` 命名图标集） | components/AGENTS.md |
| 重复维护共享枚举 / 常量 / `normalizeXxx` 副本 | 唯一来源 `src/shared/` | conventions.md |
| 硬编码用户可见文案、拼接已翻译片段、改英文键名 | `t('中文原文')` + `shared/locales/en-US/` | rules/i18n.md |
| 遗留 `console.log` 调试日志 | electron-log / Toast | conventions.md |
| 直接解引用 `config.value.app`（首屏） | 可选链 + 默认值 | conventions.md |
| 全局（系统级）快捷键 | 应用内快捷键，录制于设置 → 快捷键 | rules/ui-design.md |
| 重新引入 `productName` / userData 固定目录 / 按 app name 推导目录 | `NToolBox` + `appPaths.ts` 角色目录 | constraints.md |
| 绕过技能审批、沙箱、MCP 审计 | `skillApproval` / `skillSandbox` / `mcpAudit` | rules/extensions.md |
| 未登记风险等级的新 AI 工具 | `classifyToolRisk` 登记 + 审批门控 | rules/ai-agent.md |
| `@ts-nocheck` | 修复类型 | conventions.md |
| README 运行 Prettier 格式化 | 手工维护版式 | conventions.md |
