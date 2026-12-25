# IPC 负载与频率基线（IPC-PERF-01）

> 任务：IPC-PERF-01　｜　日期：2026-12-22　｜　状态：已完成（本地隔离基线，非 CI 性能门禁）　｜　脚本：[ipc-baseline.ts](../../scripts/ipc-baseline.ts)　｜　计划：[工程执行任务清单](../engineering-execution-plan.md)
>
> 测量环境为本机一次隔离运行（Linux x64、Node v24.24.0、Electron 41.2.0、NToolBox 1.4.1），包含冷启动 IPC；不是用户使用数据，也不是生产性能承诺。

## 1. 结论摘要

1. **Top 1 热点是 `get-ai-providers`。** 50 次调用共占主进程 handler 时间 111.185ms（p50 2.012ms、p95 3.510ms），平均响应 13,460B，是本次样本中平均响应字节最大的常驻只读通道；优化前需复核它是否由每次重新构造供应商目录造成。
2. **目录查询是第二组热点。** `search-directory`（50 次，79.162ms）和 `read-directory`（50 次，54.427ms）分别平均返回 8,164B 与 6,923B；大目录场景的进一步优化仍应沿用 LIST-03 的虚拟滚动优先结论，不把 IPC 与 renderer 成本混在一起。
3. **启动阶段有两个单次高耗时通道进入 Top 10。** `skills-list` 单次 27.238ms 且响应 55,046B；`ai-detect-local-models` 单次 23.365ms。它们频率低，不能只按 totalms 判断是否值得批量化。
4. **其余采样通道的 handler 成本较低。** `credentials-overview` 为 33.329ms（50 次，p95 1.565ms）；`get-config` 共 59 次（含启动阶段的读取），total 10.162ms，p95 0.298ms。
5. **本次样本没有 IPC handler 错误，内存为进程级参考值。** 快照时主进程 RSS 252.3MiB、heapUsed 25.4MiB；不是渲染进程内存，也不是按 channel 拆分的增量。
6. **这只建立基线，不进入优化。** 建立本基线时计划中 `IPC-PERF-02` 仍为待评审；后续已按重复测量确认的 Top 1–2 执行并通过 [IPC-PERF-02 报告](./ipc-perf-02.md) 对照复测。
7. **同日最终构建复跑一次后，Top 10 通道集合相同，但绝对耗时和内存快照有波动。** `get-ai-providers` total 116.411ms、`search-directory` 59.632ms、`read-directory` 54.126ms、RSS 253.6MiB、heapUsed 35.5MiB；因此本基线用于筛选候选和判断量级，不作为精确阈值。

## 2. 环境与方法

### 2.1 参考环境

| 项       | 值                              |
| -------- | ------------------------------- |
| 日期     | 2026-12-22                      |
| 平台     | Linux x86_64                    |
| CPU      | Intel Core i9-9900K，16 逻辑核  |
| 内存     | 30,737MB                        |
| Node     | v24.24.0                        |
| Electron | 41.2.0                          |
| NToolBox | 1.4.1                           |
| 显示     | `DISPLAY=:0`（基准窗口使用 `--hidden`） |

### 2.2 隔离与工作负载

- 启动独立 Electron 进程，`XDG_CONFIG_HOME` / `XDG_DATA_HOME` / `XDG_CACHE_HOME` / `XDG_STATE_HOME` 全部指向临时目录；动态 CDP 端口，窗口以 `--hidden` 启动，不接触 5173 开发实例或用户数据库容器。
- 临时工作目录生成 40 个单层 `sample-*.sql` 文件，并通过 `patchConfig` 把 `sql_generator.base_path` 指向该目录。
- 在应用启动、桥接可用且 `#app` 已挂载后，等待 1.5s 让启动阶段 IPC 先发生；随后对 11 个只读通道各顺序执行 50 次 `await window.electronAPI.<method>(...)`，全部通过 CDP 触发真实 preload → IPC → main handler 链路。
- 采样通道（方法名）：`getConfig`、`credentialsOverview`、`getAiProviders`、`getPackageInfo`、`pluginsList`、`scheduledTasksList`、`clipboardHistory`、`sqlTemplatesList`、`terminalListShells`、`readDirectory`、`searchDirectory`。
- 报告中的 Top 10 按 `totalms`（该 channel 在主进程 handler 内的累计耗时）降序；`skills-list` 和 `ai-detect-local-models` 是启动阶段单次调用，不是脚本的 50 次工作负载。`get-config` 的 59 次包含启动阶段的读取。
- 指标从 `getIpcMetrics()` 在首个 IPC 注册时启用；脚本每 200ms 将快照写入临时 JSON，所有采样调用完成后等待 600ms 再读取，随后结束 Electron 进程并删除临时目录。

### 2.3 指标口径

