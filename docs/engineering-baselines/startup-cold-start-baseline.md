# START-01：冷启动基线与初始化测量

> 任务：[START-01](../engineering-execution-plan.md)　｜　日期：2026-12-22　｜　状态：已完成基线测量；START-02 未实施　｜　脚本：[startup-baseline.ts](../../scripts/startup-baseline.ts)　｜　静态依赖审计：[startup-initialization-dag.md](./startup-initialization-dag.md)
>
> 结论先行：20 次可见冷启动中，renderer 就绪标记中位 **1504.90ms**，而用户真正看到主窗口在 **2611.16ms**、窗口显示完成/保守首屏可交互在 **2722.67ms**。差异来自当前 splash 固定滚动等待与窗口 reveal 时序，而不是配置/密钥初始化；本轮只测量，不修改硬等待或初始化顺序。
>
> 后续：START-02 已移除固定等待并优化初始化顺序，20 次 visible 最终测量、已确认目标及边界见 [START-02 优化报告](./startup-optimization.md)；本文件保留优化前基线。

## 1. 环境、样本与术语

### 1.1 环境

| 项 | 值 |
| --- | --- |
| 日期/时区 | 2026-12-22（Asia/Shanghai） |
| 主机 | Linux x86_64，Intel Core i9-9900K（16 逻辑核），30,737MB RAM |
| 运行时 | Node v24.24.0，Electron 41.2.0，NToolBox 1.4.1 |
| 显示 | `DISPLAY=:0`（X11 会话，无 Xvfb）；样本为 visible 模式；脚本另有 `--hidden` 供后台模式使用 |
| 样本 | 20 次完整进程启动；每次单独临时 XDG 四目录、独立 remote debugging 端口、独立子进程 |
| 预热模板 | 先以 hidden 模式生成配置+SQLite schema 模板（`patchConfig({})` 持久化规范化配置；`first_launch_done/onboarding_done=true`、`close_action=quit`），再为每次样本复制 `config/` 与 `data/` |
| 缓存状态 | 每次样本的 `cache/` 与 `state/` 为空；**OS 文件缓存已预热**。因此不是首次安装/清空系统缓存的用户场景 |
| 进程关闭 | 每个样本通过渲染层 `windowClose()` 以 `close_action=quit` 正常退出；脚本等待子进程退出；20/20 正常退出，无强制 SIGTERM/KILL |

### 1.2 指标口径与定名

- 时间起点：宿主机在 `spawn()` 前记录的 `performance.timeOrigin + performance.now()`。主进程事件时间 = `trace.timeOrigin + event.t`；renderer mark 时间 = renderer 的 `performance.timeOrigin + mark.startTime`。同一台机器同一时钟源，统一换成“距 spawn 的毫秒数”。
- p50/p95：跨 20 个样本的最近秩（nearest-rank）分位；每轮 p50/p95 不在这里重复。脚本会校验必需事件是否存在、`storage`→`config`→依赖服务的启动顺序。
- **renderer 就绪标记**（脚本内部键 `interactive`）：renderer 完成 `app.mount`、`router.isReady()` 与初始路由解析后，等待两次 `requestAnimationFrame`；若当时窗口隐藏/没有帧，则最多等待 250ms fallback 后设置 marker。它是 renderer 就绪代理，不等同于用户已看到或可交互。
- **窗口显示**：主进程在 `mainWindow.show()` 后立即记录 `window:shown`。**可见完成**：`window:reveal:done`，位于本平台的额外 rAF/race 与 `maximize()`/关闭 splash 之后。
- **首屏可交互（可见口径）**：`visibleInteractive = max(renderer 就绪, window:reveal:done)`，即用户至少已经看到主窗口且 renderer 已就绪的时点。本轮 20 次 `visibleInteractive` 的中位数与 `window:reveal:done` 相同（均晚于 renderer 就绪），报告同时给出“窗口显示”和该保守值，不把隐藏期间的 renderer marker 误称为用户可交互。

## 2. 测量点实现

### 2.1 主进程事件

新增 [startupTrace.ts](../../src/main/utils/startupTrace.ts)：只在设置 `NTB_STARTUP_TRACE_FILE` 时启用；记录 `{t, event, detail?}`，每 100ms 写一次 JSON，并在进程退出时 flush。detail 只包含布尔/计数/模式/原因等轻量字段（例如 actions 数、`ok`、SQLite 模式、窗口 reveal 原因），不写密钥、文件路径或配置负载；未设置环境变量时函数为 no-op。

已在 [main/index.ts](../../src/main/index.ts)、[windows/index.ts](../../src/main/windows/index.ts)、[sqlite/index.ts](../../src/main/services/sqlite/index.ts) 埋点，事件链包含：

