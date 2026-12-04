import { describe, expect, it } from 'vitest'
import {
  maskConfigForRenderer,
  maskProxyUrl,
  proxyUrlHasCredentials,
  restoreMaskedProxyUrl,
  SECRET_MASK
} from '../src/shared/secrets.js'

describe('proxy credential masking', () => {
  it('detects proxy URLs with userinfo', () => {
    expect(proxyUrlHasCredentials('http://user:secret@proxy.example.com:7890')).toBe(true)
    expect(proxyUrlHasCredentials('socks5://user@proxy.example.com:1080')).toBe(true)
    expect(proxyUrlHasCredentials('http://proxy.example.com:7890')).toBe(false)
    expect(proxyUrlHasCredentials('not a url')).toBe(false)
  })

  it('masks only the password and keeps the address readable', () => {
    const masked = maskProxyUrl('http://user:secret@proxy.example.com:7890')
    expect(masked).toContain('user')
    expect(masked).toContain('proxy.example.com')
    expect(masked).toContain(SECRET_MASK)
    expect(masked).not.toContain('secret')
  })

  it('masks a username-only proxy URL', () => {
    const masked = maskProxyUrl('socks5://user@proxy.example.com:1080')
    expect(masked).toContain(SECRET_MASK)
    expect(masked).not.toContain('user@')
  })

  it('restores masked credentials from the stored URL', () => {
    const stored = 'http://user:secret@proxy.example.com:7890'
    const incoming = 'http://user:********@proxy.example.com:7890/'
    const restored = restoreMaskedProxyUrl(incoming, stored)
    expect(restored).toContain('user:secret@')
  })

  it('clears masked credentials when nothing is stored', () => {
    const restored = restoreMaskedProxyUrl('http://user:********@proxy.example.com:7890/', '')
    expect(restored).not.toContain(SECRET_MASK)
    expect(restored).not.toContain('user:')
  })

  it('does not reuse stored credentials for a different proxy target', () => {
    const restored = restoreMaskedProxyUrl(
      'http://user:********@evil.example.com:7890/',
      'http://user:secret@proxy.example.com:7890'
    )
    expect(restored).not.toContain('secret')
    expect(restored).not.toContain(SECRET_MASK)
  })

  it('leaves untouched URLs and unrelated masks alone', () => {
    expect(restoreMaskedProxyUrl('http://proxy.example.com:7890', 'http://other:secret@x')).toBe(
      'http://proxy.example.com:7890'
    )
    expect(restoreMaskedProxyUrl('http://user:secret@proxy.example.com:7890', '')).toBe(
      'http://user:secret@proxy.example.com:7890'
    )
  })

  it('masks proxy credentials in configs sent to the renderer', () => {
    const config = { network: { proxy: { mode: 'manual', url: 'http://user:secret@proxy:8080', bypass: '<local>' } } }
    const masked = maskConfigForRenderer(config)
    expect(masked.network.proxy.url).toContain(SECRET_MASK)
    expect(masked.network.proxy.url).not.toContain('secret')
    expect(config.network.proxy.url).toContain('secret')
  })
})
