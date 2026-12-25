import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  lookupDns: vi.fn(),
  probePort: vi.fn(),
  checkHeaders: vi.fn()
}))

vi.mock('../../../services/systemTools', () => ({
  lookupDns: mocks.lookupDns,
  probePort: mocks.probePort,
  checkHeaders: mocks.checkHeaders
}))

const { default: handler } = await import('./handler')

beforeEach(() => {
  mocks.lookupDns.mockReset()
  mocks.probePort.mockReset()
  mocks.checkHeaders.mockReset()
})

describe('network-diagnostics skill handler', () => {
  it('queries DNS records with publicOnly and formats output', async () => {
    mocks.lookupDns.mockResolvedValue({
      success: true,
      host: 'example.com',
      type: 'MX',
      duration: 12,
      truncated: false,
      records: [{ value: 'mail.example.com', ttl: 300, priority: 10 }]
    })
    const result = await handler({ action: 'dns', host: 'example.com', type: 'MX' })
    expect(mocks.lookupDns).toHaveBeenCalledWith({ host: 'example.com', type: 'MX' }, { publicOnly: true })
    expect(result.success).toBe(true)
    expect(result.content).toContain('mail.example.com')
    expect(result.content).toContain('优先级 10')
    expect(result.metadata).toMatchObject({ action: 'dns', host: 'example.com' })
  })

  it('returns localized DNS errors and rejects unknown actions', async () => {
    mocks.lookupDns.mockResolvedValue({
      success: false,
      host: 'localhost',
      type: 'A',
      duration: 1,
      error: 'blocked-target'
    })
    const blocked = await handler({ action: 'dns', host: 'localhost' })
    expect(blocked).toMatchObject({ success: false })
    expect(blocked.error).toContain('本地或内网')

    const unknown = await handler({ action: 'trace' })
    expect(unknown.success).toBe(false)
    expect(unknown.error).toContain('不支持')
  })

  it('reports reachable and unreachable port probes', async () => {
    mocks.probePort.mockResolvedValueOnce({
      success: true,
      host: 'example.com',
      port: 443,
      reachable: true,
      address: '93.184.216.34',
      latencyMs: 23,
      error: ''
    })
    const reachable = await handler({ action: 'port', host: 'example.com', port: 443, timeout_ms: 3000 })
    expect(mocks.probePort).toHaveBeenCalledWith(
      { host: 'example.com', port: 443, timeoutMs: 3000 },
      { publicOnly: true }
    )
    expect(reachable.success).toBe(true)
    expect(reachable.content).toContain('端口可达')
    expect(reachable.content).toContain('93.184.216.34')

    mocks.probePort.mockResolvedValueOnce({
      success: true,
      host: 'example.com',
      port: 443,
      reachable: false,
      address: '',
      latencyMs: 1000,
      error: 'timeout'
    })
    const unreachable = await handler({ action: 'port', host: 'example.com', port: 443 })
    expect(unreachable.success).toBe(true)
    expect(unreachable.content).toContain('端口不可达')
    expect(unreachable.content).toContain('连接超时')

    mocks.probePort.mockResolvedValueOnce({ success: false, error: 'blocked-target', host: '', port: null })
    const failed = await handler({ action: 'port', host: '127.0.0.1', port: 443 })
    expect(failed.success).toBe(false)
    expect(failed.error).toContain('本地或内网')
  })

  it('summarizes response headers and security header coverage', async () => {
    mocks.checkHeaders.mockResolvedValue({
      success: true,
      url: 'https://example.com/',
      status: 200,
      statusText: 'OK',
      redirected: false,
      redirects: 0,
      duration: 45,
      headers: [
        { name: 'content-type', value: 'text/html' },
        { name: 'strict-transport-security', value: 'max-age=63072000' },
        { name: 'x-frame-options', value: 'DENY' }
      ],
      headersTruncated: false
    })
    const result = await handler({ action: 'headers', url: 'https://example.com/' })
    expect(mocks.checkHeaders).toHaveBeenCalledWith(
      { url: 'https://example.com/', method: 'HEAD', timeoutMs: undefined },
      { publicOnly: true }
    )
    expect(result.success).toBe(true)
    expect(result.content).toContain('HTTP 200 OK')
    expect(result.content).toContain('strict-transport-security')
    expect(result.metadata.securityHeaders.present).toEqual(
      expect.arrayContaining(['strict-transport-security', 'x-frame-options'])
    )
    expect(result.metadata.securityHeaders.missing).toContain('content-security-policy')
  })
})
