# START-01：冷启动基线与初始化依赖 DAG（静态审计）

> 状态：**静态依赖审计**；对应的可重复运行时采样已完成，见 [冷启动基线](./startup-cold-start-baseline.md)。日期：2026-12-22（Asia/Shanghai）。  
> 范围：当前工作树中的主进程启动链路、窗口/splash、preload、renderer 首屏与现有 `startup*` 测量点。本文只描述静态依赖与时序；START-02 才进入优化实现。  
> 关联任务：[工程演进执行任务清单](../engineering-execution-plan.md) 的 START-01 / START-02。
>
> 后续：START-02 已按依赖边界重排初始化并移除无依据等待，结果与最终顺序边界见 [START-02 优化报告](./startup-optimization.md)；本文件保留审计时点的静态链路。

## 1. 环境与审计边界

| 项 | 值 |
| --- | --- |
| 日期/时区 | 2026-12-22，Asia/Shanghai |
| 主机 | Linux 7.0.0-48-generic，x86_64 |
| Node（宿主机） | v24.24.0 |
| 应用包 | NToolBox 1.4.1，`package.json` 声明 Electron `^41.2.0` |
| 工作树 | 有进行中的未提交工程改动；本次只审计当前工作树，不代表某个已发布构建 |
| 运行方式 | 仅静态阅读和仓库内 API/类型检查；未启动应用、未构建、未请求 5173 开发实例、未操作数据库容器 |

**本文件是静态审计，不含测量数字。** 运行时 p50/p95、20 次样本与脚本结果见 [startup-cold-start-baseline.md](./startup-cold-start-baseline.md)；本文件中的依赖结论与该测量相互对照。

边界说明：

- 从进程启动与 `app.whenReady` 起，覆盖 `src/main/index.ts` 的完整初始化顺序、存储布局、配置/密钥、IPC 注册、SQLite/保留策略、后台服务、窗口与 splash，以及 preload/renderer 等待配置、挂载和懒路由首屏。
- 不测量 dev server（`npm run dev` / 5173）；冷启动基线必须针对构建产物或打包产物。
- 不逐一审计所有静态模块的顶层代码副作用；但静态 import 本身在入口执行前发生，应计入外部总时长。`startupStartedAt` 也不覆盖这部分，见第 6 节。
- 不深入各后台服务的业务逻辑、不评估具体优化收益、不提出产品阈值。

## 2. 结论摘要

1. **窗口和 splash 创建得太晚。** 在窗口创建前，主进程按顺序 `await` 了 logger、托管配置、配置/密钥、网络代理、数据保留策略、剪贴板历史。splash 在这些都完成后才在 `initWindows()` 中创建（`src/main/index.ts:102-167`、`src/main/windows/index.ts:440-447`）。因此现有 splash 并不遮盖最长的初始化时段，慢盘或迁移场景下用户可能看到“无窗口”等待。
2. **真实的串行硬依赖只有少数几条，其余多为现状排序。** 硬依赖包括：storage layout → 配置/密钥；托管配置 → `loadConfig()`（因为加载配置末尾会应用托管设置）；`initCrypto` → 解密/迁移配置；保留策略 → 剪贴板历史（源码注释明确要求）；IPC 注册 → renderer 第一次 `getConfig`；`app.mount` → 懒加载路由和首屏。网络、后台调度器、自动备份、MCP/CLI 等放在窗口前只是现状顺序，不是创建窗口的硬性前提，但移动它们需要保持服务可用性和失败处理语义。
3. **splash/主窗口显示没有以 renderer 可交互为条件。** 预留显示的信号是主窗口的 `ready-to-show` 或 `did-finish-load`（`src/main/windows/index.ts:270-272`），而不是 Vue 已读取配置、完成挂载、初始路由已解析、首帧已绘制。renderer 的 bootstrap 反而先等 `getConfig()` 才安装 router 和 `app.mount`（`src/renderer/src/main.ts:22-37`）；`did-finish-load` 不能证明这些异步步骤已完成。
4. **存在无条件的 splash 固定等待，隐藏模式也受影响。** `minSplashTime = 1500` 以 splash “显示”为起点计算剩余等待（`src/main/windows/index.ts:215-223`）；若没有 splash（`--hidden`）或 splash 尚未 `ready-to-show`，`splashStartTime` 为空，仍会从主窗口就绪起等满 1.5 秒再进入 reveal 分支。隐藏模式没有可见窗口，却仍会延迟记录“后台就绪”。Linux 在 `show()` 后还有两次 rAF 与 800 ms 上限的 race，随后固定再等 60 ms 才 maximize/关闭 splash（`:233-262`）。
5. **现有 `STARTUP_BUDGET_MS = 4000` 只是记日志，不是预算执行。** `startupElapsed` 在 reveal 定时器开始时计算一次，早于 Linux 的额外异步等待；Linux 后段完成后写入日志的是旧值。隐藏模式的“后台就绪”也在这个固定等待之后，而不是 renderer/后台服务真正就绪。该计时不能作为“首屏可交互”指标。
6. **现有计时点覆盖面很窄。** `startupStartedAt` 在 `windows` 模块求值末尾设置（`src/main/windows/index.ts:25`），晚于进程启动和大部分静态 import；没有任何 whenReady、storage、logger、crypto/config、SQLite、IPC 注册、MCP/CLI、renderer 挂载或懒路由的耗时点。`startupElapsed` 只在主日志出现，不是可汇总的机器可读样本。
7. **加载路径没有调用 `validateConfig`。** 配置加载只经过读文件/.bak、迁移、解密、规范化、应用托管设置和设置日志级别（`src/main/services/config/config.ts:825-871`）；`validateConfig` 只在保存路径调用（`:903-912`）。配置读取失败是致命的；多数字段异常会被规范化成默认值，而规范化本身不会由启动时校验兜底。
8. **后台任务并非“完成后再显示窗口”，但它们会在窗口前启动。** 自动备份、会话全文索引、MCP 客户端、CLI 伴生服务和 MCP HTTP Server 都是不 await 的 Promise；调用位于 `initWindows()` 前，因此同步前缀仍执行，异步尾部与窗口/首屏并行，并可能争用 SQLite、磁盘、端口和事件循环。保留策略本身又很可能会触发第一次 SQLite 打开，成为窗口前的 await 点。
9. **部分失败路径会中断后续初始化并阻止窗口创建。** 只有 logger 有 try/catch；`initClipboardHistory()`、保留策略外层之外的步骤、调度器同步启动、IPC 注册、窗口创建、菜单/托盘初始化没有统一捕获。代码对配置失败有明确的“弹窗并退出”，对剪贴板/调度器/窗口失败则没有等价降级路径。SQLite worker 启动失败会回退到主进程内联执行（`src/main/services/sqlite/client.ts:89-112`），可能把 I/O 阻塞转移到主线程。

## 3. 启动时序与依赖 DAG

### 3.1 当前顺序（实线为代码顺序/await，虚线为不 await）

