# IPC-PERF-02：Top 1–2 IPC 热点优化报告

> 任务：[IPC-PERF-02](../engineering-execution-plan.md)　｜　日期：2026-12-22　｜　状态：已完成（本机隔离基线）　｜　基线脚本：[ipc-baseline.ts](../../scripts/ipc-baseline.ts)　｜　前序基线：[IPC-PERF-01](./ipc-performance.md)
>
> 范围：只优化重复测量中稳定居前的 `get-ai-providers` 与 `search-directory`；不改变 IPC 契约、不新增取消/流式协议。结果为隔离环境样本，不是生产 SLA 或 CI 性能门禁。

## 1. 结论

1. 三次独立复测的首轮基线共同确认 Top 2 为 **`get-ai-providers`** 与 **`search-directory`**；`read-directory` 紧随其后，但本轮未改。
2. `get-ai-providers` 通过按配置快照缓存供应商目录并对返回值做 `structuredClone`，中位总 handler 时间从 **107.397ms** 降到 **11.387ms（−89.4%）**，p95 从 **2.785ms** 降到 **0.160ms（−94.3%）**。
3. `search-directory` 在保持目录遍历顺序、`limit=500`/`visited`/排序语义不变的前提下，对即将消费的匹配条目预取 `stat`（滑动 8 项），中位总时间从 **62.141ms** 降到 **27.882ms（−55.1%）**，p95 从 **1.718ms** 降到 **0.830ms（−51.7%）**。
4. 同一进程级快照中，三个 after 样本的 RSS 中位数为 249.3MiB（before 253.9MiB），heapUsed 中位数 29.8MiB（before 25.6MiB，样本噪声/GC 影响，不能据此声称省内存）；用户态累计 CPU 中位数 1482.576→1353.343ms，系统态 415.919→364.908ms（进程级，含启动与全工作负载）。
5. 优化后这两个通道不再是样本中 totalms 最高的两个通道，**未修改的 `read-directory` 成为下一热点**；本轮没有顺手优化它。

## 2. 环境、口径与复测

### 2.1 环境

| 项 | 值 |
| --- | --- |
| 日期/时区 | 2026-12-22（Asia/Shanghai） |
| 主机 | Linux x86_64，Intel Core i9-9900K（16 逻辑核），30,737MB RAM |
| 运行时 | Node v24.24.0，Electron 41.2.0，NToolBox 1.4.1 |
| 显示/模式 | `DISPLAY=:0`；hidden Electron + 动态 CDP 端口；四个 XDG 目录指向临时目录 |
| 脚本/指标 | `npm run bench:ipc`；`NTB_IPC_METRICS_FILE` opt-in 指标，200ms 快照间隔 |
| 构建 | 改前/改后均用当前 `out/` 构建产物；测量机同时运行开发/代理等后台噪声，非独占机器 |

冷启动后等待启动读数，再对 11 个只读通道各顺序调用 50 次（真实 renderer→preload→IPC→main handler），延迟只含主进程 handler 的异步执行时间，不含 IPC 传输、排队和渲染进程等待；“请求/响应字节”是 UTF-8 JSON 数字统计，不保存负载内容、错误文案或密钥。

### 2.2 重复测量方法

改前与改后都执行 **3 轮完整 `npm run bench:ipc`**，每轮一个全新隔离进程和临时 XDG 目录。每个通道的单轮 p50/p95 是该轮 50 个样本的最近秩分位；下表展示 3 轮结果的中位数，并保留各轮 totalms 以说明波动。改前日志在 `before-{1,2,3}.txt`，改后为 `after-final-{1,2,3}.txt`（临时缓存，不随交付保留）。

改前三个样本中 Top 3 的 totalms 排序均为 `get-ai-providers > search-directory > read-directory`，因此选择 Top 2 的依据不是单次噪声。改后未改 `read-directory`，其 totalms 中位数为 64.515ms（改前 57.538ms），作为未优化对照，波动不应解释为回归。

## 3. 改前基线（3 轮）

