export type ToolModuleIpcHandler = (_event: any, ..._args: any[]) => any
export type ToolModuleIpcHandle = (_channel: string, _handler: ToolModuleIpcHandler) => void

export type MainToolModule = {
  id: string
  registerIpc?: (_handle: ToolModuleIpcHandle) => void
}
