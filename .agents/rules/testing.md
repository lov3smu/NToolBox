# 测试与验证

## 门禁

- 每次交付前运行完整 `npm run test`（当前 251 个测试文件 / 1762 项，全绿为准）；CI 顺序 `typecheck` → `lint:check` → `test`
- `npm run check:docs` 校验文档中的测试计数标记（README ×2、本文件、根 AGENTS.md），测试数变化后 `npm run check:docs -- --update` 自动同步
- `npm run check:structure`（= `tests/projectStructure.spec.ts`）守卫目录契约（见 [structure.md](./structure.md)）
- 测试放置与编写细则见 [tests/AGENTS.md](../../tests/AGENTS.md)

## 模块约束

- 主进程模块禁止在 import 时访问 `electron` 的 `app`（vitest node 环境无 electron mock）
- 共享契约（`src/shared/*.ts` 的 `normalize*`）必须有单元测试；IPC 契约由 `tests/ipcContract.spec.ts`、注册由 `tests/ipcRegistration.spec.ts` 兜底
- 多语言改动必须通过 `tests/i18n.spec.ts`：`src/renderer/src` 与 `src/main` 中所有字面量 `t('…')` 键都要有 en-US 词条，且占位符一致

## 隔离 UI 验证协议

- **UI 改动必须实测**：启动隔离实例——独立调试端口 + 独立四个 XDG 目录（`XDG_CONFIG_HOME` / `XDG_DATA_HOME` / `XDG_CACHE_HOME` / `XDG_STATE_HOME`），以 `--remote-debugging-port` 启动构建产物（`npx electron .`，需要最新 `out/`）
- 用 CDP 截图验证宽窗/窄窗、明暗主题与关键交互；过滤 splash target；深色验证必须走真实配置路径（`config.json` 的 `appearance.theme`），直接改 DOM 属性会被 `theme.ts` 重新 apply 覆盖造成假阴性
- 不得占用或干扰用户正在运行的开发实例（5173）与数据库容器（mysql57/redis）
- 界面涉及语言的改动需在隔离实例中分别以 zh-CN / en-US 逐页巡检，确认无渲染异常与空白页
- 隔离实例结束后按已验证的 PGID（`process.kill(-pid)`）终止，并清理临时目录与截图
- 涉及数据库的功能用一次性容器验证，不得触碰用户现有容器

## e2e 与评测

- `npm run test:e2e`：CDP 冒烟，覆盖路由 + 5 条真实业务流（HTTP 请求、HTTP 工作区、计划任务、暂存架、文件管理器），要求先 `npm run build` 产出 `out/`
- `npm run eval`：Agent 评测基线（`src/shared/agentEval.spec.ts`，规则见 [ai-agent.md](./ai-agent.md#评估基线)）

## 调试

- DevTools 只经 `toggleDevTools()` 或 `DEVTOOLS_MODE` 打开（`src/main/windows/index.ts`，窗口底部停靠）；不得在产品代码里随手 `openDevTools`
- 构建产物：`out/`（electron-vite）→ `release/`（electron-builder）；CI 与本地验证都以 `npx electron-vite build` 能通过为准
