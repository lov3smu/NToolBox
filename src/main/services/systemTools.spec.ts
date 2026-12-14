import net from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const dnsMocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  resolve4: vi.fn(),
  resolve6: vi.fn(),
  resolveCname: vi.fn(),
  resolveMx: vi.fn(),
  resolveNs: vi.fn(),
  resolveTxt: vi.fn(),
  resolvePtr: vi.fn(),
  resolveSrv: vi.fn(),
  cancel: vi.fn(),
  resolverOptions: [] as any[]
}))

const networkMocks = vi.hoisted(() => ({
  netFetch: vi.fn(),
  netFetchPinned: vi.fn()
}))

vi.mock('node:dns/promises', () => ({
  default: {
    lookup: dnsMocks.lookup,
    Resolver: class {
      constructor(options) {
        dnsMocks.resolverOptions.push(options)
      }
      resolve4(...args) {
        return dnsMocks.resolve4(...args)
      }
      resolve6(...args) {
        return dnsMocks.resolve6(...args)
      }
      resolveCname(...args) {
        return dnsMocks.resolveCname(...args)
      }
      resolveMx(...args) {
        return dnsMocks.resolveMx(...args)
      }
      resolveNs(...args) {
        return dnsMocks.resolveNs(...args)
      }
      resolveTxt(...args) {
        return dnsMocks.resolveTxt(...args)
      }
      resolvePtr(...args) {
        return dnsMocks.resolvePtr(...args)
      }
      resolveSrv(...args) {
        return dnsMocks.resolveSrv(...args)
      }
      cancel() {
        return dnsMocks.cancel()
      }
    }
  }
}))

vi.mock('./network/network', () => ({
  netFetch: networkMocks.netFetch,
  netFetchPinned: networkMocks.netFetchPinned
}))

const { checkHeaders, lookupDns, probePort } = await import('./systemTools')

const PUBLIC_RECORD = { address: '93.184.216.34', family: 4 }

