# LIFE-02：已确认生命周期缺口修复与压力测试

> 日期：2026-12-22　｜　任务：LIFE-02　｜　审计：[LIFE-01 审计](../engineering-audits/renderer-lifecycle-audit.md)　｜　LIFE-03 未开始

## 1. 范围

针对 LIFE-01 的 GAP-01～GAP-06 修复可复现的异步挂载/卸载、拖拽、计时器和订阅清理问题，并补重复挂载/卸载压力测试；不改路由、IPC 契约、持久化历史规则或 AI 长会话驻留（LIFE-03）。

## 2. 修复

| GAP | 修复 |
| --- | --- |
| GAP-01 Terminal 会话 race | `useTerminal` 增加销毁状态与跨异步等待的代际检查；`terminalCreate` 结果在卸载、标签关闭或重新创建后才返回时立即关闭；关闭/创建路径不留下无 owner 的 PTY |
| GAP-02 异步 `onMounted` 后注册 | Clipboard、Dashboard、Chat 及 ChatView 的异步路径在卸载后不再写状态或注册监听；清理函数可重复调用；Chat 只有激活时绑定文档事件，激活切回时重新绑定 |
| GAP-03 `nextTick` 后添加 window listener | 三个弹层组件（Autocomplete/ColorPicker/DateTimePicker）用面板代际号抵消卸载或重新打开前的迟到回调；卸载/关闭使旧异步结果失效 |
| GAP-04 拖拽无卸载清理 | 5 个拖拽 composable（Chat context panel、database layout、table columns、query tab actions、result grid columns）在卸载或取消时结束拖拽并移除 document 监听、恢复 body 光标/类名 |
| GAP-05 timer/rAF 未清理 | SearchModal 查询、Chat rail、database sidebar/tab persistence、Chat message list 的延迟/帧任务在卸载时取消；数据库持久化挂起写入在卸载时冲洗 |
| GAP-06 Updates store 未退订 | `stores/updates.ts` 按 Pinia 实例保存订阅状态，卸载时调用取消订阅；允许重新进入设置后的 50 次重新订阅周期，不把全局订阅当永久状态 |

## 3. 新增测试

共新增 7 个 spec 文件 / 31 例，另有 `tests/helpers/lifecycleTracker.ts` 记录 listener/timer 的生命周期：

- `tests/rendererLifecycleStress.spec.ts`（14 例）：GAP-03 弹层 50 次开关、GAP-04 各类拖拽 50 周期、GAP-05 SearchModal/database debounce 的取消与冲刷、GAP-06 Updates Store 50 次重新订阅；
- 源文件旁新增/扩展 `useTerminal.spec.ts`（4）、`useClipboardHistory.spec.ts`（2）、`useDashboardData.spec.ts`（2）、`useChatView.spec.ts`（4）、`useChatRail.spec.ts`（3）、`useChatMessageList.spec.ts`（2），覆盖卸载后的异步返回、清理幂等、延迟任务与重复激活。

新增测试全部通过；全量最终 **331 文件 / 2219 用例**通过。原相关 16 个 spec/86 例在定向复跑中通过，`npm run test:e2e` 的隔离路由/设置/插件/业务流冒烟也通过。

## 4. 残留与边界

- 50 次重复周期目前覆盖 GAP-03/04/06 与部分 timer owner；GAP-05 的 SearchModal/database 定时器以聚焦单周期测试覆盖；AppShell、FileExplorer、Redis、Settings 的整页 50 次压力矩阵未全部补齐。
- 压力测试在 jsdom 下用受控时钟/事件追踪验证 listener/timer 配对，未在真实 Electron 窗口做 50 次路由循环内存曲线；因此本报告不声称所有页面的 listener 数在真实 UI 中都已测到基线。
- LIFE-03（Chat 长会话分页与驻留）仍未开始；本轮未删除或修改持久聊天的 retention 规则。