```mermaid
flowchart TD
  P["进程启动 + 主入口静态模块求值<br/>src/main/index.ts:1-30"] --> S["同步：prepareStorageLayout<br/>目录/迁移/.dbkey 对账/setPath<br/>index.ts:33, storageLayout.ts:166-257"]
  S --> R["app.whenReady()<br/>index.ts:102"]
  R --> L["await initLogger<br/>:104-107"]
  L --> M["await initManagedProfile<br/>:122"]
  M --> C["await loadConfig<br/>:124"]
  C --> C1["initCrypto<br/>config.ts:827, crypto.ts:56-59"]
  C1 --> C2["读 config.json / .bak + 迁移<br/>config.ts:832-843"]
  C2 --> C3["解密 + 规范化 + 应用托管设置 + 日志级别<br/>config.ts:845-848"]
  C3 --> C4{"发生迁移?"}
  C4 -->|是| C5["await persistConfig<br/>config.ts:850-853"]
  C4 -->|否| T
  C5 --> T["setLocale / nativeTheme.themeSource<br/>index.ts:130-132"]
  T --> N["await applyNetworkConfig<br/>:135"]
  N --> I["同步 setupIPCHandlers / module runtime<br/>:146"]
  I --> RET["await applyRetentionPolicy<br/>:148"]
  RET --> CLIP["await initClipboardHistory<br/>:149"]
  CLIP --> SCH["同步启动调度器：备份、计划任务、自动化<br/>:150-152"]
  CLIP --> BG["不 await：runAutoBackup / ensureChatSearchIndex<br/>initMcp / startCliServer / applyMcpServerConfig<br/>:154-165"]
  CLIP --> WIN["initWindows：创建 splash，再创建主窗口并 load<br/>:167"]
  SCH --> WIN
  BG -.-> WIN
  WIN --> RND["preload 求值 + index.html 加载<br/>preload/index.ts:15-39"]
  RND --> CFGIPC["renderer await getConfig()<br/>renderer/src/main.ts:22-27"]
  CFGIPC --> MOUNT["app.use(router) + app.mount<br/>renderer/src/main.ts:28-37"]
  MOUNT --> LAZY["初始路由懒加载 + 首屏绘制<br/>router/routes.ts:10-28"]
  WIN --> REV["主窗口 ready-to-show 或 did-finish-load<br/>windows/index.ts:270-272"]
  REV --> WAIT["scheduleReveal：按 splash 显示时间补足 1.5s<br/>windows/index.ts:215-223"]
  WAIT --> SHOW["show / Linux rAF & 60ms / maximize / close splash<br/>windows/index.ts:227-266"]
  SHOW -.->|当前无依赖| LAZY
  WIN --> UX["createAppMenu / createTray / startAutoUpdateCheck<br/>index.ts:168-170"]
  UX --> AS["非 hidden：1s 后提示首次启动开机自启<br/>index.ts:172"]
```

图的要点：

- `WIN` 之前的 `await` 是全仓真实的窗口前置门槛；虚线表示没有等待完成的依赖。`BG` 的同步部分在 `WIN` 之前执行，异步部分不阻塞 `WIN`，因此用虚线表示“不 await”，不是“完全没有影响”。
- `REV → WAIT → SHOW` 没有来自 `MOUNT`、`LAZY` 或 renderer 完成标记的入边。这就是“窗口可能在首屏可交互之前显示/关闭 splash”的结构原因。
- `C` 与 `M`、`L` 的顺序是当前实现。`C3` 需要 `M` 的托管设置已经加载，因此 `loadConfig` 和 `initManagedProfile` 不能直接并发而不重新安排托管覆盖的应用点。
- `C4 → C5` 让“配置迁移并从磁盘回写”的启动路径比普通启动多一次写文件 await。
- 现有 `STARTUP_BUDGET_MS` 的起点（windows 模块求值）位于 `P` 阶段末尾，覆盖 `S` 到 SHOW 前的一部分，不覆盖窗口和 renderer 完成（详见第 6 节）。

### 3.2 真正的前置条件（用于 START-02 判定）

| 下游 | 必须等待的上游 | 原因 | 不能误并行/误下沉的对象 |
| --- | --- | --- | --- |
| 配置/密钥加载 | storage layout 完成路径设置、目录存在 | 配置和 `.dbkey` 路径来自 storage layout，且 layout 可能在启动前对账旧密钥 | 不能在 `setPath` 前读取最终配置目录 |
| `loadConfig` 应用托管设置 | 托管配置读取完成 | `loadConfig` 末尾调用 `applyManagedSettings(config, getManagedSettings())`（`config.ts:847`）；托管设置优先级高于普通配置 | 不能把两个初始化仅做 `Promise.all` 而不改变托管覆盖时序 |
| 解密、迁移、规范化 | `initCrypto`、配置读取 | 解密依赖已加载密钥；迁移依赖读到的 JSON | 不能先规范化密文再解密（源码注释也说明了此顺序） |
| renderer 首次配置 IPC | 主进程配置加载完成、IPC 已注册 | `getConfig` handler 返回当前内存配置；renderer 在挂载前 await 该 IPC | 不能在配置和 handler 就绪前开始加载/挂载 renderer |
| 保留策略数据清理 | 配置中的 retention 设置、SQLite | 启动时清理旧记录；首次访问很可能打开/迁移数据库 | 不能与剪贴板加载交换顺序；源码明确要求保留策略先于剪贴板历史 |
| 剪贴板历史加载 | 保留策略完成、数据库可用 | 避免已清理的旧记录被剪贴板内存状态写回（`index.ts:147-149`） | 不能无保护地与保留策略并发；若要下沉到窗口后，需要显式数据就绪门控 |
| 主窗口内容加载 | renderer 首次配置 IPC 需要配置和 handler 就绪；当前窗口创建读取主题背景 | 加载后 renderer 会立即请求配置 IPC；窗口创建时的背景色也读取当前配置。提前创建窗口需改用系统主题/默认值 | 可以把窗口显示与部分服务并行，但不能让 renderer 在配置/handler 之前挂载 |
| 初始路由视图 | Vue 挂载、路由安装、当前首个视图 chunk | 路由定义只持有 `loadView` 异步函数（`routes.ts:10-28`）；真正视图组件按需加载 | 主窗口 `did-finish-load` 不包含路由组件解析 |
| 主窗口 reveal / 关闭 splash | 目前只依赖主窗口 ready/did-finish-load 和 1.5s 下限 | 没有 renderer 可交互信号 | 不能把 `ready-to-show`/`did-finish-load` 当作首屏可交互证据 |

## 4. 节点清单、失败与可并行性

“是否在 storage/key/config 就绪前启动”一列描述现状或代码本身的要求；`否` 表示当前必须等待。所有“可并行候选”都只是 START-02 的评审候选，不是本任务已批准的改造。

