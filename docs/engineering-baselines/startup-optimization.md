# START-02：并行化可独立初始化并移除无依据硬等待

> 日期：2026-12-22　｜　任务：START-02　｜　基线：[START-01 冷启动基线](./startup-cold-start-baseline.md)、[初始化依赖 DAG](./startup-initialization-dag.md)

## 1. 目标与口径

在 START-01 的 20 次 visible 冷启动基线上，本轮评审设定并采用以下目标（Linux x64、隔离 XDG、预热 profile 模板、cache/state 为空，nearest-rank p50/p95）：

| 目标 | 目标值 |
| --- | ---: |
| visibleInteractive（主窗口显示且 renderer route-ready 流程完成）p50 | ≤1,600ms |
| visibleInteractive p95 | ≤1,900ms |
| `window:shown` p50 | ≤1,300ms |
| 样本完整性 | 20/20 的 `window:renderer-ready`，0 timeout、0 后台失败 |
| 顺序校验 | storage→config/crypto→依赖服务 20/20；不得出现空白页、数据依赖竞态 |

固定 1,500ms splash/reveal 等待与 60ms 固定窗口等待没有产品依据；页面可见应由 renderer 路由就绪标记决定，而不是猜测渲染时间。

## 2. 实现

- 新增 `src/main/utils/rendererReadiness.ts`：通过 renderer 现有 `data-ntb-startup-route-ready` 属性轮询（15ms、总上限 5s），带单次探测超时、重试、webContents 销毁检测；返回 `{ ready, timedOut, destroyed, attempts, waitedMs }`，不新增 IPC channel/event。
- `src/main/windows/index.ts`：移除 splash 的 1,500ms 固定等待和 Linux 60ms 固定延迟；`scheduleReveal` 先等待 renderer 就绪然后按平台显示/最大化/关闭 splash。visible 模式下 Linux 保留两帧绘制守卫（800ms 超时），随后最大化并立即关闭 splash；hidden 模式等待就绪后记录 `window:hidden-ready`。主窗口已展示后，迟到的 splash `ready-to-show` 不再显示 splash（防闪烁/覆盖）。reveal 耗时与日志在真正完成后按实际耗时计算。
- `src/main/index.ts`：在 config/crypto、IPC 注册完成后先创建主窗口、splash、菜单、托盘及自动更新，再执行 retention、clipboard 初始化和后台 MCP/CLI/backup/FTS 服务。storage→config/crypto→依赖服务的既有顺序不变；window init 不再排在 retention/clipboard 后面，renderer 加载与 retention/clipboard/后台服务并行。
- `scripts/startup-baseline.ts`：增加 `window:renderer-ready` 必需事件、`rendererReadyGate` 阶段与 renderer-ready/frame 里程碑，校验 20/20 就绪与顺序。

## 3. 最终结果与基线对比

20 次 visible 冷启动全部通过完整性/顺序校验，`renderer-ready` 20/20，timeout 0，后台失败 0。单位为 ms，nearest-rank p50/p95：

| 指标 | START-01 基线 p50/p95 | START-02 最终 p50/p95 | p50 变化 |
| --- | ---: | ---: | ---: |
| renderer interactive（renderer mark） | 1504.90 / 1530.85 | 1350.47 / 1378.62 | −10.3% |
| visibleInteractive | 2722.67 / 2768.64 | 1350.97 / 1379.22 | −50.4% |
| `window:shown` | 2611.16 / 2643.56 | 1112.19 / 1139.72 | −57.4% |
| `app:when-ready:done` | 1026.70 / 1047.47 | 948.42 / 974.61 | −7.6% |
| `window:init:end` | 1003.51 / 1024.14 | 770.09 / 796.71 | −23.3% |

所有设定目标通过：visibleInteractive p50 1350.97ms、p95 1379.22ms；`window:shown` p50 1112.19ms（均远低于 1600/1900/1300ms 目标）。最终 reveal 可见阶段（`windowRevealVisible`）p50 333.57ms/p95 347.94ms，`rendererReadyGate` p50 95.23ms/p95 100.90ms。窗口初始化阶段 p50 67.30ms/p95 80.11ms。

本轮把 SQLite 首次打开、retention 和 clipboard 初始化移出窗口可见关键路径：最终阶段 p50 为 SQLite 打开 142.31ms、retention 147.94ms、clipboard 1.45ms，均在 renderer 加载期间进行，而窗口在 ~1112ms 显示、~1351ms 完成可见可交互；大部分后台 MCP/CLI 在窗口显示前/后独立运行，失败 0。新增的 `rendererReadyGate` 占 p50 95.23ms，替换了原先固定的 1500ms 等待。

另做 5 次 `--hidden` 冒烟：5/5 就绪、0 timeout，`window:hidden-ready` p50 1090.88ms/p95 1139.19ms，renderer mark interactive p50 1392.40ms/p95 1431.54ms；hidden 模式复用相同 readiness gate。

## 4. 归因、边界与残留

- 本轮结果同时包含 BUNDLE-02/03、MOTION-02 等改动。BUNDLE-03 把 `docx`/`exceljs`/`pptxgenjs` 移出启动 require 链，会降低主进程早期阶段；因此不能把全部基线改进量单独归因给 START-02。可确定的是：移除 1.5s/60ms 固定 reveal 等待、把窗口初始化前移并在 route-ready 后揭示，是 visible 从 ~2.7s 降到 ~1.35s 的直接机制。
- 最终 20 次样本没有观测到 `window:splash:shown`；主窗口在 splash 的 `ready-to-show` 之前已经展示，防迟到 splash 守卫将其跳过。因此本轮实际体验是直接进入主窗口，而不是继续显示 splash；若产品需要品牌 splash，应独立安排更早的 splash 绘制/显示，不应恢复固定 1.5s reveal 等待。
- 没有做像素级空白页检测；Linux X11 为实测环境，Wayland/Windows/macOS 未实测，Wayland 仍保留 Linux 两帧绘制守卫。renderer readiness 依赖 START-01 的 route-ready marker；若 marker 因启动异常一直缺失，5s 后超时并走原有窗口可见兜底（日志记录 timeout），该异常路径未在 20 次正常样本中触发。
- 新增 `rendererReadiness.spec.ts` 4 例；`startupTrace.spec.ts` 2 例与全量 **331 文件 / 2219 用例**通过；`npm run test:e2e` 通过。最终常规构建不保留测量用 manifest。
