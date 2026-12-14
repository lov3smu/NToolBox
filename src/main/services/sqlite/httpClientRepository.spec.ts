import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-http-client-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let storage
let repository

beforeAll(async () => {
  storage = await import('./index')
  repository = await import('./httpClientRepository')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

describe('HTTP client repository', () => {
  it('round-trips collections, requests, environments and active selection', async () => {
    const state = {
      collections: [
        {
          id: 'col-1',
          name: '用户服务',
          requests: [
            {
              id: 'req-1',
              name: '列表',
              method: 'GET',
              url: '{{baseUrl}}/users',
              headersText: 'Accept: application/json',
              body: '',
              timeoutSeconds: 12
            },
            { id: 'req-2', name: '创建', method: 'POST', url: '{{baseUrl}}/users', body: '{"name":"a"}' }
          ]
        },
        { id: 'col-2', name: '空集合', requests: [] }
      ],
      environments: [
        { id: 'env-1', name: '本地', variables: { baseUrl: 'http://localhost:3000' } },
        { id: 'env-2', name: '线上', variables: { baseUrl: 'https://api.example.com' } }
      ],
      activeEnvironmentId: 'env-2'
    }

    await expect(repository.saveHttpClientState(state)).resolves.toBe(true)
    const loaded = await repository.loadHttpClientState()

    expect(loaded.activeEnvironmentId).toBe('env-2')
    expect(loaded.collections.map((collection) => collection.name)).toEqual(['用户服务', '空集合'])
    expect(loaded.collections[0].requests.map((request) => request.id)).toEqual(['req-1', 'req-2'])
    expect(loaded.collections[0].requests[0]).toMatchObject({
      method: 'GET',
      url: '{{baseUrl}}/users',
      headersText: 'Accept: application/json',
      timeoutSeconds: 12
    })
    expect(loaded.environments[1].variables).toEqual({ baseUrl: 'https://api.example.com' })
  })

  it('replaces previous state instead of merging', async () => {
    await repository.saveHttpClientState({
      collections: [{ id: 'col-next', name: '新集合', requests: [] }],
      environments: [],
      activeEnvironmentId: ''
    })
    const loaded = await repository.loadHttpClientState()
    expect(loaded.collections).toHaveLength(1)
    expect(loaded.collections[0].id).toBe('col-next')
    expect(loaded.environments).toEqual([])
  })

  it('normalizes history, dedupes and keeps the newest entries', async () => {
    await repository.saveHttpHistory([
      { method: 'get', url: 'https://a.example.com' },
      { method: 'GET', url: 'https://a.example.com' },
      { method: 'POST', url: 'https://b.example.com' },
      { method: 'INVALID', url: 'https://c.example.com' }
    ])

    const history = await repository.loadHttpHistory()
    expect(history).toEqual([
      { method: 'GET', url: 'https://a.example.com', headersText: '', body: '', timeoutSeconds: 30 },
      { method: 'POST', url: 'https://b.example.com', headersText: '', body: '', timeoutSeconds: 30 }
    ])
  })

  it('round-trips complete request history snapshots', async () => {
    await repository.saveHttpHistory([
      {
        method: 'POST',
        url: 'https://a.example.com',
        headersText: 'Content-Type: application/json',
        body: '{"first":1}',
        timeoutSeconds: 12
      },
      {
        method: 'POST',
        url: 'https://a.example.com',
        headersText: 'Content-Type: application/json',
        body: '{"second":2}',
        timeoutSeconds: 12
      }
    ])
    const history = await repository.loadHttpHistory()
    expect(history).toEqual([
      {
        method: 'POST',
        url: 'https://a.example.com',
        headersText: 'Content-Type: application/json',
        body: '{"first":1}',
        timeoutSeconds: 12
      },
      {
        method: 'POST',
        url: 'https://a.example.com',
        headersText: 'Content-Type: application/json',
        body: '{"second":2}',
        timeoutSeconds: 12
      }
    ])
  })
})