| ID | 节点与位置 | 当前前置/顺序 | 失败处理、是否可降级 | 当前 await 是否阻塞窗口 | 是否在 storage/key/config 就绪前启动 | START-02 候选 |
| --- | --- | --- | --- | --- | --- | --- |
| P | 进程启动、主入口及静态 import 求值，`src/main/index.ts:1-30` | 无；Node/Electron 启动后执行 | 模块加载失败则无法启动 | 间接（早于所有启动阶段；不在 `startupStartedAt` 内） | 本身即起点；早于 storage | 只做观测，不改模块图 |
| S | `prepareStorageLayout`，`index.ts:33`；实现 `storageLayout.ts:166-257` | 同步顶层调用，在 `app.whenReady()` 注册前完成 | 迁移/密钥对账错误收集为 warnings 后继续；目录和 `setPath` 失败也可能只记警告，后续继续使用可能不完整/回退的路径 | 是（同步阶段） | 本身就是 storage 前置 | 高风险，不并行化；先补可观测性和失败分类 |
| W | `app.whenReady()`，`index.ts:102` | Electron 主进程 ready | 无该节点的降级；整个回调没有统一 catch | 是；若 Electron 未 ready，所有后续不开始 | 是，早于所有后续服务 | 不用绕开 Electron ready；仅在回调入口记录时间 |
| L | `await initLogger()`，`index.ts:104-107`；`logger.ts:10-30` | storage 完成 | 有 try/catch，失败继续（日志可能不可用）；`initialized` 在任何失败前置 true，无重试 | 是 | 是（storage 后、key/config 前） | 可与托管配置/crypto 归并初始化，但需保留日志可用性；当前不是主要耗时证据 |
| M | `await initManagedProfile()`，`index.ts:122`；`managedProfile.ts:199-213` | storage 完成；不需要 `.dbkey` | 缺失/无效托管配置返回 null 并继续；日志警告；不阻塞应用可用性 | 是 | 是（storage 后、key/config 前） | 与 logger/crypto 并行为候选；必须先于配置的托管覆盖应用 |
| C | `await loadConfig()`，`index.ts:124`；`config.ts:825-871` | storage、logger、托管配置、密钥 | 读配置失败会弹窗并 `app.quit()`（`config.ts:857-870`）；默认配置仅缺失时创建，`.bak` 可回退 | 是（致命路径直接退出） | 否（还需要 M、C1） | 作为硬门槛保持；内部拆分测量而非先并行 |
| C1 | `initCrypto()`，`config.ts:827`；`crypto.ts:56-59` | storage/config 目录 | 读/生成 `.dbkey` 失败抛错，沿 `loadConfig` 变为致命退出 | 是 | 本身在 key/config 之前；在 storage 之后 | 可与 M、L 并行，但需要 join 保证配置解密前完成 |
| C2 | 读 `config.json`（失败读 `.bak`）、迁移，`config.ts:832-843`；`atomicFile.ts:30-42` | C1 完成、storage 就绪 | 两种读取均失败会致命退出；JSON 错误会弹窗退出 | 是 | 否 | 读配置与密钥读取的并行空间很小；以测量为主 |
| C3 | 解密 secrets、规范化、应用托管设置、日志级别，`config.ts:845-848`、`normalizeConfig` `:667` 起 | C2 与 M 完成 | 同步异常会被 `loadConfig` 捕获并走致命退出；未调用 `validateConfig`；异常字段多由规范化降级为默认值 | 是（同步 CPU） | 否 | 补齐耗时拆分；不要跳过解密/清理顺序 |
| C4 | 仅在配置发生迁移时 `await persistConfig`，`config.ts:850-853` | C3 完成 | 写入失败会被 `loadConfig` 外层当作加载失败而退出；成功则可能改变启动耗时和磁盘状态 | 是（仅迁移分支） | 否 | 单独统计迁移组；不要把它并入普通启动均值 |
| V | `validateConfig`，`configValidation.ts:876`，调用点 `config.ts:904` | **不在冷启动加载路径**；保存配置时调用 | 保存校验失败返回错误并保留当前配置；加载时无此兜底 | 否 | 否 | 不建议为测量而新增启动时校验；记录“加载不校验”的事实即可 |
| T | `setLocale`、`nativeTheme.themeSource`、注册 `nativeTheme` 监听，`index.ts:130-132` | 配置加载完成 | 同步执行，无局部异常处理；异常会中止后续 | 是（同步，通常很小） | 否 | 观测 theme-applied；无独立并行收益证据 |
| N | `await applyNetworkConfig`，`index.ts:134-138`；`network/network.ts:70-82` | 配置加载完成 | 有 try/catch，失败只警告并继续；但 `loadNetSession`/`setProxy` 完成前仍占用启动等待 | 是 | 否 | 候选：与主窗口加载重叠，但必须保证 renderer 发出网络请求前代理已应用，需明确门控；失败降级须保留 |
| I | `setupIPCHandlers` / module runtime，`index.ts:146`；`ipc/index.ts:33-43`、`moduleRuntime.ts:67-76` | 当前在 N 后；代码上注册本身只遍历 handler 和模块表，不读取配置值 | 同步注册异常未被捕获，会阻止后续窗口 | 是（同步） | 否（当前顺序）；注册本身不读 config 值，但 handler 对外返回配置要等配置加载 | 把注册动作提前到配置值就绪前的可行性可评估；但不得晚于 renderer 首次 IPC；与 N 并行的价值低于修正窗口显示门控 |
| RET | `await applyRetentionPolicy`，`index.ts:148`；`retention.ts:44-105` | 配置完成；清理函数内部首次 `getStorage()` | 外层有 catch，内部各清理也有 catch，失败继续；但 await 链仍等待。SQLite 首次打开/迁移、worker 启动或回退 inline 都在此链上发生 | 是 | 否 | 候选：移到主窗口后/与窗口加载并行，但必须先保持“剪贴板之前清理”；若窗口先显示，需要数据层就绪门控 |
| CLIP | `await initClipboardHistory`，`index.ts:149`；`clipboard.ts:458-492` | RET 完成、数据库/配置可用 | 内部读历史有 catch，但 `migrateLegacyHistory` 的读取、`syncPersistenceState` 等外部 await 并非全部有外层保护；`index.ts` 未 catch。异常会中断后续窗口创建。`initialized` 在开始时置 true，无重试 | 是 | 否 | 候选：窗口创建后加载并以 UI/数据 ready 标志展示；但失败处理与 `initialized` 重试语义要先修正；不可与 RET 无序并发 |
| BK | `startBackupScheduler()`，`index.ts:150`；`backupScheduler.ts:148-157` | 配置完成、RET/CLIP 之后（现状） | 同步启动，index 未 catch；首次检查有 5s 定时器（unref），错误异步 catch | 同步启动会执行；首次检查不阻塞 | 否 | 可在首屏后启动；调度器本身很轻，优先级低 |
| ST | `startScheduledTasks()`，`index.ts:151`；`scheduledTasks.ts:279-288` | 同上 | 同步启动，index 未 catch；5s 后首次 tick，异步错误有 catch | 同步启动会执行；首次检查不阻塞 | 否 | 同 BK；注意首次 tick 会读任务文件 |
| AE | `startAutomationEngine()`，`index.ts:152`；`automation/index.ts:295-299` | 同上 | 同步函数不 await；内部 prune/processQueue 是 fire-and-forget 并有 catch；定时与队列错误不阻塞窗口 | 仅同步前缀；异步不阻塞 | 否 | 候选：延后到首屏后；避免与 RET/FTS 争用 DB |
| AB | `runAutoBackup(loadedConfig)`（不 await），`index.ts:154`；`appBackup.ts:496-509` | 配置完成 | Promise 有 catch，失败只警告；若目录和周期满足会启动备份，产生磁盘/数据库工作 | 不 await；同步调用前缀；异步不阻塞窗口 | 否 | 候选：首次可交互后调度/空闲执行；与 SQLite retention/FTS 的磁盘争用需测量 |
| FTS | `ensureChatSearchIndex()`（不 await），`index.ts:155`；`chatRepository.ts:337-370` | 配置完成、SQLite schema | Promise catch；首次可能需要重扫全部会话并批量写 FTS；与其它 DB 请求共用队列 | 不 await；异步不阻塞窗口 | 否 | 候选：延后/分片/空闲构建；不要以为“未 await”就不会影响首屏 |
| MCPC | `initMcp()`（不 await），`index.ts:157`；`extensions/mcp/index.ts:10-13`、`manager.ts:19-50` | 配置完成 | catch 只记日志；MCP 服务连接失败不阻止应用；但会启动子进程/网络并等待连接 | 不 await；同步前缀后异步 | 否 | 候选：延后或并行连接，明确“先窗口后工具”；失败仍须不致命 |
| CLIS | `startCliServer`（条件启动、不 await），`index.ts:159-161`；`cliServer.ts:589-636` | 配置中的 `cli_server_enabled !== false` | catch 记日志；listen/写服务文件失败不影响窗口；服务文件写入失败只警告 | 不 await；同步前缀（生成 token、建 server）在窗口前 | 否 | 这是 CLI 伴生场景的关键后台能力；可以延后，但 `--hidden` 的 CLI 用户需要可观测的 ready 信号 |
| MCPH | `applyMcpServerConfig`（不 await），`index.ts:163-165`；`mcpServer.ts:657-722` | 配置完成；端口来自 MCP Server 设置 | catch 记日志；端口占用等失败不阻止应用；Promise 内部监听失败会 resolve，不能单靠外层 catch 识别 | 不 await；同步前缀（建 server）在窗口前 | 否 | 延后/独立监听；需要明确“服务就绪”供测量，不能把应用启动完成等同于 MCP Server 监听成功 |
| WIN | `initWindows`，`index.ts:167`；`windows/index.ts:128-213, 440-447` | 当前排在前述 await 之后；创建时会读取配置主题和 storage/资源路径。创建 splash 需要主题，提前创建需改用系统主题/默认值 | `createSplashWindow`/`createMainWindow` 失败无局部 catch；主窗口加载失败无 `did-fail-load` 兜底；主窗口在 reveal 前被销毁时定时器直接 return，可能遗留 splash | 是主要窗口门槛 | 否 | 高价值方向是**更早创建 splash**（需改为使用系统主题或可更新主题）及把非必要服务移到窗口后；不要把主窗口创建移到配置 IPC 之前 |
| UX | `createAppMenu`/`createTray`/`startAutoUpdateCheck`，`index.ts:168-170` | 窗口创建后的同步调用；托盘/菜单部分读取配置和图标 | 同步异常无统一 catch；自动更新首个检查在 30s 后（`updater.ts:29, 322-345`），不立即联网 | 同步启动在主事件循环上；不 await | 否 | 菜单/托盘安装可移出首屏关键路径（但托盘需要在隐藏模式下可用于唤起）；更新检查继续异步 |
| AS | `promptAutoStartOnFirstLaunch`（非 hidden，1s 后；内部首次启动再等 1s），`index.ts:172`、`autostart.ts:38-79` | 配置、窗口创建完成；仅非 hidden 调用 | 内部 try/catch，失败记日志；首次启动模态弹窗 | 不 await；1s 定时器不阻塞 | 否 | 启动后交互问题，不是首屏关键路径；不要把它合并进启动基线等待 |
| RD | preload 求值、HTML/脚本加载，`preload/index.ts:1-39`；`windows/index.ts:206-213` | 主窗口创建并开始加载后 | preload 错误没有当前启动日志/降级；preload 同步构造全部方法和监听器映射 | 不阻塞主进程 await，但决定 renderer 何时可调用 IPC | 否 | 观测 preload/loaded 时间；不要新增同步桥接工作 |
| CFGIPC | `getConfig` IPC → `loadConfig` 可用后挂载，`renderer/src/main.ts:22-37`、`stores/config.ts:14-25` | 主进程配置与 IPC handler 已就绪；renderer 首次调用 | renderer 用 try/catch 捕获配置读取失败后仍挂载（默认启用）；主进程配置错误会先退出；挂载前等待完整公共配置回包 | 不阻塞主进程窗口创建，但阻塞 renderer 首屏 | 否 | 必须测量首次 `getConfig` 往返与回包大小；App 挂载后还会再次 `getConfig` 更新主题（`App.vue:172-191`），是第二个启动期请求 |
| LAZY | 初始路由懒加载与首屏绘制，`router/routes.ts:10-28`、`renderer/src/App.vue` | 配置 IPC 完成、router 安装、Vue 挂载 | 当前没有“路由视图已就绪”的主进程信号；视图加载失败没有专门的启动降级测量 | 不阻塞主进程，但决定“首屏可交互” | 否 | 观测初始 route chunk、组件挂载和首帧；可评估首路由预取，但需与 BUNDLE-01 协调，避免为启动增加首包重量 |
| REV | reveal、主窗口显示、最大化、关闭 splash，`windows/index.ts:215-272` | 主窗口 ready/did-finish-load + 早先 splash 显示时间；当前不等待 renderer | 定时器回调没有整体 try/catch；主窗口先销毁会 return 而不关 splash；Linux 以 rAF race 解决 Wayland maximize 时序，失败时有 800ms 上限 | 是显示/收尾阶段；不是初始化的 await 前置 | 否 | 用 renderer 可交互标记替代“固定补齐 1.5s”作为正常路径；保留有界的失败兜底和 Wayland 顺序；hidden 不应走 splash 等待 |

