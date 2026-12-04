import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-http-secrets-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/main/utils/crypto.js', () => ({
  isCryptoReady: () => true,
  isEncrypted: (value) => typeof value === 'string' && value.startsWith('enc:'),
  encrypt: (value) => `enc:${value}`,
  decrypt: (value) => String(value).slice(4)
}))

let storage
let repository

beforeAll(async () => {
  storage = await import('../src/main/services/sqlite/index.js')
  repository = await import('../src/main/services/sqlite/httpClientRepository.js')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

describe('HTTP environment secret storage', () => {
  it('encrypts environment variable values at rest and decrypts on load', async () => {
    await repository.saveHttpClientState({
      collections: [],
      environments: [{ id: 'env-1', name: '开发', variables: { baseUrl: 'http://localhost', token: 'plain-token' } }],
      activeEnvironmentId: 'env-1'
    })

    const db = await storage.getStorage()
    const row = await db.get('SELECT variables FROM http_environments WHERE id = ?', ['env-1'])
    const stored = JSON.parse(row.variables)
    expect(stored.baseUrl).toBe('enc:http://localhost')
    expect(stored.token).toBe('enc:plain-token')

    const loaded = await repository.loadHttpClientState()
    expect(loaded.environments[0].variables).toEqual({
      baseUrl: 'http://localhost',
      token: 'plain-token'
    })
  })

  it('keeps legacy plaintext values readable', async () => {
    const db = await storage.getStorage()
    await db.run('DELETE FROM http_environments')
    await db.run(
      'INSERT INTO http_environments (id, name, variables, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, 1, 1)',
      ['env-legacy', '旧环境', JSON.stringify({ token: 'legacy-token' })]
    )
    const loaded = await repository.loadHttpClientState()
    expect(loaded.environments[0].variables.token).toBe('legacy-token')
  })
})
