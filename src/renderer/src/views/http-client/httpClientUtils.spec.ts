import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { toIpcPayload } from './httpClientUtils'

describe('HTTP IPC payloads', () => {
  it('converts reactive state into structured-cloneable data', () => {
    const state = reactive({
      collections: [{ id: 'c1', name: '默认集合' }],
      environments: [{ id: 'e1', name: '本地', variables: { baseUrl: 'http://localhost:3000' } }]
    })

    expect(() => structuredClone(state)).toThrow()
    const payload = toIpcPayload(state)
    expect(payload).toEqual({
      collections: [{ id: 'c1', name: '默认集合' }],
      environments: [{ id: 'e1', name: '本地', variables: { baseUrl: 'http://localhost:3000' } }]
    })
    expect(() => structuredClone(payload)).not.toThrow()
  })
})