### 4.1 首屏与延迟的额外事实

- 第一次 SQLite 访问很可能来自 `applyRetentionPolicy()`：`pruneAiUsageEvents` 和 `pruneWorkOutputs` 总会被调用，它们在各自队列里 `await getStorage()`（`aiUsageRepository.ts:103-117`、`workOutputRepository.ts:210-236`）；其它清理视 retention 配置而定。因此即使 retention 清理失败，也会先承担数据库打开/迁移成本。
- `initClipboardHistory` 读取历史、物化图片、收集孤儿图片都在窗口之前完成；其中读取错误大多可容错，但异常逃逸时主入口没有 catch，且初始化标记已提前置位。
- `normalizeConfig` 会合并默认值并逐域规范化；加载路径没有保存路径的 `validateConfig`。这意味着“加载失败”的严格边界比“保存被拒绝”的边界更窄。后续若要调整失败策略，应以 START-02 的测试和产品决策为前提，而不是顺手加校验。
- 后台任务虽然不 await，仍可能在首屏期间造成 CPU 占用（配置规范化、FTS 重扫）、磁盘 I/O（自动备份 VACUUM/写入、管理文件系统）和 SQLite 队列排队（retention、FTS、自动备份）。因此“窗口已显示”不等于“renderer 可交互”，也不等于后台已完成。

## 5. 固定等待、隐藏模式与现有显示信号

### 5.1 splash 与主窗口显示的关键时序

`src/main/windows/index.ts` 中：

1. 非 hidden 时先创建 splash。它在 `ready-to-show` 后才调用 `show()`，此时才把 `splashStartTime = Date.now()` 置位（`:165-170`）；这一步之前没有 splash 可见。**splash 的创建又在所有主要初始化 await 之后**（`index.ts:167`）。
2. 主窗口以 `show: false` 创建并开始加载（`:187-213`）；加载开始时挂上 `ready-to-show` 和 `did-finish-load` 两个触发点（`:270-272`）。两者任一先到就进入 `scheduleReveal`，但只进入一次。
3. `scheduleReveal` 计算距 `splashStartTime` 是否满 1500 ms；没有 splash 或 splash 尚未显示时，`splashStartTime` 为空，`elapsed = 0`，因此等满 1500 ms（`:216-223`）。这段等待发生在主窗口已满足 DOM 加载/首绘信号之后，**不保证 renderer 业务已可交互**。
4. 定时器触发后：
   - 记录 `startupElapsed`（`:226`），早于后续 Linux 异步步骤；之后日志仍复用这个旧值。
   - hidden 分支只调用 `closeSplashWindow()`（此时本就没有 splash）后返回，既不显示主窗口，也不等待 renderer 首屏标记（`:227-230`）。
   - 非 hidden：Linux 先设置工作区 bounds；`show()`；Linux 再执行两次 rAF 的 `executeJavaScript` 与 800ms race，随后固定等 60ms；最后 `maximize()`、关闭 splash、写日志（`:233-263`）。
5. Linux 的 rAF race 只解决“show 后首帧完成前不要 maximize”的 Wayland 限制。race 没有记录赢家，不能据此判断首帧是在 800ms 内完成还是超时。60ms 是没有测量依据的额外固定等待；不能因为它存在就认为 `show()` 时内容已准备好。

### 5.2 隐藏模式（`--hidden`）差异

