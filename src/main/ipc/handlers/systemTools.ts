import { IPC_CHANNELS } from '../../../shared/ipc'
import { checkCertificate, checkHeaders, listListeningPorts, lookupDns, probePort } from '../../services/systemTools'

export function registerSystemToolsHandlers(handle) {
  handle(IPC_CHANNELS.systemPorts, async () => await listListeningPorts())
  handle(IPC_CHANNELS.systemSslCheck, async (_event, target) => await checkCertificate(target))
  handle(IPC_CHANNELS.systemDnsLookup, async (_event, target) => await lookupDns(target))
  handle(IPC_CHANNELS.systemPortProbe, async (_event, target) => await probePort(target))
  handle(IPC_CHANNELS.systemHeaderCheck, async (_event, target) => await checkHeaders(target))
}
