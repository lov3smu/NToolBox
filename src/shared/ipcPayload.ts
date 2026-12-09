// Renderer 的响应式状态是 Proxy，Electron IPC 的结构化克隆无法处理。
// 状态类 IPC 在跨进程前统一转为纯数据，避免 “An object could not be cloned”。
export function toIpcPayload(value) {
  if (value === undefined) return value
  return JSON.parse(JSON.stringify(value))
}