- 不创建 splash；主窗口仍创建并加载，但不调用 `show()`，也不从 reveal 分支最大化（`windows/index.ts:109, 227-230, 441`）。
- 因无 splash，`scheduleReveal` 仍补足 1500ms 再执行 hidden 返回路径并记录“主窗口已在后台就绪”。该日志不是 renderer 就绪，也不是后台服务完成；它只是 reveal 定时器到点。
- hidden 分支在预算判断前直接返回（`:227-230` 早于 `:264-266`），所以 **hidden 不写超预算告警**，非 hidden 才检查。需要明确 hidden 的验收终点，不能沿用 visible 的 `startupElapsed`。
- 首次开机自启提示仅在非 hidden 时安排（`index.ts:172`）；hidden 的托盘/菜单仍创建，可用于之后唤起窗口。
- 隐藏模式没有可见首屏，cold-start 指标应分开：`renderer mounted/interactive`（通过 renderer 标记）与 CLI 伴生服务是否就绪，不能把“用户看到窗口”作为 hidden 的完成条件。

### 5.3 当前显示信号的局限

| 信号 | 实际含义 | 不能证明什么 |
| --- | --- | --- |
| `splashWindow.ready-to-show` + `show()` | splash 文档可以显示；记录时间基准 | 主窗口初始化已完成、renderer 已挂载 |
| `mainWindow.once('ready-to-show')` | 主窗口可显示；可能早于 renderer 配置 IPC 返回、Vue 挂载和路由视图加载 | 首屏可交互 |
| `webContents.once('did-finish-load')` | 主文档与子资源加载事件完成；不等待 bootstrap 内的异步 IPC 和路由 chunk | 配置已应用、路由组件已挂载 |
| `mainWindow.show()` | 请求显示窗口；实际合成/首帧由平台决定 | 用户已经看到完整内容、输入已可用 |
| Linux 两次 rAF | 渲染进程执行了两帧回调（或 800ms 超时） | 应用业务已可交互；不能区分超时与正常 |
| `startupElapsed` 日志 | 从 windows 模块时间点 `Date.now()` 到 reveal 定时器触发前 | 进程启动到首屏交互的总时长；日志在等待后写出的时间 |

## 6. 现有测量点审计

| 现有项 | 位置 | 语义 | 主要缺口/问题 |
| --- | --- | --- | --- |
| `startupStartedAt` | `src/main/windows/index.ts:25` | `Date.now()`，在 windows 模块求值末尾赋值 | 晚于进程启动和此前的大部分静态 import；`Date.now()` 不是单调时钟；未分离迁移、首次运行、hidden；不是外部可复现的原点 |
| `STARTUP_BUDGET_MS = 4000` | `windows/index.ts:24, 264-266` | 超预算时写 `log.warn` | 只是告警，不中止也不降级；在 reveal 定时器到时检查，非 hidden 才执行；值中包含固定 1.5s splash 等待；没有目标场景和统计口径 |
| `startupElapsed` | `windows/index.ts:226-229, 260-266` | 记录“后台就绪/主窗口显示”，并用于 4s 告警 | 在 reveal 定时器开始时算一次，Linux 额外等待后日志仍使用旧值；只到窗口显示阶段，不含 renderer 首屏；hidden 分支提前返回，不触发告警；“后台就绪”名不副实 |
| `splashStartTime` | `windows/index.ts:16, 165-170, 219-221` | splash 实际 `show()` 后的时间起点，用于补足 1.5s | 仅在 splash `ready-to-show` 后赋值；没有记录 splash 创建/首次加载、没有记录 splash 关闭耗时；无 splash 时和“尚未显示”不可区分 |
| “启动窗口已显示”日志 | `windows/index.ts:169` | splash 已显示 | 无机器可读耗时、无绝对/单调时间戳；若 logger 初始化失败，只可能落到控制台/标准错误，不是可靠的采集通道 |
| “应用启动完成”日志 | `src/main/index.ts:174` | 仅表示主回调执行到末尾，窗口/后台服务仍可进行中 | 不能当作 renderer 就绪或后台服务完成；此时 MCP/CLI/备份/FTS 等 Promise 尚未 settle |
| 自动备份、FTS、MCP、CLI、MCP Server 的日志 | 各自服务内 | 成功/失败描述 | 均没有结构化耗时与 `runId`；日志写盘本身也会给测量带来 I/O 噪声 |

### 6.1 关联但已有的基线机制

- IPC 性能已有 opt-in 机制：`createIpcHandle` 在 `NTB_IPC_METRICS_FILE` 存在时可记录调用次数和延迟（`src/main/ipc/moduleRuntime.ts`、`src/main/ipc/metrics.ts`）。它是 handler 侧延迟，不含 Electron IPC 传输、renderer 排队和命令行解析，也不是启动阶段分解。不要把该文件当成冷启动全链路基线。
- 现有 benchmark/smoke 脚本（`scripts/list-baseline.ts`、`scripts/ipc-baseline.ts`、`scripts/staging-smoke.ts`）都体现“隔离 XDG/临时文件 + 构建产物 + 不接触开发实例”的方向。本文仅给建议；本任务不新增或修改脚本。

## 7. START-01 建议增加的可重复测量点

### 7.1 共同原则

1. **只在显式 opt-in 时启用**，例如测试专用环境变量（命名建议 `NTB_STARTUP_TRACE=1` 或文件路径，具体以实现评审为准）。正常启动不产生额外计时、序列化或文件写入。
2. **先写内存缓冲区，首屏/空闲后再落盘**，避免日志 I/O、JSON 编码和 flush 改变被测量过程。若需要诊断早期崩溃，可另设“失败时同步写”开关。输出一行一个事件，包含 `runId`、事件名、单调相对时间、可选 wall time；不要记录配置明文、密钥、数据库行、用户内容或处理器 payload。
3. **统一时间原点**：
   - 外部调度器在 spawn 前记 `t0_wall`，这是端到端可比的唯一原点；同时给每次启动唯一 ID 和构建标识。
   - 主进程内用 `performance.now()`/`process.hrtime.bigint()` 记录相邻阶段（单调，避免墙钟跳变）；可用 Electron 的 `app.getCreationTime()`（Electron 类型定义提供，可能返回 null）补充应用创建时刻，但不要把它当作外部 spawn 时刻。
   - renderer 内用 `performance.now()`/`performance.mark` 记录自己的阶段，并通过 DOM 标记/CDP 读取；两个进程的绝对时钟不必强行对齐，分段用各自单调时钟，端到端由外部宿主墙钟计算。
4. **事件分三类**：
   - 门控里程碑（决定窗口/首屏何时可继续）；
   - 后台派发/完成（MCP、CLI、备份、FTS、调度器）；
   - 失败/降级（超时、回退 inline、catch、跳过）。
5. 每个事件只加一次，不要既写日志又写文件重复测量；不新增 IPC 契约时，优先用 DOM marker + CDP，避免把观测通道变成新的启动依赖。

### 7.2 建议的最小事件集