`main:entry` → `storage:start/end` → `when-ready:start` → `logger:start/end` → `managed-profile:start/end` → `config:start/end` → `network:start/end` → `ipc:register:start/end` → `retention:start/end`（内含首次 `sqlite:open:start/end`）→ `clipboard:init:start/end` → `schedulers:started` → `backup/fts/mcp:init/cli/mcp-server` 的 start/终端事件 → `window:init:start/end`（含 splash/main 创建与 load）→ `app:when-ready:done` → `window:reveal:scheduled/timer` → `window:shown` → `window:reveal:done`（hidden 模式为 `window:hidden-ready`）。

### 2.2 Renderer 标记

[renderer/src/main.ts](../../src/renderer/src/main.ts) 在模块加载、bootstrap、配置读取、router 安装、mount、route-ready、interactive 写 `performance.mark('ntb:startup:<stage>')`；其中 mounted/route-ready/interactive 同时写 `data-ntb-startup-*` 属性供 CDP 等待。该标记正常运行也执行（少量 performance mark/属性写入），不依赖指标文件；主进程 trace 则严格 opt-in。

### 2.3 基线脚本

[scripts/startup-baseline.ts](../../scripts/startup-baseline.ts)（`npm run bench:startup`）支持 `--runs N`（默认 20）、`--hidden`、`--build`、`--out PATH`。流程：隔离 XDG 预热模板 → 每个样本复制 config/data、创建空 cache/state → 启动 visible Electron → 等待 renderer marker → 等待主进程必需 trace 事件（窗口 reveal、MCP/CLI、app ready 等）→ 通过 `windowClose()` 退出 → 读取最终 trace 并计算阶段/里程碑。脚本不会触碰 5173 或数据库容器；`--runs 1` 仅用于调试，正式样本为 20。

## 3. 首屏结果（20 次）

| 指标（距 spawn，ms） | p50 | p95 | min | max |
| --- | ---: | ---: | ---: | ---: |
| renderer 就绪标记 | 1504.90 | 1530.85 | 1488.38 | 1536.16 |
| 主窗口 `window:shown` | 2611.16 | 2643.56 | 2596.72 | 2646.25 |
| 可见完成 `window:reveal:done` | 2722.67 | 2768.64 | 2675.68 | 2770.58 |
| 首屏可交互（可见口径，derived） | 2722.67 | 2768.64 | 2675.68 | 2770.58 |
| `app:when-ready:done` | 1026.70 | 1047.47 | 1011.58 | 1059.85 |
| `window:init:end` | 1003.51 | 1024.14 | 988.30 | 1036.63 |

第一样本的完整时间链（ms，距 spawn）：`storage:end 453.19` → `config:end 838.31` → `ipc:register:end 844.49` → `sqlite:open:end 923.03` → `window:init:end 996.28` → `app:when-ready:done 1019.68` → `mcp:init:done 1019.99` → `cli:ready 1028.25` → renderer 就绪 1502.69 → `window:shown 2604.23` → `window:reveal:done 2715.33`。这显示了两个不同扇区：主进程初始化约 1.0s 完成，renderer 在约 1.5s 就绪，但窗口直到约 2.6s 才显示。

## 4. 初始化阶段耗时（20 次）

| 阶段事件对 | p50 | p95 | min | max |
| --- | ---: | ---: | ---: | ---: |
| storage layout（`storage:start→end`） | 4.59 | 4.71 | 4.19 | 5.21 |
| managed profile（`managed-profile:start→end`） | 5.52 | 5.95 | 5.34 | 7.27 |
| config/crypto（`config:start→end`，含密钥初始化） | 8.88 | 9.14 | 8.46 | 9.21 |
| network（`network:start→end`） | 3.29 | 3.85 | 3.15 | 4.21 |
| IPC/module 注册（`ipc:register:start→end`） | 2.82 | 3.50 | 2.72 | 3.70 |
| 保留策略（`retention:start→end`） | 80.70 | 90.75 | 79.18 | 99.20 |
| 首次 SQLite 打开（`sqlite:open:start→end`；本次样本 mode=worker） | 77.80 | 88.09 | 76.32 | 96.48 |
| clipboard 初始化（`clipboard:init:start→end`） | 1.22 | 3.06 | 1.08 | 3.06 |
| MCP 初始化（`mcp:init:start→done`） | 92.34 | 102.08 | 91.29 | 104.70 |
| CLI 启动（`cli:start→ready`） | 100.63 | 110.43 | 99.19 | 112.97 |
| MCP Server 启动（`mcp-server:start→ready`） | 91.09 | 100.61 | 90.04 | 103.42 |
| window init（`window:init:start→end`） | 67.45 | 77.00 | 66.50 | 78.83 |
| reveal 等待（`window:reveal:scheduled→done`） | 1612.98 | 1634.22 | 1574.41 | 1661.48 |
| 自动备份（`backup:start→done`） | 92.25 | 102.04 | 91.22 | 104.63 |
| chat 全文索引（`fts:start→done`） | 100.91 | 110.77 | 99.50 | 113.25 |

