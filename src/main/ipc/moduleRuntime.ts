import { ipcMain } from 'electron'
import { log } from '../utils'
import { isTrustedSenderFrame } from './trust'
import { listMainToolModules } from '../toolModules'
import type { MainToolModule, ToolModuleIpcHandle } from '../toolModules/types'
import { getIpcMetrics, measurePayloadBytes, measurePayloadListBytes, type IpcMetrics } from './metrics'

type ModuleState = {
  enabled: boolean
  channels: string[]
}

let activeIpc: any = null
const moduleStates = new Map<string, ModuleState>()

export function createIpcHandle(
  ipc: any,
  onChannel?: (_channel: string) => void,
  metrics: IpcMetrics | null = getIpcMetrics()
): ToolModuleIpcHandle {
  return (channel, handler) => {
    onChannel?.(channel)
    ipc.handle(channel, async (event, ...args) => {
      if (!isTrustedSenderFrame(event?.senderFrame)) {
        log.warn(`已拒绝不受信任来源的 IPC 调用 [${channel}]`)
        return { __ipc: true, ok: false, error: 'IPC sender is not trusted' }
      }

      const requestBytes = metrics ? measurePayloadListBytes(args) : 0
      const cpuStartedAt = metrics ? process.cpuUsage() : null
      const startedAt = metrics ? process.hrtime.bigint() : 0n
      try {
        const data = await handler(event, ...args)
        if (metrics && cpuStartedAt) {
          const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
          const cpuUsage = process.cpuUsage(cpuStartedAt)
          metrics.record(channel, {
            durationMs,
            requestBytes,
            responseBytes: measurePayloadBytes(data),
            error: false,
            cpuUserUs: cpuUsage.user,
            cpuSystemUs: cpuUsage.system
          })
        }
        return { __ipc: true, ok: true, data }
      } catch (error) {
        if (metrics && cpuStartedAt) {
          const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
          const cpuUsage = process.cpuUsage(cpuStartedAt)
          metrics.record(channel, {
            durationMs,
            requestBytes,
            responseBytes: 0,
            error: true,
            cpuUserUs: cpuUsage.user,
            cpuSystemUs: cpuUsage.system
          })
        }
        log.error(`IPC 处理失败 [${channel}]:`, error)
        return { __ipc: true, ok: false, error: error?.message || String(error) }
      }
    })
  }
}

function registerModule(ipc: any, module: MainToolModule) {
  const channels: string[] = []
  const handle = createIpcHandle(ipc, (channel) => channels.push(channel))
  module.registerIpc?.(handle)
  moduleStates.set(module.id, { enabled: true, channels })
}

export function setupModuleRuntime(ipc: any, disabledModules: readonly string[] = []) {
  activeIpc = ipc
  moduleStates.clear()
  const disabled = new Set(Array.isArray(disabledModules) ? disabledModules : [])
  for (const module of listMainToolModules()) {
    if (disabled.has(module.id)) {
      moduleStates.set(module.id, { enabled: false, channels: [] })
      continue
    }
    registerModule(ipc, module)
  }
}

export function applyModuleStates(disabledModules: readonly string[] = [], ipc: any = activeIpc || ipcMain) {
  if (!activeIpc || activeIpc !== ipc) {
    setupModuleRuntime(ipc, disabledModules)
    return
  }
  const disabled = new Set(Array.isArray(disabledModules) ? disabledModules : [])
  for (const module of listMainToolModules()) {
    const state = moduleStates.get(module.id)
    const shouldEnable = !disabled.has(module.id)
    if (state?.enabled === shouldEnable) continue
    if (shouldEnable) {
      registerModule(ipc, module)
      continue
    }
    for (const channel of state?.channels || []) ipc.removeHandler?.(channel)
    moduleStates.set(module.id, { enabled: false, channels: [] })
  }
}
