import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let configDir = ''

const net = vi.hoisted(() => ({ netFetch: vi.fn() }))

vi.mock('../src/main/services/network.js', () => ({ netFetch: net.netFetch }))

vi.mock('../src/main/utils/path', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, getConfigPath: () => path.join(configDir, 'config.json') }
})

vi.mock('../src/main/utils/index.js', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

import {
  MANAGED_PROFILE_TYPE,
  MANAGED_PROFILE_VERSION,
  applyManagedSettings,
  buildManagedProfileSignaturePayload,
  deleteValueAtPath,
  getValueAtPath,
  parseManagedProfile,
  setValueAtPath
} from '../src/shared/managedProfile'
import {
  fetchManagedProfilePreview,
  fetchManagedProfileText,
  getManagedProfileInfo,
  getManagedSettings,
  initManagedProfile,
  isAllowedManagedSourceUrl,
  readManagedProfileFilePreview,
  removeManagedProfileFile,
  writeManagedProfileFile
} from '../src/main/services/managedProfile'

function createProfile(overrides = {}) {
  return {
    type: MANAGED_PROFILE_TYPE,
    version: MANAGED_PROFILE_VERSION,
    name: '研发部标准配置',
    owner: '平台组',
    updated_at: '2026-11-27T00:00:00.000Z',
    settings: {
      ai: {
        provider: 'zhipu',
        keys: { zhipu: 'sk-should-not-leak' },
        agent: { tool_policy: 'high-risk', max_iterations: 6 }
      },
      database: { safe_mode: false, connections: [{ password: 'db-secret' }] },
      unsupported: { foo: 1 }
    },
    ...overrides
  }
}

function installPublicKey() {
  const pair = crypto.generateKeyPairSync('ed25519')
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' })
  fs.writeFileSync(path.join(configDir, 'managed-profile.pub'), publicKey)
  return pair.privateKey
}

function signProfile(privateKey, profile) {
  const parsed = parseManagedProfile(profile)
  expect(parsed.ok).toBe(true)
  const payload = buildManagedProfileSignaturePayload(parsed.profile)
  return {
    algorithm: 'ed25519',
    value: crypto.sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64')
  }
}

function parsedProfileForWrite(raw) {
  const parsed = parseManagedProfile(raw)
  expect(parsed.ok).toBe(true)
  return {
    name: parsed.profile.name,
    owner: parsed.profile.owner,
    description: parsed.profile.description,
    updated_at: parsed.profile.updatedAt,
    settings: parsed.profile.settings,
    signature: parsed.profile.signature
  }
}

describe('parseManagedProfile', () => {
  it('extracts only allowlisted settings and drops secrets', () => {
    const result = parseManagedProfile(JSON.stringify(createProfile()))
    expect(result.ok).toBe(true)
    const { profile } = result
    expect(profile.name).toBe('研发部标准配置')
    expect(profile.owner).toBe('平台组')
    expect(profile.paths).toEqual(['ai.provider', 'ai.agent', 'database.safe_mode'])
    expect(profile.settings.ai).toEqual({ provider: 'zhipu', agent: { tool_policy: 'high-risk', max_iterations: 6 } })
    expect(profile.settings.database).toEqual({ safe_mode: false })
    expect(profile.settings.unsupported).toBeUndefined()
    expect(JSON.stringify(profile.settings)).not.toContain('secret')
  })

  it('defaults the profile name and truncates metadata', () => {
    const payload = createProfile({ name: '   ', owner: 'x'.repeat(200), description: 'y'.repeat(600) })
    const result = parseManagedProfile(payload)
    expect(result.profile.name).toBe('团队托管配置')
    expect(result.profile.owner).toHaveLength(80)
    expect(result.profile.description).toHaveLength(500)
  })

  it('rejects malformed payloads', () => {
    expect(parseManagedProfile('{')).toEqual({ ok: false, code: 'format' })
    expect(parseManagedProfile({})).toEqual({ ok: false, code: 'type' })
    expect(parseManagedProfile(createProfile({ type: 'other' }))).toEqual({ ok: false, code: 'type' })
    expect(parseManagedProfile(createProfile({ version: 99 }))).toEqual({ ok: false, code: 'version' })
    expect(parseManagedProfile({ type: MANAGED_PROFILE_TYPE, version: 1 })).toEqual({
      ok: false,
      code: 'settings'
    })
    expect(
      parseManagedProfile({ type: MANAGED_PROFILE_TYPE, version: 1, settings: { ai: { temperature: 0.5 } } })
    ).toEqual({ ok: false, code: 'empty' })
  })

  it('normalizes an optional Ed25519 signature', () => {
    const result = parseManagedProfile(
      createProfile({ signature: { algorithm: 'Ed25519', key_id: ' team-a ', value: 'c2lnbmF0dXJl' } })
    )
    expect(result.ok).toBe(true)
    expect(result.profile.signature).toEqual({ algorithm: 'ed25519', keyId: 'team-a', value: 'c2lnbmF0dXJl' })
    expect(parseManagedProfile(createProfile({ signature: 'c2lnbmF0dXJl' })).profile.signature).toEqual({
      algorithm: 'ed25519',
      keyId: '',
      value: 'c2lnbmF0dXJl'
    })
    expect(parseManagedProfile(createProfile()).profile.signature).toBeNull()
  })

  it('rejects malformed or unsupported signatures', () => {
    for (const signature of [{ algorithm: 'rsa', value: 'x' }, { value: '' }, '', 42]) {
      expect(parseManagedProfile(createProfile({ signature }))).toEqual({ ok: false, code: 'signature' })
    }
  })
})

describe('applyManagedSettings', () => {
  it('overrides managed paths and keeps local values elsewhere', () => {
    const config = {
      ai: {
        provider: 'bailian',
        keys: { bailian: 'sk-local' },
        agent: { tool_policy: 'all', max_iterations: 10, max_plan_steps: 8 },
        temperature: 0.7
      },
      database: { safe_mode: true, page_size: 50 }
    }
    const parsed = parseManagedProfile(createProfile())
    applyManagedSettings(config, parsed.profile.settings)
    expect(config.ai.provider).toBe('zhipu')
    expect(config.ai.keys.bailian).toBe('sk-local')
    expect(config.ai.agent).toEqual({ tool_policy: 'high-risk', max_iterations: 6 })
    expect(config.ai.temperature).toBe(0.7)
    expect(config.database.safe_mode).toBe(false)
    expect(config.database.page_size).toBe(50)
  })

  it('ignores an empty managed payload', () => {
    const config = { ai: { provider: 'bailian' } }
    applyManagedSettings(config, null)
    expect(config.ai.provider).toBe('bailian')
  })
})

describe('managed profile path helpers', () => {
  it('reads and writes nested paths', () => {
    const target = {}
    setValueAtPath(target, 'ai.agent.tool_policy', 'high-risk')
    expect(getValueAtPath(target, 'ai.agent.tool_policy')).toBe('high-risk')
    expect(getValueAtPath(target, 'ai.missing.value')).toBeUndefined()
  })

  it('deletes nested paths and prunes empty parents', () => {
    const target = { ai: { provider: 'zhipu' }, database: { safe_mode: false, page_size: 50 } }
    deleteValueAtPath(target, 'database.safe_mode')
    expect(target.database).toEqual({ page_size: 50 })
    deleteValueAtPath(target, 'database.page_size')
    expect(target.database).toBeUndefined()
    expect(target.ai.provider).toBe('zhipu')
  })
})

describe('managed profile service', () => {
  beforeEach(async () => {
    configDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ntb-managed-profile-'))
    await removeManagedProfileFile()
  })

  afterEach(async () => {
    await fs.promises.rm(configDir, { recursive: true, force: true })
  })

  it('persists an active profile and clears it again', async () => {
    expect(await initManagedProfile()).toBeNull()
    expect(getManagedSettings()).toBeNull()
    expect(getManagedProfileInfo().active).toBe(false)

    const written = await writeManagedProfileFile({
      name: '研发部标准配置',
      owner: '平台组',
      updated_at: '2026-11-27T00:00:00.000Z',
      applied_at: '2026-11-27T01:00:00.000Z',
      source: { kind: 'url', value: 'https://example.com/profile.json' },
      settings: { ai: { provider: 'zhipu' }, database: { safe_mode: false } },
      restore: { ai: { provider: 'bailian' } }
    })
    expect(written.success).toBe(true)
    expect(written.info.active).toBe(true)
    expect(written.info.paths).toEqual(['ai.provider', 'database.safe_mode'])
    expect(written.info.source).toEqual({ kind: 'url', value: 'https://example.com/profile.json' })
    expect(written.info.signature).toBe('missing')
    expect(getManagedSettings()).toEqual({ ai: { provider: 'zhipu' }, database: { safe_mode: false } })

    const filePath = path.join(configDir, 'managed-profile.json')
    const stored = JSON.parse(await fs.promises.readFile(filePath, 'utf8'))
    expect(stored.type).toBe(MANAGED_PROFILE_TYPE)
    expect(stored.restore).toEqual({ ai: { provider: 'bailian' } })

    const preview = await readManagedProfileFilePreview(filePath)
    expect(preview.success).toBe(true)
    expect(preview.profile.paths).toEqual(['ai.provider', 'database.safe_mode'])

    await removeManagedProfileFile()
    expect(getManagedSettings()).toBeNull()
    expect(getManagedProfileInfo().active).toBe(false)
    await expect(fs.promises.stat(filePath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a profile without supported settings', async () => {
    const result: any = await writeManagedProfileFile({ settings: { ai: { temperature: 0.2 } } })
    expect(result).toEqual({ success: false, code: 'empty' })
    expect(getManagedProfileInfo().active).toBe(false)
  })

  it('accepts a correctly signed profile and re-verifies it after reload', async () => {
    const privateKey = installPublicKey()
    const raw = createProfile()
    raw.signature = signProfile(privateKey, raw)

    const written = await writeManagedProfileFile(parsedProfileForWrite(raw))
    expect(written.success).toBe(true)
    expect(written.info.signature).toBe('verified')

    const reloaded = await initManagedProfile()
    expect(reloaded.active).toBe(true)
    expect(reloaded.signature).toBe('verified')
    expect(getManagedSettings()).toEqual({
      ai: { provider: 'zhipu', agent: { tool_policy: 'high-risk', max_iterations: 6 } },
      database: { safe_mode: false }
    })
  })

  it('rejects a tampered signed profile', async () => {
    const privateKey = installPublicKey()
    const raw = createProfile()
    raw.signature = signProfile(privateKey, raw)
    const stored = parsedProfileForWrite(raw)
    stored.settings.ai.provider = 'bailian'

    const written = await writeManagedProfileFile(stored)
    expect(written).toEqual({ success: false, code: 'signature' })
    expect(getManagedProfileInfo().active).toBe(false)
  })

  it('rejects a signed profile when no trusted public key is configured', async () => {
    const privateKey = crypto.generateKeyPairSync('ed25519').privateKey
    const raw = createProfile()
    raw.signature = signProfile(privateKey, raw)

    const written = await writeManagedProfileFile(parsedProfileForWrite(raw))
    expect(written).toEqual({ success: false, code: 'signature-key' })
    expect(getManagedProfileInfo().active).toBe(false)
  })
})

describe('managed profile remote fetch', () => {
  const httpResponse = (body, { status = 200, url = 'https://example.com/profile.json', headers = {} } = {}) => ({
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get: (name) => headers[name] ?? null },
    text: async () => body
  })

  beforeEach(async () => {
    configDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ntb-managed-profile-remote-'))
    await removeManagedProfileFile()
    net.netFetch.mockReset()
  })

  afterEach(async () => {
    await fs.promises.rm(configDir, { recursive: true, force: true })
  })

  it('only allows https sources and loopback http', () => {
    expect(isAllowedManagedSourceUrl('https://example.com/profile.json')).toBe(true)
    expect(isAllowedManagedSourceUrl('http://example.com/profile.json')).toBe(false)
    expect(isAllowedManagedSourceUrl('http://localhost:8080/profile.json')).toBe(true)
    expect(isAllowedManagedSourceUrl('http://127.0.0.1/profile.json')).toBe(true)
    expect(isAllowedManagedSourceUrl('file:///etc/passwd')).toBe(false)
  })

  it('rejects insecure redirects before following them', async () => {
    net.netFetch.mockResolvedValueOnce(
      httpResponse('', { status: 302, headers: { location: 'http://evil.example/profile.json' } })
    )
    const result: any = await fetchManagedProfileText('https://example.com/profile.json')
    expect(result).toEqual({ success: false, code: 'url' })
    expect(net.netFetch).toHaveBeenCalledTimes(1)
    expect(net.netFetch.mock.calls[0][1].redirect).toBe('manual')
  })

  it('follows validated https redirects', async () => {
    net.netFetch
      .mockResolvedValueOnce(httpResponse('', { status: 302, headers: { location: '/other.json' } }))
      .mockResolvedValueOnce(httpResponse('{"a":1}', { url: 'https://example.com/other.json' }))

    const result: any = await fetchManagedProfileText('https://example.com/profile.json')
    expect(result).toEqual({ success: true, text: '{"a":1}' })
  })

  it('verifies an Ed25519 signature before returning a remote preview', async () => {
    const privateKey = installPublicKey()
    const raw = createProfile()
    raw.signature = signProfile(privateKey, raw)
    net.netFetch.mockResolvedValueOnce(httpResponse(JSON.stringify(raw)))

    const preview = await fetchManagedProfilePreview('https://example.com/profile.json')
    expect(preview.success).toBe(true)
    expect(preview.signature).toBe('verified')

    raw.name = '被篡改的名称'
    net.netFetch.mockResolvedValueOnce(httpResponse(JSON.stringify(raw)))
    const tampered = await fetchManagedProfilePreview('https://example.com/profile.json')
    expect(tampered).toEqual({ success: false, code: 'signature' })
  })
})
