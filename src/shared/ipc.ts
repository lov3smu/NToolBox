import { aggregateIpcDomains } from './ipc/core.js'
import { IPC_ORDER } from './ipc/compatOrder.js'
import { ipcDomains } from './ipc/domains.js'

const contract = aggregateIpcDomains(ipcDomains, IPC_ORDER)

export const IPC_CHANNELS = contract.IPC_CHANNELS
export const IPC_METHODS = contract.IPC_METHODS
export const IPC_EVENTS = contract.IPC_EVENTS
export const IPC_LISTENERS = contract.IPC_LISTENERS
