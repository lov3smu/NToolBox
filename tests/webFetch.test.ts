import { afterEach, describe, expect, it, vi } from 'vitest'

const dnsLookup = vi.hoisted(() => vi.fn())
const network = vi.hoisted(() => ({ netFetchPinned: vi.fn() }))

vi.mock('node:dns/promises', () => ({
  default: { lookup: dnsLookup }
}))

vi.mock('../src/main/services/network.js', () => ({
  netFetchPinned: network.netFetchPinned
}))

const {
  default: handler,
  isPrivateAddress,
  resolvePublicHost
} = await import('../src/main/skills/builtin/web-fetch/handler')

const PUBLIC_RECORD = { address: '93.184.216.34', family: 4 }

function htmlResponse(html, init = {}) {
  return new Response(html, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
    ...init
  })
}

afterEach(() => {
  dnsLookup.mockReset()
  dnsLookup.mockResolvedValue([PUBLIC_RECORD])
  network.netFetchPinned.mockReset()
  vi.clearAllMocks()
})

describe('web-fetch skill', () => {
  it('rejects unsupported schemes and malformed urls', async () => {
    for (const url of ['ftp://example.com/file', 'not-a-url', '']) {
      const result: any = await handler({ url })
      expect(result.success).toBe(false)
      expect(result.metadata).toEqual({ action: 'web-fetch', url })
    }
  })

  it.each([
    'http://localhost/',
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://192.168.1.10/',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.8/'
  ])('blocks local and private targets: %s', async (url) => {
    const result: any = await handler({ url })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/本地或内网/)
  })

  it('classifies IPv4-mapped, NAT64 and deprecated IPv6 ranges', () => {
    expect(isPrivateAddress('::ffff:7f00:1')).toBe(true)
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true)
    expect(isPrivateAddress('::ffff:808:808')).toBe(false)
    expect(isPrivateAddress('64:ff9b::a00:1')).toBe(true)
    expect(isPrivateAddress('fec0::1')).toBe(true)
    expect(isPrivateAddress('fe80::1')).toBe(true)
    expect(isPrivateAddress('2606:4700:4700::1111')).toBe(false)
  })

  it('rejects non-standard ports', async () => {
    const result: any = await handler({ url: 'https://example.com:8443/doc' })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/80\/443/)
  })

  it('returns the validated addresses and pins the actual request to them', async () => {
    network.netFetchPinned.mockResolvedValueOnce(
      htmlResponse(
        '<!doctype html><html><head><title>Hello &amp; World</title><style>.x{}</style></head><body><script>evil()</script><h1>Title</h1><p>Body&nbsp;text</p></body></html>'
      )
    )

    const result: any = await handler({ url: 'https://example.com/doc?a=1', max_chars: 500 })
    expect(result.success).toBe(true)
    expect(result.metadata).toMatchObject({
      action: 'web-fetch',
      url: 'https://example.com/doc?a=1',
      finalUrl: 'https://example.com/doc?a=1',
      title: 'Hello & World',
      status: 200,
      contentType: 'text/html'
    })
    expect(result.content).toContain('Body text')
    expect(result.content).not.toContain('evil()')
    expect(result.content).not.toContain('.x{}')

    expect(network.netFetchPinned).toHaveBeenCalledTimes(1)
    const [url, options] = network.netFetchPinned.mock.calls[0]
    expect(url).toBe('https://example.com/doc?a=1')
    expect(options.addresses).toEqual([PUBLIC_RECORD])
    expect(options.redirect).toBe('manual')
    expect(options.headers['accept-encoding']).toBe('identity')
  })

  it('does not resolve the hostname again after validation', async () => {
    dnsLookup.mockReset()
    dnsLookup.mockResolvedValueOnce([PUBLIC_RECORD]).mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }])
    network.netFetchPinned.mockResolvedValueOnce(htmlResponse('<html><body>ok</body></html>'))

    const result: any = await handler({ url: 'https://example.com/rebind' })
    expect(result.success).toBe(true)
    expect(dnsLookup).toHaveBeenCalledTimes(1)
    expect(network.netFetchPinned.mock.calls[0][1].addresses).toEqual([PUBLIC_RECORD])
  })

  it('rejects a hostname whose resolved address is private', async () => {
    dnsLookup.mockReset()
    dnsLookup.mockResolvedValue([{ address: '::ffff:127.0.0.1', family: 6 }])

    const result: any = await handler({ url: 'https://rebind.example/doc' })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/本地或内网/)
    expect(network.netFetchPinned).not.toHaveBeenCalled()
  })

  it('re-validates redirect targets before following', async () => {
    network.netFetchPinned.mockResolvedValueOnce(
      new Response('', {
        status: 302,
        headers: { location: 'http://127.0.0.1/internal' }
      })
    )

    const result: any = await handler({ url: 'https://example.com/redirect' })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/本地或内网/)
    expect(network.netFetchPinned).toHaveBeenCalledTimes(1)
  })

  it('resolves IP literals without DNS and returns their family', async () => {
    await expect(resolvePublicHost('93.184.216.34')).resolves.toEqual([{ address: '93.184.216.34', family: 4 }])
    await expect(resolvePublicHost('2606:4700:4700::1111')).resolves.toEqual([
      { address: '2606:4700:4700::1111', family: 6 }
    ])
    expect(dnsLookup).not.toHaveBeenCalled()
  })
})