| 通道 | calls/轮 | totalms（三轮） | total 中位 | p50 中位 | p95 中位 | handler CPU 中位 | 平均响应 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| `get-ai-providers` | 50 | 106.418 / 108.195 / 107.397 | 107.397 | 1.979 | 2.785 | 124.411 | 13,460B |
| `search-directory` | 50 | 64.889 / 62.141 / 53.499 | 62.141 | 1.202 | 1.718 | 79.714 | 8,244B |
| `read-directory`（未优化对照） | 50 | 49.070 / 57.538 / 62.041 | 57.538 | 1.120 | 1.644 | 70.662 | 7,003B |

进程级快照（三轮）：RSS 254.9 / 253.9 / 253.7MiB（中位 253.9）；heapUsed 35.2 / 25.6 / 25.6MiB（中位 25.6）；用户态 CPU 1482.576 / 1550.795 / 1418.305ms（中位 1482.576）；系统态 425.752 / 415.919 / 377.317ms（中位 415.919）。全部采样通道错误数为 0。

## 4. 优化内容

### 4.1 供应商目录缓存（`get-ai-providers`）

- [src/main/services/ai/index.ts](../../src/main/services/ai/index.ts) 新增 `getAvailableProvidersCached(config = null)`：使用以配置对象身份为 key 的 `WeakMap`，按 provider 环境变量键的**存在性**生成签名，缓存已构造的 provider catalog；缓存值只在签名一致时复用。配置 store 在加载/保存时替换配置对象，缓存因此自然失效；旧配置对象可被 GC，不累计内存。
- 每次调用返回 `structuredClone(catalog)`，调用方可以修改自身副本，不会污染下一次响应；响应仍是完整目录数组，不改数据结构、方法通道或事件。
- 空/默认配置使用单例缓存，避免每次无 provider 时重复构造；环境变量值（包括密钥内容）不进入 key 或任何日志/指标。
- [src/main/services/agent/chat.ts](../../src/main/services/agent/chat.ts) 的 `getAiProviderCatalog()` 改为使用该缓存入口，外部调用方不可见。

边界：该缓存正确性建立在配置 store 以新对象替换配置（而不是原地改写同一对象）的现有约定上；签名只检测 provider 环境变量存在性变化，不轮询环境变量的运行期赋值。若将来引入就地配置变更，必须同步替换对象或显式失效缓存。

### 4.2 目录搜索的 stat 预取（`search-directory`）

- [src/main/ipc/handlers/files.ts](../../src/main/ipc/handlers/files.ts) 的 `searchDirectory` 保持原有目录遍历、匹配判定、`visited` 去重、排序/结果顺序、`limit=500` 与截断语义，只把匹配条目的 `stat` 准备改为：对当前条目及其后最多 8 个候选并发发起 `stat`（`statPrefetch = 8`），按原顺序消费；每个目录的 `statTasks` 在条目消费后删除，预取失败走与原来相同的逐条错误分支，遍历下一个目录前清理。
- 目录遍历仍是顺序的；只优化每个目录已经匹配、将被返回/计数的条目元数据读取。无匹配或单文件行为不变。
- 没有新增递归并发、批量 IPC 接口、分页/cursor 或可取消协议；调用方仍一次拿到原来的结果结构。

### 4.3 测量基础设施：CPU 字段

- [src/main/ipc/metrics.ts](../../src/main/ipc/metrics.ts) 为每个 channel 增加 `cpuUserUs` / `cpuSystemUs`，汇总与快照增加 `cpuUserMs` / `cpuSystemMs` 和进程级 `cpu`；[src/main/ipc/moduleRuntime.ts](../../src/main/ipc/moduleRuntime.ts) 在指标已启用时于 handler 计时区间外调用 `process.cpuUsage()` 记录差值，避免把计时开销计入延迟。
- [scripts/ipc-baseline.ts](../../scripts/ipc-baseline.ts) 输出 channel CPU 列与进程 CPU 行。正常（未启用指标文件）运行不调用 `process.cpuUsage()` 或 JSON 序列化统计；指标测试已同步到 5 个用例。

## 5. 改后结果（3 轮）

| 通道 | calls/轮 | totalms（三轮） | total 中位 | p50 中位 | p95 中位 | handler CPU 中位 | 平均响应 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| `get-ai-providers` | 50 | 11.381 / 13.456 / 11.387 | 11.387 | 0.103 | 0.160 | 12.423 | 13,460B |
| `search-directory` | 50 | 28.374 / 27.882 / 26.125 | 27.882 | 0.513 | 0.830 | 42.646 | 8,244B |
| `read-directory`（未优化对照） | 50 | 64.515 / 66.300 / 58.997 | 64.515 | 1.255 | 1.907 | 77.322 | 7,003B |