| 事件/点 | 触发位置与采集方法 | 用途/备注 |
| --- | --- | --- |
| `external.spawn` → `t0` | 测量器启动 Electron 子进程前记录宿主墙钟；启动时传入本次 `runId` | 端到端总时长的唯一起点；不要用主进程第一条日志 |
| `app.created` | 主进程最早可读到 Electron `app.getCreationTime()` 时记录（若 API 返回 null 则显式记空，不自造值） | 将 Electron 运行时启动与主模块加载分开 |
| `main.moduleEval.start/end` | 主入口模块最早可执行点与全部静态 import 完成后、调用 storage 前；可通过在主入口开头放 opt-in marker 获取 | 目前最大盲区之一；仅测量，不改变 import 顺序 |
| `whenReady.enter` | `app.whenReady().then` 回调第一行，在 logger 初始化前 | 作为主进程初始化段的起点；不能依赖此刻的 `log` 已可用，事件先内存缓冲 |
| `storage.start/end` | `prepareStorageLayout` 调用前后；同时记录 actions 数、warnings 数、是否首次创建/迁移/密钥对账 | storage 是同步且可能做大量文件操作的阶段；事件要在 `whenReady` 前仍能缓冲 |
| `logger.start/end` | `await initLogger()` 前后；记录是否抛错、是否走提权目录创建 | 失败可能被吞掉，需单独记录 outcome |
| `managedProfile.start/end` | `await initManagedProfile()` 前后；记录 loaded/ignored/error | 不应改变其非致命语义 |
| `crypto.start/end` | `initCrypto` 读/生成 `.dbkey` 前后（最好作为 `loadConfig` 可观测边界，不拆散逻辑） | 与 config 读文件分段，定位首次运行/密钥损坏成本 |
| `config.read/migrate/decrypt-normalize/persist` | 在 `loadConfig` 内部的小边界记录；建议用可选 observer 汇聚，避免每处写日志；记录 migrated、recovered、持久化结果 | 迁移与普通启动分开统计；不要记录真实密钥/密文 |
| `config.applied` | 规范化并应用托管设置、日志级别之后（对应 `loadConfig` 返回） | 所有依赖配置的节点起点 |
| `localeTheme.applied` | `setLocale`/`nativeTheme.themeSource`/监听注册后 | 记录主题版本/是否系统主题即可，避免内容 |
| `network.start/end` | `applyNetworkConfig` 前后与错误 | 当前会被 await；记录是否降级继续 |
| `ipc.register.start/end` | `setupIPCHandlers()` 前后；可附带注册 handler 数量 | 只测一次，避免把测试计时器当 handler |
| `retention.start/end` | `applyRetentionPolicy` 前后；记录各清理项的失败/耗时 | 附带记录第一次 SQLite 打开：worker/inline、迁移数量、是否崩溃自检，但不要读取业务数据 |
| `sqlite.open.start/end` | 可选挂在 `getStorage().open()` 边界，记录 `mode=worker|inline`、是否 worker 回退、是否有迁移/quick_check | SQLite 可能在 retention 内首次打开；记录 win 来源用“首个触发者”字段即可 |
| `clipboard.init.start/end` | `initClipboardHistory` 前后，记录 loaded/persist 状态与是否抛错 | 未捕获异常应在此事件里标为 fatal 前置失败；不记录剪贴板内容 |
| `window.start` | `initWindows` 开始/`createSplashWindow`、`createMainWindow` 各自返回时 | 区分 splash 创建与主窗口创建；含窗口 `show` 前的时间 |
| `splash.create/ready/show/close` | splash 创建、`ready-to-show` 回调内 `show()` 后、`closed` 事件；记录是否 hidden 不适用 | `splash.show` 是现有固定等待的基准，不应只依赖 `log.info` |
| `mainWindow.created/loadStarted` | 主窗口创建返回、调用 `loadURL/loadFile` 后 | 与 renderer 的加载里程碑对齐 |
| `mainWindow.readyToShow/didFinishLoad` | 现有两个事件首次触发时，记录 `reason`；当前只进 `scheduleReveal` | 必须记录这两个事件并不是可交互 |
| `reveal.scheduled/timerFired` | `scheduleReveal` 被调用、`setTimeout` 到点；记录 delay、splashStartTime 是否为空、`startHidden`、触发 reason | 直接量化 1.5s 固定等待对启动的贡献 |
| `mainWindow.show` | `mainWindow.show()` 调用后（最好同时监听 `show` 事件） | 用户可见窗口时间点，但不等同于可交互 |
| `linux.raf.race` | rAF 路径/800ms 超时路径分别埋点，记录谁先完成及耗时；之后 `maximize`、`splash.close` | Linux Wayland 兼容等待的分布；若几乎总是 800ms，需单独评审 |
| `mainWindow.maximized` | Linux `maximize()` 后/Splash 关闭时 | 用户看到完整窗口的时间点 |
| `renderer.preloadLoaded` | 可从 renderer 首个脚本注入/`window.electronAPI` 可用时读取，或由 harness 通过 CDP 验证后记录；不要新增同步 IPC | preload 完成时间；如果只能由 CDP 探测，注明是观测方式而非应用埋点 |
| `renderer.bootstrap.start` | `bootstrap()` 开始（在 `await getConfig` 前） | renderer 初始化段起点 |
| `renderer.configRequest.start/end` | 第一次 `getConfig` 调用前后；也可在主进程 `getConfig` handler 的 opt-in 包装中记录 IPC 回包耗时 | 首个阻塞首屏的 IPC；记录 payload 长度而非内容 |
| `renderer.configApplied` | 第一次配置 store 完成、`loading=false` 后 | 区分“IPC 返回”和“业务读取/应用完成” |
| `renderer.mounted` | `app.mount('#app')` 返回后 | Vue 根挂载；仍不代表首路由完成 |
| `renderer.routeReady` | 初始路由异步视图 resolve、路由守卫完成后 | 懒路由成本，建议与 `mounted` 分开 |
| `renderer.interactiveProxy` | 首次配置应用 + shell/初始路由挂载 + 首帧 rAF 后设置一次性 DOM 标记（如 `document.documentElement.dataset.ntbStartup = 'interactive'`）或 `performance.mark` | **“首屏可交互代理”**，供 harness 用 CDP 读取；必要时附加一次无副作用的测试输入探测，但不要把真实点击当默认基线步骤 |
| `renderer.themeApplied` | `App.vue` 的 `loadThemeFromConfig` 完成时单独记录 | 现有第二次 `getConfig` 不阻塞挂载，但会影响“业务完全稳定”；把它与 `interactiveProxy` 分开报告 |
| `background.dispatch` | 各 fire-and-forget 调用前（自动备份/FTS/MCP/CLI/MCP Server/调度器） | 记录调用已派发，不代表完成 |
| `background.settled` | 每个 Promise 的 resolve/reject（不传给启动关键路径）；记录 error code/是否跳过即可，不记录服务内容 | 将后台延迟与首屏分开；隐藏模式也要测 |
| `window.revealDone` | 主窗口最大化、splash 关闭之后；重新计算耗时，不用旧 `startupElapsed` | 作为诊断事件，不作为“应用首屏可交互” |
| `startup.failed` | 主回调最终未完成、必要 Promise 被拒绝或窗口创建失败时；记录失败阶段 | 让失败样本可解释，避免只统计成功样本 |

### 7.3 观测位置的低侵入实现方向（建议，不是本次改动）

- 主进程：新增一个仅在 `NTB_STARTUP_TRACE` 打开的轻量 recorder（内存环形/数组），在现有 await 边界加开始/结束事件；不改生产默认路径的 Promise 结构。启动尾声或进程退出前落盘 JSONL。强制迁移/失败退出时可在 `loadConfig` 的致命路径同步 flush，避免丢失失败原因。
- 窗口/显示：复用现有 `ready-to-show`/`did-finish-load` 监听点，补充事件记录；不需要额外 IPC 消息就能观察到 reveal 阶段。`splash.closed` 可作为 splash 移除的可靠点。
- Renderer：不新增公共 IPC 契约。通过 `performance.mark`、一次性 `document.documentElement.dataset` 标记和 CDP 读取即可；标记必须在业务条件满足后、rAF 之后设置，不能由 main 注入一个固定延时来伪造。测试 harness 需区分“DOM 标记存在”和“用户输入可用”，前者是代理指标。
- 时间测量必须把“开始等待”和“完成”分开，例如 `whenReady` 的等待、首次 SQLite open、CLI listen、MCP 连接都可能跨过其它事件，不能在一个同步日志点推算。
- 现有 `startupStartedAt`/`startupElapsed` 日志可以在 START-02 中改为“诊断日志”，用于兼容人类排查；基线汇总使用结构化事件。不要为了让旧日志看起来正确而改变启动等待。

