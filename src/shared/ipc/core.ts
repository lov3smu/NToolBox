export const API_UNAVAILABLE = Object.freeze({ success: false, error: 'API not available' })

export type IpcMethodDefinition = readonly [name: string, fallback: any]
export type IpcListenerDefinition = readonly [name: string, event: string]

export type IpcDomainContract = {
  channels?: Record<string, string>
  methods?: readonly IpcMethodDefinition[]
  events?: Record<string, string>
  listeners?: readonly IpcListenerDefinition[]
}

export type IpcMethodEntry = {
  name: string
  channel: string
  fallback: any
}

export type IpcListenerEntry = {
  name: string
  channel: string
}

export type IpcContract = {
  IPC_CHANNELS: Readonly<Record<string, string>>
  IPC_METHODS: readonly IpcMethodEntry[]
  IPC_EVENTS: Readonly<Record<string, string>>
  IPC_LISTENERS: readonly IpcListenerEntry[]
}

export type IpcContractOrder = {
  channels: readonly string[]
  methods: readonly string[]
  events: readonly string[]
  listeners: readonly string[]
}

export function aggregateIpcDomains(domains: readonly IpcDomainContract[], order: IpcContractOrder): IpcContract {
  const channelMap = new Map<string, string>()
  const methodMap = new Map<string, any>()
  const eventMap = new Map<string, string>()
  const listenerMap = new Map<string, string>()

  for (const domain of domains) {
    for (const [name, channel] of Object.entries(domain.channels ?? {})) channelMap.set(name, channel)
    for (const [name, fallback] of domain.methods ?? []) methodMap.set(name, fallback)
    for (const [name, channel] of Object.entries(domain.events ?? {})) eventMap.set(name, channel)
    for (const [name, event] of domain.listeners ?? []) listenerMap.set(name, event)
  }

  const channels: Record<string, string> = {}
  for (const name of order.channels) channels[name] = channelMap.get(name)
  const events: Record<string, string> = {}
  for (const name of order.events) events[name] = eventMap.get(name)

  const IPC_CHANNELS = Object.freeze(channels)
  const IPC_EVENTS = Object.freeze(events)
  const IPC_METHODS = Object.freeze(
    order.methods.map((name) => {
      const fallback = methodMap.get(name)
      return Object.freeze({
        name,
        channel: IPC_CHANNELS[name],
        fallback: fallback === API_UNAVAILABLE ? { ...API_UNAVAILABLE } : fallback
      })
    })
  )
  const IPC_LISTENERS = Object.freeze(
    order.listeners.map((name) => Object.freeze({ name, channel: IPC_EVENTS[listenerMap.get(name)] }))
  )

  return { IPC_CHANNELS, IPC_METHODS, IPC_EVENTS, IPC_LISTENERS }
}
