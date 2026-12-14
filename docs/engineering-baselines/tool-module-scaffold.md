# DX-01：ToolModule 专用脚手架

> 日期：2026-12-22　｜　任务：DX-01　｜　入口：`ntb-module` / `npm run scaffold:module`　｜　实现：`bin/ntb-module-init.mjs`

## 1. 结果

新增独立的 ToolModule 脚手架，不复用也不改变用户插件脚手架 `ntb-plugin`。脚手架把一个最小、非 core 的工具模块写入 NToolBox 仓库：

- `src/shared/toolModules/<id>.ts`：唯一事实源模块清单（id/path/routeName/name/description/keywords/icon/menuGroup）。
- `src/shared/toolModules/<id>.spec.ts`：注册与派生导航契约 spec；注册前会失败作为注册提醒。
- `src/main/toolModules/<id>.ts`：最小 main sidecar，只声明 `id`，不注册 IPC/技能/能力。
- `src/renderer/src/views/<domain>/index.vue`：基于 `PageLayout` 的最小页面。
- `src/renderer/src/views/<domain>/module.ts`：声明 `moduleId` 与异步 `loadView`。
- `src/renderer/src/views/<domain>/README.md`：生成文件的注册步骤、结构守卫与验证命令说明。

生成器不自动修改共享或主进程注册表，只输出准确的插入位置和 import 提示；视图由现有 `views/*/module.ts` glob 自动发现，导航由清单派生。

## 2. 使用方式

```bash
npm run scaffold:module -- <id> [--name 显示名称] [--route /路径] [--domain 视图目录] [--group 菜单组] [--force]
# 或安装 bin 后
ntb-module <id> ...
# 或直接使用宿主 Node
node bin/ntb-module-init.mjs <id> ...
```

默认值：`route=/<id>`、`domain=<id>`、`name=<id>`、`menuGroup=dev`。`--root` 可指定仓库根目录，默认当前工作目录。生成完成后按 stdout 中的四步提示，在 `src/shared/toolModules/index.ts` 与 `src/main/toolModules/index.ts` 中加入 import 和清单条目即可。

## 3. 安全与结构约束

- 仅接受经校验的 NToolBox 源码根：真实根目录有 `package.json`（`name === "NToolBox"`）、共享/主进程注册表、`router/routes.ts` 与 `src/renderer/src/views` 目录。
- id/视图目录：小写字母开头、字母数字和单连字符、最长 32 位；route 仅允许 `/` 开头的安全 kebab 段；菜单组限制为现有七类；显示名限制长度并拒绝控制字符。拒绝 `..`、绝对地址、查询串、反斜杠与非法路径。
- 写入路径必须位于真实仓库根与 `src` 目录内；检查最近存在祖先的 `realpath`，拒绝通过符号链接逃出工作区；目标文件若本身是符号链接一律拒绝（`--force` 也不写）。所有写入使用 `path.resolve/join/relative`。
- 未带 `--force` 遇到已有目标文件立即报错且不写任何文件。视图目录若存在模板外文件（额外组件/样式/文档）即使 `--force` 也拒绝；`module.ts` 的 `moduleId` 或 shared/main 文件声明的 id 属于其它模块时拒绝；与现有清单冲突的 id/path/routeName 始终拒绝。
- 不生成 IPC 通道、handler、技能、能力、沙箱动作或插件运行时代码；生成页面默认非 core、无 `skills`/`capabilities`/`dependencies`/`trayGroup`，因此不会绕过 `app.disabled_modules` 生命周期。生成器不访问用户数据目录或真实 profile。
- 根识别、默认路线和注册锚点与当前仓库结构耦合；若注册表命名/import 风格变化，需要同步更新 `bin/ntb-module-init.mjs` 与测试。

## 4. 验证

- 新增 `src/shared/toolModuleScaffold.spec.ts`（11 例）：生成文件/内容/TS 与 Vue 语法、默认值、字符串转义、非法 id/name/route/domain/group、错误根目录、符号链接逃逸、重复运行与 `--force`、无关视图内容保护、id/path/routeName 冲突、参数解析及 CLI 退出码/输出。
- 通过最终版 CLI 实际生成 `dx01-verify` 临时模块并手工按提示注册后：
  - `npm run check:structure`：14 passed；
  - 6 个结构与契约 spec（shared 注册/派生导航、路由、tools、componentLayers、projectStructure）：45 passed；
  - `npm run typecheck`、`npm run lint:check` 通过；临时验证期间另跑过 i18n、相关渲染/IPC 守卫与临时状态全量测试（333 文件 / 2232 用例）。
- 清理临时模块与两处注册行后，最终 DX-01 工作树复跑 `npm test`：332 文件 / 2230 用例通过（本批次其余 LIFE/MCP 改动合并后的最终全量计数见执行任务清单）；`check:structure`、`typecheck`、`lint:check`、`format:check`、`node --check bin/ntb-module-init.mjs` 通过。
- 未运行 `npm run build`、`npm run test:e2e` 或真实 Electron UI 启动临时页面；验证范围是生成物静态契约、真实类型检查/lint 与隔离测试。临时生成物已全部删除。

## 5. 文档后续

README 命令/目录说明、`AGENTS.md`、`tests/AGENTS.md`、`.agents/rules/ipc-tools.md` 与执行计划已由 lead 在批次收尾时补充。生成器内置的 README 给出了面向开发者的一次性使用说明。
