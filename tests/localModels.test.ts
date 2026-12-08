import { afterEach, describe, expect, it, vi } from 'vitest'

const network = vi.hoisted(() => ({ netFetch: vi.fn() }))

vi.mock('../src/main/services/network.js', () => ({
  netFetch: network.netFetch
}))

const { detectLocalModels } = await import('../src/main/services/ai/localModels')

function modelsResponse(ids) {
  return { ok: true, json: async () => ({ data: ids.map((id) => ({ id })) }) }
}

afterEach(() => {
  network.netFetch.mockReset()
})

describe('detectLocalModels', () => {
  it('reports available providers with model ids', async () => {
    network.netFetch.mockImplementation(async (url) => {
      if (url.includes('11434')) return modelsResponse(['llama3.2:3b', 'qwen2.5:7b'])
      return modelsResponse(['qwen2.5-7b-instruct'])
    })
    const result: any = await detectLocalModels()
    expect(result.success).toBe(true)
    expect(result.providers).toEqual([
      { type: 'ollama', name: 'Ollama', available: true, models: ['llama3.2:3b', 'qwen2.5:7b'] },
      { type: 'lmstudio', name: 'LM Studio', available: true, models: ['qwen2.5-7b-instruct'] }
    ])
  })

  it('marks unreachable providers as unavailable', async () => {
    network.netFetch.mockImplementation(async (url) => {
      if (url.includes('11434')) throw new Error('ECONNREFUSED')
      return { ok: false, json: async () => ({}) }
    })
    const result: any = await detectLocalModels()
    expect(result.success).toBe(true)
    expect(result.providers[0]).toMatchObject({ type: 'ollama', available: false, models: [] })
    expect(result.providers[1]).toMatchObject({ type: 'lmstudio', available: false, models: [] })
  })

  it('keeps a reachable provider available without models', async () => {
    network.netFetch.mockResolvedValue(modelsResponse([]))
    const result: any = await detectLocalModels()
    expect(result.providers.every((item) => item.available && item.models.length === 0)).toBe(true)
  })
})