beforeEach(() => {
  dnsMocks.lookup.mockReset()
  dnsMocks.lookup.mockResolvedValue([PUBLIC_RECORD])
  dnsMocks.resolve4.mockReset()
  dnsMocks.resolve6.mockReset()
  dnsMocks.resolveCname.mockReset()
  dnsMocks.resolveMx.mockReset()
  dnsMocks.resolveNs.mockReset()
  dnsMocks.resolveTxt.mockReset()
  dnsMocks.resolvePtr.mockReset()
  dnsMocks.resolveSrv.mockReset()
  dnsMocks.cancel.mockReset()
  dnsMocks.resolverOptions.length = 0
  networkMocks.netFetch.mockReset()
  networkMocks.netFetchPinned.mockReset()
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('lookupDns', () => {
  it('resolves A and MX records with timeout options and cancel cleanup', async () => {
    dnsMocks.resolve4.mockResolvedValue([{ address: '93.184.216.34', ttl: 300 }])
    const a = await lookupDns({ host: 'Example.COM', type: 'a' })
    expect(a).toMatchObject({
      success: true,
      host: 'example.com',
      type: 'A',
      truncated: false
    })
    expect(a.records).toEqual([{ value: '93.184.216.34', ttl: 300, priority: null }])
    expect(dnsMocks.resolverOptions[0]).toEqual({ timeout: 5000, tries: 1 })
    expect(dnsMocks.cancel).toHaveBeenCalledTimes(1)

    dnsMocks.resolveMx.mockResolvedValue([{ exchange: 'mail.example.com', priority: 10 }])
    const mx = await lookupDns({ host: 'example.com', type: 'MX' })
    expect(mx).toMatchObject({ success: true, type: 'MX' })
    expect(mx.records).toEqual([{ value: 'mail.example.com', ttl: null, priority: 10 }])
  })

  it('joins TXT chunks and maps resolver errors', async () => {
    dnsMocks.resolveTxt.mockResolvedValue([['v=spf1', ' ~all']])
    const txt = await lookupDns({ host: 'example.com', type: 'TXT' })
    expect(txt.records).toEqual([{ value: 'v=spf1 ~all', ttl: null, priority: null }])

    dnsMocks.resolve4.mockRejectedValueOnce({ code: 'ENOTFOUND' })
    expect(await lookupDns('missing.example')).toMatchObject({ success: false, error: 'dns-not-found' })

    dnsMocks.resolveMx.mockRejectedValueOnce({ code: 'ENODATA' })
    expect(await lookupDns({ host: 'example.com', type: 'MX' })).toMatchObject({
      success: false,
      error: 'no-records'
    })

    expect(await lookupDns('bad host')).toMatchObject({ success: false, error: 'invalid-target' })
  })

  it('rejects private targets when publicOnly is enabled', async () => {
    const localhost = await lookupDns('localhost', { publicOnly: true })
    expect(localhost).toMatchObject({ success: false, host: 'localhost', error: 'blocked-target' })

    dnsMocks.lookup.mockResolvedValue([{ address: '192.168.1.20', family: 4 }])
    const privateHost = await lookupDns('internal.example', { publicOnly: true })
    expect(privateHost).toMatchObject({ success: false, host: 'internal.example', error: 'blocked-target' })
    expect(dnsMocks.resolve4).not.toHaveBeenCalled()
  })
})

describe('probePort', () => {
  it('reports reachable and refused TCP ports', async () => {
    const server = net.createServer((socket) => socket.end())
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as net.AddressInfo
    try {
      const reachable = await probePort({ host: '127.0.0.1', port })
      expect(reachable).toMatchObject({
        success: true,
        host: '127.0.0.1',
        port,
        reachable: true,
        address: '127.0.0.1',
        error: ''
      })
      expect(reachable.latencyMs).toBeGreaterThanOrEqual(0)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
    const refused = await probePort({ host: '127.0.0.1', port, timeoutMs: 500 })
    expect(refused).toMatchObject({
      success: true,
      host: '127.0.0.1',
      port,
      reachable: false,
      error: 'connection-refused'
    })
  })

  it('validates targets and blocks private hosts when publicOnly is enabled', async () => {
    expect(await probePort({ host: '127.0.0.1', port: 0 })).toEqual({
      success: false,
      error: 'invalid-target',
      host: '',
      port: null
    })
    const blocked = await probePort({ host: '127.0.0.1', port: 443 }, { publicOnly: true })
    expect(blocked).toMatchObject({ success: false, error: 'blocked-target' })

    dnsMocks.lookup.mockResolvedValue([{ address: '10.0.0.5', family: 4 }])
    const privateHost = await probePort({ host: 'internal.example', port: 443 }, { publicOnly: true })
    expect(privateHost).toMatchObject({ success: false, error: 'blocked-target' })
  })
})

describe('checkHeaders', () => {
  it('follows redirects manually and redacts sensitive response headers', async () => {
    networkMocks.netFetch
      .mockResolvedValueOnce(new Response('', { status: 301, headers: { location: '/next' } }))
      .mockResolvedValueOnce(
        new Response('', {
          status: 200,
          statusText: 'OK',
          headers: {
            'set-cookie': 'session=secret',
            'x-frame-options': 'DENY',
            'content-type': 'text/html'
          }
        })
      )

    const result = await checkHeaders({ url: 'https://example.com/start', method: 'HEAD', timeoutMs: 3000 })
    expect(result).toMatchObject({
      success: true,
      url: 'https://example.com/next',
      status: 200,
      statusText: 'OK',
      redirected: true,
      redirects: 1
    })
    expect(result.headers).toEqual([
      { name: 'content-type', value: 'text/html' },
      { name: 'set-cookie', value: '[redacted]' },
      { name: 'x-frame-options', value: 'DENY' }
    ])
    expect(networkMocks.netFetch).toHaveBeenCalledTimes(2)
    const [url, options] = networkMocks.netFetch.mock.calls[0]
    expect(url).toBe('https://example.com/start')
    expect(options).toMatchObject({
      method: 'HEAD',
      redirect: 'manual',
      headers: {
        'user-agent': 'NToolBox Network Diagnostics',
        accept: '*/*',
        'accept-encoding': 'identity'
      }
    })
    expect(options.signal).toBeInstanceOf(AbortSignal)
  })

  it('uses pinned public addresses and re-validates redirect targets', async () => {
    networkMocks.netFetchPinned.mockResolvedValueOnce(
      new Response('', { status: 302, headers: { location: 'http://127.0.0.1/admin' } })
    )
    const result = await checkHeaders('https://example.com/redirect', { publicOnly: true })
    expect(result).toMatchObject({ success: false, error: 'blocked-target' })
    expect(networkMocks.netFetchPinned).toHaveBeenCalledTimes(1)
    expect(networkMocks.netFetchPinned.mock.calls[0][1].addresses).toEqual([PUBLIC_RECORD])

    networkMocks.netFetchPinned.mockReset()
    dnsMocks.lookup.mockResolvedValue([{ address: '172.16.0.9', family: 4 }])
    const privateTarget = await checkHeaders('https://internal.example/', { publicOnly: true })
    expect(privateTarget).toMatchObject({ success: false, error: 'blocked-target' })
    expect(networkMocks.netFetchPinned).not.toHaveBeenCalled()
  })

  it('stops after too many redirects and maps transport errors', async () => {
    networkMocks.netFetch.mockResolvedValue(new Response('', { status: 302, headers: { location: '/loop' } }))
    const looped = await checkHeaders('https://example.com/loop')
    expect(looped).toMatchObject({ success: false, error: 'too-many-redirects' })
    expect(networkMocks.netFetch).toHaveBeenCalledTimes(6)

    networkMocks.netFetch.mockReset()
    networkMocks.netFetch.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    expect(await checkHeaders('https://example.com/slow')).toMatchObject({ success: false, error: 'timeout' })

    networkMocks.netFetch.mockRejectedValueOnce(Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }))
    expect(await checkHeaders('https://missing.example/')).toMatchObject({
      success: false,
      error: 'dns-not-found'
    })

    expect(await checkHeaders('ftp://example.com')).toEqual({
      success: false,
      url: '',
      duration: 0,
      error: 'invalid-target'
    })
  })
})
