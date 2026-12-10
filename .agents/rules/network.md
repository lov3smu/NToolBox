# 网络与外部请求

- 业务代码的所有外部 HTTP 请求必须使用 `src/main/services/network/` 的 `netFetch` / `createRequest`，确保代理与镜像源生效；禁止直接调用 `fetch`。网络层优先使用配置的 Electron session，缺失时回退全局 `fetch`
- 代理模式为 `system | direct | manual`（HTTP / SOCKS5 + 绕过列表），镜像源覆盖 ClawHub、MCP registry 与更新源；schema 与默认值在 `src/shared/network.ts`，由 `applyNetworkConfig()` 应用到 Electron session（启动与每次配置保存后）
- MCP 等子进程通过 `getNetworkEnv()` 注入代理环境变量
- 第三方来源（ClawHub、官方 MCP registry 等）经 `extensions/clawhub.ts` / `extensions/mcpRegistry.ts` 访问，均走上述网络层
- 渲染层唯一的网络出口是 `src/renderer/src/api/client.ts`（HTTP 请求门面），不得绕过