说明：`config/crypto` 是 `loadConfig` 的合并阶段，密钥初始化（`initCrypto`）发生在其中，未单独拆分事件；因此顺序校验检查的是该合并阶段完成早于依赖服务。后台备份、全文索引、MCP、CLI 与 MCP Server 均在窗口初始化前发起，异步尾部与窗口/renderer 并行（与静态 DAG 一致）。它们的阶段耗时包含异步等待和事件循环争用，不应相加当成串行启动时长。

## 5. 验收校验与解读

- **至少 20 次 cold start、p50/p95**：20 次（默认 `--runs 20`），见第 3、4 节。进程是全新 Electron，cache/state 为空；但 profile 数据是预热的、OS 文件缓存未清空，属于“重复冷启动”而非首次安装。
- **依赖顺序**：20/20 通过 `storage:end` 早于 `config:start`；20/20 通过 `config:end`（包括 key/crypto）早于 IPC 注册后的服务起点以及 SQLite/MCP/CLI/MCP Server 的启动。20/20 必需事件齐全；MCP/CLI/MCP Server 终端均成功，后台失败样本 0。说明本轮测量顺序符合“存储/密钥/配置未准备好前不启动依赖服务”的基线要求。
- **空白页/数据竞争/丢配置**：本轮没有改初始化顺序、业务写入或配置持久化逻辑；20/20 正常启动并正常退出。预热阶段与调试中确认 DOM body 已挂载目标 Dashboard（title/body 非空）；正式 20 次没有做逐像素空白页或配置写入断言的 UI 测试；该验收仍应在 START-02 改动时补齐。 
- **关键路径解读**：当前主进程从 spawn 到 `app:when-ready:done` 约 1.03s；renderer 就绪约 1.50s；`window:shown` 到 2.61s、窗口完成到 2.72s。两者之间约 1.1–1.6s 的差主要对应静态报告中已指出的 fixed splash/reveal 等待（`window:reveal:done` 阶段本身 p50 1612.98ms，常见 schedule detail `delay=1500`；该细节来自 trace，窗口在隐藏时仍计算等待，负载下可能更长）。因此本报告把“可见首屏”单独列出，避免把 1.50s 的 renderer marker 当作产品上已达到的交互时间。
- **未做优化**：本轮未改初始化顺序、未并行化、未移除 splash 等待、未设定 START-02 的改进目标值。目标需按用户要求基于本基线评审后确定；本报告只提供可重复的参照。

## 6. 限制

- 这是开发机（隔离 XDG、hidden/visible Electron）本机样本；p50/p95 不含 CI 慢盘、Windows/macOS、打包安装器、低内存设备、并发多实例或首次启动 onboarding 场景。后台代理、输入法/桌面通知等噪声没有逐一隔离；不同测量日期的绝对毫秒数不可直接当成阈值。
- 进程启动到 spawn 的 OS 调度、Electron 二进制加载等只由宿主机 `spawn` 时点和子进程 trace 组合估算；`trace.timeOrigin` 与 renderer 时钟的毫秒精度和当前机器时钟调整属于测量误差范围。
- `rendererReady` marker 的 rAF/250ms fallback 是为了在隐藏窗口也能观测 bootstrap 完成；在 visible 样本中窗口尚未显示时 rAF 不产生帧，所以该值是“就绪代理”，不是绘制完成时间。真正的首屏交互需看 `window:shown`/`window:reveal:done`；如需像素级或真实输入延迟，需要额外工具与场景。
- 依赖顺序通过事件时序验证，不代表所有异步后台任务都已在其启动前完成依赖检查；静态审计列出的 logger/IPC/窗口等失败路径未被本轮修改或全面注入测试。`startupTrace` detail 只含轻量字段；开启指标文件会有周期写盘和 CPU 开销，仅隔离测量使用。

## 7. 复现与验证

```bash
npx electron-vite build
npm run bench:startup -- --runs 20 --out /tmp/ntb-startup-baseline.json
# 后台隐藏模式仅用于对照：npm run bench:startup -- --runs 20 --hidden
```

脚本支持 `--build`；本次最终 20 次样本在已包含埋点的当前 `out/` 上运行。定向测试：`startupTrace.spec.ts` 2 例（opt-in/no-op 与事件写入），以及 IPC 指标、搜索、provider 缓存的既有/新增守卫；最终全量 **316 文件 / 2158 用例**通过。完整门禁及构建结果见[工程执行任务清单](../engineering-execution-plan.md)的 START-01 记录。
