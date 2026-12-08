import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { toIpcPayload } from './ipcPayload'

describe('toIpcPayload', () => {
  it('converts reactive state into structured-cloneable data', () => {
    const state = reactive({ items: [{ id: 'a', value: 1 }], meta: { count: 1 } })

    expect(() => structuredClone(state)).toThrow()
    const payload = toIpcPayload(state)
    expect(payload).toEqual({ items: [{ id: 'a', value: 1 }], meta: { count: 1 } })
    expect(() => structuredClone(payload)).not.toThrow()
  })

  it('keeps undefined unchanged', () => {
    expect(toIpcPayload(undefined)).toBeUndefined()
  })
})