## 8. 冷启动测量口径与 ≥20 次采样

### 8.1 场景定义（必须分组，不混合平均）

| 维度 | 建议定义 |
| --- | --- |
| 运行物 | 针对已构建的 Electron 入口运行（`out/`）或安装后的 packaged app；**不使用** Vite dev server、5173 开发实例或热更新环境。记录构建哈希/工作树 diff 状态，因为当前工作树有未提交改动。 |
| 启动模式 | `normal`（可见窗口 + splash）与 `--hidden`（后台 + 托盘，无 splash、不自动显示）。二者分别统计。 |
| 配置夹具 | （a）**已初始化的固定夹具**：含已生成 `.dbkey`、一个经过加密的合成配置、适量 SQLite/剪贴板/FTS 数据，`first_launch_done=true`，无真实用户数据；这是主场景。（b）首次启动（无配置、按需创建密钥/配置，首次开机提示）单独跑，不与（a）混合。（c）存在迁移版本或 `.bak` 恢复的夹具单独跑，避免把迁移分支混进常规启动。 |
| 目录隔离 | 每个样本使用新的临时 `XDG_CONFIG_HOME`、`XDG_DATA_HOME`、`XDG_CACHE_HOME`、`XDG_STATE_HOME` 以及 `TMPDIR`（CLI 服务文件写在 `os.tmpdir()`）。从只读模板复制固定夹具；不把任何启动写回真实配置、日志、缓存、剪贴板或 `documents` 备份目录。 |
| 缓存状态 | 每个样本使用独立的新缓存目录，这是“冷 profile + 冷应用缓存”；同时另跑一组复用同一 XDG/缓存、仅重启进程的 warm profile 对照，量化 V8/代码缓存、文件系统页缓存和 SQLite 热缓存的影响。不要声称在用户态清除了 OS page cache。 |
| 显示环境 | 可见窗口的测量要求真实可用的显示会话。Linux 上 Xvfb 能采集窗口事件，但 rAF、合成、Wayland maximize 行为不等同真实桌面；应固定平台/显示服务器/窗口管理器并单列，不能把不同显示环境合并为 p50/p95。 |
| 网络/后台 | 固定网络条件和配置夹具（MCP 是否有服务、auto backup 是否到期、更新检查配置、是否配置图床等）。首次更新检查在 30s 后；5s  schedulers 首次 tick 在窗口后也可能影响后台 settled。若网络不可控，将 `background.settled` 单列，不用它判定首屏。 |
| 观测开销 | 先各跑关闭 START-01 trace 的基线（保留现有日志），再打开 trace 复跑，比较同一场景的分位数变化；若 trace 明显改变结果，优化 recorder 而不是把开销算成应用耗时。 |

### 8.2 采样数量与统计

- 每个场景至少 **20 个有效冷启动样本**；建议 **30 个**（或 30–50）。n=20 时最近秩 p95 只是第 19 个值（次大值），容易被单个噪声样本支配，不能作为稳定工程阈值。
- 有效样本的标准是进程正常启动并到达预先声明的终点；“到达终点但业务失败”“启动失败”“超时”不能悄悄删除，分别报告失败数/阶段。不能因为样本慢就排除，除非事先声明了与性能无关的无效条件（如人工关闭的更新弹窗）。
- p50/p95 使用固定算法并在报告中写明，例如最近秩：排序后 p50 取第 `ceil(0.5n)` 个，p95 取第 `ceil(0.95n)` 个。保留原始样本、最小/最大、失败数，避免只交一张分位数表。
- 分位数按**场景×阶段**计算；不要先求每阶段 p95 再相加，那不是端到端 p95。
- 报告中至少给出：
  - `T0→splash visible`、`T0→main window shown`、`T0→splash removed`（normal）；
  - `T0→renderer mounted`、`T0→initial route ready`、`T0→interactive proxy`（normal 与 hidden 都应有）；
  - 可选 `T0→theme applied`、`T0→background services settled`（后台不混入主首屏指标）；
  - `T0→CLI server listening`、MCP server listening 等后台服务单独列。
- 主首屏判定优先使用 renderer `interactiveProxy`；现有 `startupElapsed`/“主窗口已显示”日志只作为迁移期诊断，不能直接接替该指标。

### 8.3 调度与复现（≥20 次 cold start 的建议执行方式，不写脚本）

1. 固定 code/build 标识、测试夹具模板、显示环境、网络条件、Electron 版本和 Node/OS 版本；记录工作树改动状态。
2. 由外部测量器为每个样本创建/复制独立临时根目录，复制夹具（若测首次启动则为空目录），准备空缓存。
3. 启动前在宿主记录 `t0_wall` 与 `runId`；随后以正常构建入口启动 Electron，传 `--hidden` 或不传；不要复用上一进程的 XDG/缓存。对 normal 运行，等待约定的 `interactiveProxy` 或超时上限后正常关闭；对 hidden 运行，等待 renderer marker（以及若需要 CLI ready）后关闭，不要依赖窗口可见。
4. 采样完成后再由 harness 读取 trace 文件；每个样本保留原始事件。关闭应用后清理临时根目录，避免留下用户环境状态。清理前可保留 trace 副本用于复算。
5. 模式之间交替执行或按固定随机顺序执行，并记录顺序；每 5–10 个样本检查是否出现长期漂移（温度、后台更新、磁盘缓存、外部服务）。不要并发启动多个样本，否则会彼此抢 CPU/磁盘/IPC。
6. 先跑 2–3 个不计入结果的调试样本用于验证夹具、trace 标记和清理；正式样本仍保证每个都是独立冷目录。调试样本不能用来“预热”正式样本的 OS 页缓存而不加报告。

**磁盘缓存影响：**

- 独立 XDG 只保证应用配置、Chromium sessionData、HTTP/代码缓存、SQLite 文件和日志目录是冷的；它**不能清除操作系统页缓存或磁盘固件缓存**。因此跨样本仍会共享冷启动操作系统层，样本不能标注为“物理冷盘”。
- 复用同一 XDG 的 warm profile 对照能揭示“profile/缓存热了之后”的下降幅度；首次启动夹具与已初始化夹具的差还能分离首次建库/建密钥成本。这几组应并列报告，而不是混在一起算 p50/p95。
- 在开发环境（Vite dev server）中，模块转换、热更新连接和 5173 端口会主导启动，不能用来推断打包版的冷启动；同理，启用 DevTools 会改变加载负载，基线应关闭 DevTools。

## 9. START-02 的建议排序与前置条件

### 9.1 先做什么

1. **先落地第 7 节的最小埋点和第 8 节基线**，再做启动代码重构。特别是给 `interactiveProxy`、splash 显示/移除和首批 await 阶段取得数据；没有这些，无法区分“splash 固定等待”“renderer 等待配置”“DB/存储慢”和“懒路由慢”。
2. **修正测量语义且保留兼容日志**：在真正 show/maximize/splash close 之后重新计算时间；hidden 不写误导性的“后台就绪/预算”；将 `STARTUP_BUDGET_MS` 明确标注为诊断告警，不作为验收阈值。测量字段不进入生产默认路径。
3. **优先处理没有理由的固定等待**：
   - normal：把“等待 renderer interactiveProxy 或显式失败/超时兜底”作为关闭 splash/决定显示的候选条件；1500 ms 下限是否有产品依据需要评审和 A/B 式对比，不应直接保留或直接删除。
   - hidden：完全跳过 splash 相关等待和日志分支，使用 renderer 标记作为后台就绪信号。
   - 不删除 Linux Wayland 的两帧/最大化顺序保护；只增加 race 结果观测和失败兜底。60 ms 固定等待单独测量依据。