改后进程级快照：RSS 249.2 / 249.3 / 249.3MiB（中位 249.3）；heapUsed 29.8 / 29.8 / 29.7MiB（中位 29.8）；用户态 CPU 1309.068 / 1358.598 / 1353.343ms（中位 1353.343）；系统态 344.745 / 364.908 / 411.657ms（中位 364.908）。采样错误数仍为 0。

相对变化（中位数，非严格归一化基准）：

| 通道 | total | p50 | p95 | handler CPU |
| --- | ---: | ---: | ---: | ---: |
| `get-ai-providers` | −89.4% | −94.8% | −94.3% | −90.0% |
| `search-directory` | −55.1% | −57.3% | −51.7% | −46.5% |

## 6. 验收核对

- **改前/改后延迟、CPU、内存**：同一脚本、同一机器、同构建口径，三次改前/三次改后；见第 3–5 节。CPU 是进程级累计快照（包含启动、后台服务和整个采样期间），channel CPU 是 handler 记录区间的累计值，不能相加当作端到端成本。
- **数据一致性**：新增 [files.spec.ts](../../src/main/ipc/handlers/files.spec.ts) 覆盖递归搜索与元数据形状（1 例）、目录大小与无法 `stat` 的损坏符号链接错误隔离（1 例）、`limit=500`/截断/顺序去重（1 例）、拒绝 base path 之外搜索根（1 例）；[aiProviders.spec.ts](../../src/main/services/ai/aiProviders.spec.ts) 新增缓存返回副本隔离、配置对象快照隔离与 provider 环境变量存在性失效断言（该文件共 11 例）。定向 5 个 spec/30 例通过，最终全量 **316 文件 / 2158 用例**通过。
- **错误/部分失败**：损坏条目的 `stat` 失败不使整个搜索失败，按原逐条错误语义跳过；缓存复制失败或目录构造抛错仍沿原有 handler 错误路径返回。负载/错误文案不写入指标。
- **sender 校验**：`createIpcHandle` 的 sender 门控未改；未新增/重命名 IPC channel 或 event（方法通道仍 352、事件/监听器仍 19），既有 `tests/ipcRegistration.spec.ts` 通过。
- **跨配置/环境隔离**：缓存以配置对象身份与 provider 环境变量存在性签名分区；A 配置下的结果不会被 B 配置或不同 provider 环境复用，返回副本之间互不影响；`default` 配置单例不做跨配置共享。
- **取消/超时**：本轮没有新增可取消、分块、流或 batch/cursor 协议，也没有新增超时入口；原普通 `invoke` 语义保持不变，因此该项对本次优化不适用，没有用新协议绕过的问题。
- **内存保留边界**：缓存只保留当前配置的一份 catalog，调用返回 clone；没有按调用累积的历史数组或缓存条目。进程 RSS/heap 的波动不能用于证明单项内存收益。

## 7. 限制与后续

- `search-directory` 的基准目录只有本轮脚本的临时目录样本；真实大目录/慢盘/网络盘上的收益取决于 `stat` 延迟与失败率。预取窗口 8 是本轮保守值，未把它包装成通用最佳值。
- 本轮没有做批量化、流式或 MessagePort：测量表明 Top 2 的收益来自避免重复构建和无等待并发，无需引入新协议和生命周期复杂度。
- 本轮未建立或改造 100KB/1MB/10MB 大对象传输路径：Top 1–2 都是小请求/中等目录响应通道，测量中没有证据支持为它们引入分块或文件引用协议。
- 测试与基线不覆盖 Windows/macOS 文件系统语义差异、超大目录内存、并发 IPC 争用和取消；`read-directory` 仍是后续候选，本轮未改。
- 采样受后台噪声、文件缓存和 GC 影响；before/after 为三轮中位数，不能当成固定阈值。后续性能比较应保持相同脚本、环境和快照口径，并在有意义的变化量下复测。
- 复现：`npm run bench:ipc`（需要当前构建产物；脚本支持 `--build`），结果基线链接见 [IPC 基线报告](./ipc-performance.md)。本报告的新增指标字段只用于隔离测量，`out/` 正常运行不开启指标。
