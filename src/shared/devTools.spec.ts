import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  buildColorPalette,
  buildCssSnippet,
  computeHash,
  decodeJwt,
  generateUuids,
  parseColorValue,
  verifyJwtHmac
} from './devTools'

function encodeSegment(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

function buildToken(header, payload, signature = 'signature') {
  return `${encodeSegment(header)}.${encodeSegment(payload)}.${signature}`
}

describe('devTools jwt', () => {
  it('decodes a JWT and reports claims metadata', () => {
    const now = 1_700_000_000_000
    const token = buildToken(
      { alg: 'HS256', typ: 'JWT' },
      { sub: 'user-1', exp: now / 1000 + 60, iat: now / 1000 - 60 }
    )
    const result = decodeJwt(token, now)
    expect(result.ok).toBe(true)
    expect(result.algorithm).toBe('HS256')
    expect(result.type).toBe('JWT')
    expect(result.payload.sub).toBe('user-1')
    expect(result.expired).toBe(false)
    expect(result.status).toBe('valid')
    expect(result.unsigned).toBe(false)
    expect(result.expiresAt).toContain('2023-11-14T22:14')
  })

  it('flags expired and not-yet-valid tokens', () => {
    const now = 1_700_000_000_000
    const expired = decodeJwt(buildToken({ alg: 'HS256' }, { exp: now / 1000 - 1 }), now)
    expect(expired.ok).toBe(true)
    expect(expired.expired).toBe(true)
    expect(expired.status).toBe('expired')
    const future = decodeJwt(buildToken({ alg: 'HS256' }, { nbf: now / 1000 + 60 }), now)
    expect(future.ok).toBe(true)
    expect(future.notYetValid).toBe(true)
    expect(future.status).toBe('not-yet-valid')
    const noExpiry = decodeJwt(buildToken({ alg: 'HS256' }, { sub: 'x' }), now)
    expect(noExpiry.expired).toBeNull()
    expect(noExpiry.status).toBe('no-expiry')
  })

  it('rejects malformed tokens', () => {
    expect(decodeJwt('')).toMatchObject({ ok: false })
    expect(decodeJwt('abc.def')).toMatchObject({ ok: false })
    expect(decodeJwt('not-base64!.abc.def')).toMatchObject({ ok: false })
    expect(decodeJwt(`${Buffer.from('not-json').toString('base64url')}.${encodeSegment({})}.sig`)).toMatchObject({
      ok: false
    })
    expect(decodeJwt(buildToken({ typ: 'JWT' }, { sub: 'x' }))).toMatchObject({ ok: false })
  })

  it('verifies HS256 signatures with a secret', async () => {
    const header = encodeSegment({ alg: 'HS256', typ: 'JWT' })
    const payload = encodeSegment({ sub: 'alice', exp: 4_000_000_000 })
    const signature = createHmac('sha256', 'top-secret').update(`${header}.${payload}`).digest('base64url')
    const token = `${header}.${payload}.${signature}`
    await expect(verifyJwtHmac(token, 'top-secret')).resolves.toMatchObject({ ok: true, valid: true })
    await expect(verifyJwtHmac(token, 'wrong-secret')).resolves.toMatchObject({ ok: true, valid: false })
    await expect(verifyJwtHmac(token, '')).resolves.toMatchObject({ ok: false })
    const rsToken = buildToken({ alg: 'RS256' }, { sub: 'x' })
    await expect(verifyJwtHmac(rsToken, 'secret')).resolves.toMatchObject({ ok: false })
  })
})

describe('devTools hash', () => {
  it('computes digest and base64 output', async () => {
    await expect(computeHash({ text: 'hello', algorithm: 'sha256' })).resolves.toMatchObject({
      ok: true,
      value: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
      algorithm: 'sha256',
      mode: 'digest'
    })
    const sha1 = await computeHash({ text: 'hello', algorithm: 'sha1' })
    expect(sha1.ok).toBe(true)
    expect(sha1.value).toBe('aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d')
    const base64 = await computeHash({ text: 'hello', algorithm: 'SHA-256', output: 'base64' })
    expect(base64.ok).toBe(true)
    expect(base64.value).toBe('LPJNul+wow4m6DsqxbninhsWHlwfp0JecwQzYpOLmCQ=')
  })

  it('computes HMAC when a secret is provided', async () => {
    const expected = createHmac('sha256', 'secret-key').update('message').digest('hex')
    const result = await computeHash({ text: 'message', algorithm: 'sha256', secret: 'secret-key' })
    expect(result).toMatchObject({ ok: true, value: expected, mode: 'hmac' })
  })

  it('validates algorithm, output and input size', async () => {
    await expect(computeHash({ text: 'x', algorithm: 'md5' })).resolves.toMatchObject({ ok: false })
    await expect(computeHash({ text: 'x', output: 'hex16' })).resolves.toMatchObject({ ok: false })
    await expect(computeHash({ text: 'x'.repeat(200001) })).resolves.toMatchObject({ ok: false })
  })
})

describe('devTools identifiers', () => {
  it('generates UUID v4 values with requested casing', () => {
    const result = generateUuids({ format: 'uuid', count: 3 })
    expect(result.ok).toBe(true)
    expect(result.values).toHaveLength(3)
    for (const value of result.values) {
      expect(value).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    }
    expect(new Set(result.values).size).toBe(3)
    const upper = generateUuids({ format: 'uuid', count: 1, uppercase: true })
    expect(upper.values[0]).toMatch(/^[0-9A-F-]+$/)
  })

  it('generates ULID values with timestamp and Crockford alphabet', () => {
    const result = generateUuids({ format: 'ulid', count: 3, now: 1_700_000_000_000 })
    expect(result.ok).toBe(true)
    expect(result.values).toHaveLength(3)
    for (const value of result.values) {
      expect(value).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/)
    }
    expect(new Set(result.values).size).toBe(3)
    expect(result.values[0].slice(0, 10)).toBe(result.values[2].slice(0, 10))
  })

  it('rejects invalid identifier requests', () => {
    expect(generateUuids({ format: 'nanoid' })).toMatchObject({ ok: false })
    expect(generateUuids({ count: 0 })).toMatchObject({ ok: false })
    expect(generateUuids({ count: 51 })).toMatchObject({ ok: false })
  })
})