4. **评估更早创建 splash**：当前 splash 在全部主要 await 之后才创建。若能在 `whenReady` + storage 后、配置读取前创建，需要解决主题来源（不能用尚未加载的配置主题）和图标/资源路径；可以先按系统主题/默认窗口背景展示，配置加载后再决定是否更新/保持。不要通过先读配置来“提前 splash”从而矛盾地依赖配置。
5. **把非必要工作移出窗口创建前的 await 链**，优先考虑：
   - `applyRetentionPolicy` 与 `initClipboardHistory` 的后置（必须保留 retention → clipboard 顺序，并给依赖剪贴板数据的 UI 明确 data-ready 状态）；
   - `applyNetworkConfig` 与窗口加载的重叠（但 renderer 第一次可能发起网络请求前必须完成代理设置；要有门控/时序测试）；
   - 调度器/自动备份/FTS/MCP/CLI/MCP Server 的首屏后调度或低优先级排队。
   - 不先动硬依赖：配置/密钥顺序、托管配置应用、IPC 先于 renderer `getConfig`、保留策略先于剪贴板。
6. **只在基线证明值得时并行化**：logger、managed profile、crypto 的初始化可以评审并行，但要 join 后才能进入 `loadConfig`，并保留日志顺序和错误降级；这类共享初始化通常不是最大的窗口前阶段，优先级低于 splash/renderer 显示信号和后台去争用。
7. **评估 renderer 侧的启动成本**：初始 `getConfig` 往返及回包大小、`App.vue` 挂载后第二次 `getConfig`（`App.vue:172-191`）、懒路由首视图 chunk 与首帧。若测量显示占比显著，可评估把首次配置结果复用到根组件或预取首路由；这些属于启动行为变更，需要测试与 BUNDLE-01 协调，不要与本任务混做。

### 9.2 START-02 必须保持的不变量

- 配置/密钥解密与迁移顺序；托管配置在配置生效前完成；配置加载失败仍走用户可见的错误并退出。
- 保留策略先于剪贴板历史；数据库打开/迁移失败、剪贴板读取失败和后台服务失败的现有可容忍级别不被静默改变。
- IPC 先于 renderer 第一次配置调用；隐藏模式不抢焦点、不显示窗口，托盘/菜单仍可唤起。
- Linux Wayland show→首帧→maximize 的顺序；splash 最终一定关闭；主窗口加载/创建失败有可观察、可退出的路径。
- 退出清理（before-quit）与设置窗口关闭握手不因延后初始化被绕过。

### 9.3 明确不建议在本轮做

- 本任务（START-01）不修改任何生产代码、测试、`package.json`、AGENTS、README 或执行计划文档；不新增依赖，不运行构建或 Prettier，不启动 Electron，不触碰 5173 开发实例和数据库容器。
- START-02 不应进行无测量的“大并行化”；不把 `loadConfig` 延后到窗口之后而不解决 IPC 首次请求；不把托管配置和明文配置并行到丢失托管覆盖；不把 RET/CLIP 的无序并发当作 speed-up。
- 不为了让首屏更快而删除失败隔离、Wayland 显示保护、安全导航加固或错误提示；不完全依赖 `ready-to-show`/`did-finish-load` 作为可交互标准。
- 不把 splash 固定等待简单改成另一个魔法常数；不通过延长/缩短 1500ms 或 Linux 60ms/800ms 来掩盖其他阶段。新增超时必须有可观测的失败结果，不能静默继续。
- 不默认启用启动遥测、不把配置或用户内容写入性能文件；不为首批基线新增生产 IPC 契约；不在首个基线前设定或承诺 p95 目标。分块/打包优化留给 BUNDLE 系列，IPC 热点优化留给 IPC-PERF 系列。

## 10. 待完成事项（为下一轮基线）

- [ ] 按第 7、8 节完成 START-01 trace 的评审和实现范围确认；先验证 recorder 本身开销可忽略。
- [ ] 固定构建标识、夹具、平台和显示环境，采集 normal 与 hidden 各 ≥20（建议 30）个独立冷启动样本，并附 warm profile 对照。
- [ ] 在报告中补充分位数、原始样本、失败表和瓶颈归因，再据此决定 START-02 的具体改动顺序。
- [ ] 至少覆盖三种夹具：已初始化固定夹具、首次启动、带迁移或 `.bak` 恢复的夹具；不把它们混成一个分位数。
- [ ] 采集前确认不接触开发实例/真实数据库；每样本独立 XDG、缓存、TMPDIR 和备份/输出目录。

## 11. 静态审计代码索引

关键入口与依赖：

- 主入口与顺序：`src/main/index.ts:33`（storage）、`:102-175`（whenReady 回调）、`:119`（隐藏模式判断）、`:146`（IPC）、`:148-165`（保留、剪贴板、后台与服务）、`:167-172`（窗口/菜单/托盘/更新/自启）。
- 存储布局：`src/main/utils/storageLayout.ts:166-257`；路径解析：`src/main/utils/appPaths.ts:13-52`。
- logger：`src/main/utils/logger.ts:10-37`。
- 托管配置：`src/main/services/managedProfile.ts:199-213`。
- 配置：`src/main/services/config/config.ts:667`（normalize）、`:825-871`（loadConfig）、`:874-922`（save 与 validate）；密钥：`src/main/utils/crypto.ts:30-60`。
- 网络：`src/main/services/network/network.ts:70-82`。
- IPC：`src/main/ipc/index.ts:33-43`、`src/main/ipc/moduleRuntime.ts:67-76`。
- 保留策略：`src/main/services/retention.ts:44-105`。
- SQLite 打开：`src/main/services/sqlite/index.ts:31-47`、`src/main/services/sqlite/client.ts:80-112`。
- 剪贴板：`src/main/services/clipboard/clipboard.ts:458-492`。
- 后台：`src/main/services/database/backupScheduler.ts:148-157`、`src/main/services/automation/scheduledTasks.ts:279-288`、`src/main/services/automation/index.ts:295-299`、`src/main/services/appBackup.ts:496-509`、`src/main/services/sqlite/chatRepository.ts:337-370`。
- MCP/CLI/Server：`src/main/services/extensions/mcp/index.ts:10-13`、`src/main/services/extensions/mcp/manager.ts:19-50`、`src/main/services/servers/cliServer.ts:589-636`、`src/main/services/servers/mcpServer.ts:657-722`。
- 窗口/splash/显示等待：`src/main/windows/index.ts:24-25`、`:128-185`、`:187-272`、`:440-447`。
- preload：`src/preload/index.ts:19-39`。
- renderer 入口/挂载：`src/renderer/src/main.ts:22-37`、`src/renderer/src/stores/config.ts:14-25`、`src/renderer/src/App.vue:150-191`、`src/renderer/src/router/routes.ts:10-28`。
- 现有后台服务测量/计时：`src/main/windows/index.ts:24-25, 165-170, 215-266`、`src/main/ipc/metrics.ts` 与 `NTB_IPC_METRICS_FILE`。

---

**本次实际动作**：仅在 `docs/engineering-baselines/startup-initialization-dag.md` 新增本报告；未 commit，未修改其他文件，未构建或启动 Electron，未使用 5173 开发实例或数据库容器。
