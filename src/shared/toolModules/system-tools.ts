import type { ToolModuleManifest } from './types.js'

export const systemToolsModule: ToolModuleManifest = {
  id: 'system-tools',
  path: '/system-tools',
  routeName: 'SystemTools',
  name: '系统工具',
  description: '监听端口、进程占用、SSL 证书、DNS 查询、远程端口探测与请求头检查',
  keywords: '系统 system 端口 port 进程 process ssl 证书 certificate 诊断 网络 dns 域名 解析 探测 请求头 header',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="4" width="18" height="7" rx="2"/>\n      <rect x="3" y="13" width="18" height="7" rx="2"/>\n      <path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'dns-lookup',
      order: 41,
      title: 'DNS 查询',
      description: '查询域名 A/AAAA/CNAME/MX/NS/TXT/PTR/SRV 记录、TTL 与耗时',
      group: 'system',
      risk: 'read',
      surfaces: {
        page: { path: '/system-tools' },
        skill: { name: 'network-diagnostics', action: 'dns' },
        cli: {
          command: 'dns',
          usage: 'dns <host> [--type A|AAAA|CNAME|MX|NS|TXT|PTR|SRV]'
        },
        mcp: { tool: 'ntb_network_diagnostics' }
      }
    },
    {
      id: 'port-probe',
      order: 42,
      title: '远程端口探测',
      description: 'TCP 探测远程主机端口连通性，返回解析地址、延迟与失败原因',
      group: 'system',
      risk: 'read',
      surfaces: {
        page: { path: '/system-tools' },
        skill: { name: 'network-diagnostics', action: 'port' },
        cli: {
          command: 'port-probe',
          usage: 'port-probe <host:port> [--timeout 3000]'
        },
        mcp: { tool: 'ntb_network_diagnostics' }
      }
    },
    {
      id: 'header-check',
      order: 43,
      title: 'HTTP 响应头检查',
      description: '检查 HTTP 响应状态、重定向、响应头与常见安全响应头',
      group: 'system',
      risk: 'read',
      surfaces: {
        page: { path: '/system-tools' },
        skill: { name: 'network-diagnostics', action: 'headers' },
        cli: {
          command: 'headers',
          usage: 'headers <url> [--method HEAD|GET] [--timeout 8000]'
        },
        mcp: { tool: 'ntb_network_diagnostics' }
      }
    }
  ],
  skills: ['network-diagnostics']
}