describe('devTools color', () => {
  it('parses hex, rgb and hsl colors', () => {
    expect(parseColorValue('#abc')).toMatchObject({ ok: true, hex: '#aabbcc', a: 1 })
    expect(parseColorValue('#11223380').a).toBeCloseTo(0.502, 2)
    expect(parseColorValue('rgb(255, 0, 128)')).toMatchObject({ ok: true, hex: '#ff0080' })
    expect(parseColorValue('rgba(0, 0, 0, 0.5)')).toMatchObject({ ok: true, a: 0.5 })
    expect(parseColorValue('hsl(120, 100%, 50%)')).toMatchObject({ ok: true, hex: '#00ff00' })
    expect(parseColorValue('not-a-color')).toMatchObject({ ok: false })
    expect(parseColorValue('rgb(300, 0, 0)')).toMatchObject({ ok: false })
  })

  it('builds a 10-step palette', () => {
    const result = buildColorPalette('#3366ff')
    expect(result.ok).toBe(true)
    expect(result.palette.map((item) => item.step)).toEqual([50, 100, 200, 300, 400, 500, 600, 700, 800, 900])
    expect(result.palette.every((item) => /^#[0-9a-f]{6}$/.test(item.hex))).toBe(true)
    expect(buildColorPalette('bad')).toMatchObject({ ok: false })
  })
})

describe('devTools css', () => {
  it('builds gradient, shadow, glass and radius snippets', () => {
    const gradient = buildCssSnippet({ kind: 'gradient', from: '#ff0000', to: '#0000ff', angle: 90 })
    expect(gradient.ok).toBe(true)
    expect(gradient.css).toBe('background: linear-gradient(90deg, #ff0000 0%, #0000ff 100%);')
    const shadow = buildCssSnippet({
      kind: 'shadow',
      x: 0,
      y: 12,
      blur: 30,
      spread: -4,
      color: 'rgba(0, 0, 0, 0.3)',
      inset: true
    })
    expect(shadow.ok).toBe(true)
    expect(shadow.css).toBe('box-shadow: inset 0px 12px 30px -4px rgba(0, 0, 0, 0.3);')
    const glass = buildCssSnippet({ kind: 'glass', color: '#ffffff', opacity: 20, blur: 18, radius: 20 })
    expect(glass.ok).toBe(true)
    expect(glass.css).toContain('backdrop-filter: blur(18px);')
    expect(glass.css).toContain('border-radius: 20px;')
    expect(glass.style.borderRadius).toBe('20px')
    const radius = buildCssSnippet({ kind: 'radius', radius: 16 })
    expect(radius.css).toBe('border-radius: 16px;')
  })

  it('validates CSS inputs', () => {
    expect(buildCssSnippet({ kind: 'unknown' })).toMatchObject({ ok: false })
    expect(buildCssSnippet({ kind: 'gradient', from: 'bad' })).toMatchObject({ ok: false })
  })
})
