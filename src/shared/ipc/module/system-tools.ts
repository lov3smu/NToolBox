import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    systemPorts: 'system-ports',
    systemSslCheck: 'system-ssl-check',
    systemDnsLookup: 'system-dns-lookup',
    systemPortProbe: 'system-port-probe',
    systemHeaderCheck: 'system-header-check'
  },
  methods: [
    ['systemPorts', { success: false, items: [], error: 'API not available' }],
    ['systemSslCheck', { success: false, error: 'API not available' }],
    ['systemDnsLookup', { success: false, error: 'API not available' }],
    ['systemPortProbe', { success: false, error: 'API not available' }],
    ['systemHeaderCheck', { success: false, error: 'API not available' }]
  ]
}
