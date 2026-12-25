# 测试与验证

## 门禁

- 每次交付前运行完整 `npm run test`（当前 365 个测试文件 / 2500 项，全绿为准）；CI 顺序 `typecheck` → `lint:check` → `test`
- `npm run check:docs` 校验文档中的测试计数标记（README ×2、本文件、根 AGENTS.md），测试数变化后 `npm run check:docs -- --update` 自动同步
- `npm run check:structure`（= `tests/projectStructure.spec.ts`）守卫目录契约（见 [structure.md](./structure.md)）
- 测试放置与编写细则见 [tests/AGENTS.md](../../tests/AGENTS.md)

## 模块约束

- 主进程模块禁止在 import 时访问 `electron` 的 `app`（vitest node 环境无 electron mock）
- 共享契约（`src/shared/*.ts` 的 `normalize*`）必须有单元测试；IPC 契约由 `tests/ipcContract.spec.ts`、注册由 `tests/ipcRegistration.spec.ts`、preload/renderer 桥接由 `tests/ipcBridge.spec.ts` 兜底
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
- `npm run test:staging`：临时 staging 目录按 lockfile 仅安装生产依赖，启动构建产物并检查配置读取、关键页面与模块/原生加载错误；CI 在 Linux verify job 以 `xvfb-run -a` 运行
- `npm run bench:lists`：隔离 Electron 的 Clipboard 与 FileExplorer 列表基线（Clipboard 默认 1000 条，FileExplorer 1k/10k/50k），支持 `--clipboard-entries=<n>`、`--sizes`、`--skip-files`、`--out`，以及 `--grid`、`--theme`、`--viewport`、`--screenshot-dir` 做 list/grid 与主题/视口隔离复核；本机原生 `requestAnimationFrame` 在路由过渡可能停滞，测挂载时用 `--force-timer-shim` 固定安装基线专用 16ms 定时器 shim（只影响测量进程）。不纳入常规验证门禁，结果与限制见 [LIST-01 基线报告](../../docs/engineering-baselines/list-baseline.md)、[LIST-02 长列表报告](../../docs/engineering-baselines/clipboard-long-list.md) 与 [LIST-03 实施报告](../../docs/engineering-baselines/file-explorer-virtualization.md)
- `npm run bench:ipc`：隔离 hidden Electron 的主进程 IPC 负载/频率基线（冷启动 + 11 个只读通道各 50 次），以 `NTB_IPC_METRICS_FILE` 写出 Top 10，支持 `--build`；不纳入常规验证门禁，口径与结果见 [IPC 基线报告](../../docs/engineering-baselines/ipc-performance.md)。指标只保存 channel 名、计数、字节数、分位数与进程内存，不保存负载内容
- `npm run bench:bundle`：以 `NTB_BUILD_MANIFEST=1` 构建并由 `scripts/bundle-baseline.ts` 解析 renderer manifest、校验 view 动态入口，再在隔离 hidden Electron 中采样真实路由的 JS/页面 chunk 加载（支持 `--no-build`、`--no-nav`、`--out`）；不纳入常规门禁，结果见 [BUNDLE-01 报告](../../docs/engineering-baselines/bundle-routes-baseline.md) 与 [BUNDLE-02/03 实现报告](../../docs/engineering-baselines/bundle-lazy-loading.md)。测量用 manifest 不进入正常构建
- `npm run bench:startup`：隔离实例默认 20 次 visible 冷启动，支持 `--runs`、`--hidden`、`--build`、`--out`；主进程 trace 仅在 `NTB_STARTUP_TRACE_FILE` 设置时启用，报告必须区分 renderer 就绪标记、窗口显示和可见完成口径，结果见 [START-01 报告](../../docs/engineering-baselines/startup-cold-start-baseline.md) 与 [START-02 优化报告](../../docs/engineering-baselines/startup-optimization.md)
- 按需加载/启动/动效/生命周期回归守卫见 [tests/AGENTS.md](../../tests/AGENTS.md)：`motionPolicy.spec.ts` 禁止 transition 使用 `all` 或属性拼接复合 transition token；`rendererReadiness.spec.ts` 覆盖 route-ready 轮询；重复挂载/卸载与 50 次周期由 `rendererLifecycleStress.spec.ts` 及同目录 spec 覆盖
- `npm run eval`：Agent 评测基线（`src/shared/agentEval.spec.ts`，规则见 [ai-agent.md](./ai-agent.md#评估基线)）

## 调试

- DevTools 只经 `toggleDevTools()` 或 `DEVTOOLS_MODE` 打开（`src/main/windows/index.ts`，窗口底部停靠）；不得在产品代码里随手 `openDevTools`
- 构建产物：`out/`（electron-vite）→ `release/`（electron-builder）；CI 与本地验证都以 `npx electron-vite build` 能通过为准