- **延迟**：`createIpcHandle` 中从 handler 调用前到 `await handler(...)` 返回/抛出的主进程执行时间，单位 ms。不包含 Electron 进程间传输、序列化/反序列化排队和渲染进程等待；启用指标模式时，计算字节数的 `JSON.stringify` 也不计入延迟区间。
- **请求字节**：本次调用所有参数各自 JSON 序列化后 UTF-8 字节数之和；**响应字节**：handler 返回数据（未包 IPC envelope）JSON 序列化的 UTF-8 字节数。`----` 等错误响应不记录响应内容；字节数只作为数字保存，负载内容和错误消息不进入指标。
- **p50 / p95**：每个 channel 已记录 sample 的最近秩（nearest-rank）分位数；每 channel 最多保留 4,096 个延迟样本（本次远未触顶）。
- **内存**：快照时 main 进程 `process.memoryUsage()`；进程级，不是单 channel 增量。
- **Top 10**：按 `totalms` 降序、调用次数降序、channel 名升序。单次启动通道可能与高频通道同时出现在榜单中。

## 3. Top 10 热点

| 排名 | channel | calls | errors | p50 ms | p95 ms | total ms | 平均请求字节 | 平均响应字节 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | get-ai-providers | 50 | 0 | 2.012 | 3.510 | 111.185 | 0 | 13,460 |
| 2 | search-directory | 50 | 0 | 1.573 | 2.026 | 79.162 | 61 | 8,164 |
| 3 | read-directory | 50 | 0 | 1.047 | 1.471 | 54.427 | 53 | 6,923 |
| 4 | credentials-overview | 50 | 0 | 0.399 | 1.565 | 33.329 | 0 | 213 |
| 5 | skills-list | 1 | 0 | 27.238 | 27.238 | 27.238 | 0 | 55,046 |
| 6 | ai-detect-local-models | 1 | 0 | 23.365 | 23.365 | 23.365 | 0 | 163 |
| 7 | terminal-list-shells | 50 | 0 | 0.203 | 0.346 | 10.985 | 0 | 437 |
| 8 | get-config | 59 | 0 | 0.164 | 0.298 | 10.162 | 0 | 5,456.34 |
| 9 | plugins-list | 50 | 0 | 0.147 | 0.243 | 8.019 | 0 | 2 |
| 10 | sql-templates-list | 50 | 0 | 0.114 | 0.173 | 5.976 | 0 | 2 |

内存参考：快照时 RSS 252.3MiB，heapUsed 25.4MiB。

同日最终构建复跑（同脚本、同 workload）：Top 10 通道集合一致；`get-ai-providers` total 116.411ms / p95 3.016ms，`search-directory` total 59.632ms，`read-directory` total 54.126ms，启动单次 `ai-detect-local-models` 24.244ms、`skills-list` 20.097ms，`credentials-overview` 12.980ms，RSS 253.6MiB / heapUsed 35.5MiB。两次样本说明 `totalms` 会被启动阶段调用、后台工作和 GC 时序影响，排序和阈值需要在 IPC-PERF-02 前用重复测量确认。

### 3.1 非 Top 10 的已采样通道

`get-package-info`、`scheduled-tasks-list` 与 `clipboard-history` 也在同一场景中每个调用 50 次，但未进入按 totalms 排序的 Top 10；脚本结束后原始临时指标文件随隔离目录清理，本报告只保留 Top 10 与内存摘要。

## 4. 限制

- 表中 Top 10 为一次运行；同日额外复跑一次仍未形成统计分布，且无预热阶段。冷启动与后台初始化调用会影响 totalms、样本个数和内存快照。`get-config` 的 59/60 次和两个单次启动通道说明了这一点。
- 指标只覆盖 request/response 方法通道，不覆盖事件通道；事件频率应由后续事件侧基线另测。
- 窗口隐藏会改变 UI 布局相关行为，但 handler 工作负载仍是真实 IPC 路径；因此本报告用于主进程 handler 相对比较，不是端到端界面帧耗时。
- 指标模式的字节统计会在 handler 外执行 JSON 序列化，带来额外 CPU 和内存开销；只应在隔离开发/测试测量时启用。不得把基线数值当成生产吞吐承诺。
- 低调用次数通道的 p95 只是单次样本（例如 `skills-list` 的 p95 等于 p50），不能用于推断尾延迟。

## 5. 后续

- 复现：先 `npx electron-vite build`，再运行 `npm run bench:ipc`（如需脚本内重建，可用 `npm run bench:ipc -- --build`）。
- 手工观察开发会话时，可将 `NTB_IPC_METRICS_FILE` 设为临时文件路径；可选的 `NTB_IPC_METRICS_INTERVAL_MS` 控制快照间隔（100–60000ms，默认 1000ms）。指标文件只保存 channel 名、数字统计和进程内存。
- 候选热点需在 IPC-PERF-02 评审中确认：`get-ai-providers`（total 与平均响应字节最高）、目录查询两通道（响应字节较高）、启动单次的 `skills-list` 与 `ai-detect-local-models`（高单次耗时、低频率）。本任务不修改它们的实现。
- **IPC-PERF-02 后续（2026-12-22）**：`get-ai-providers` 与 `search-directory` 已优化并在同脚本下以改前/改后各 3 轮复测；详细数字与一致性验证见 [IPC-PERF-02 报告](./ipc-perf-02.md)。指标模式随后新增 per-channel/进程 CPU 字段，采集仍在隔离临时目录进行，不改变本基线的 latency 口径。
