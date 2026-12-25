import { describe, expect, it, vi } from 'vitest'
import { createModelPersistence } from './modelPersistence'

describe('createModelPersistence', () => {
  it('runs a task directly before the save protocol is bound', async () => {
    const modelPersistence = createModelPersistence()

    await expect(modelPersistence.run(async () => 'saved')).resolves.toBe('saved')
  })

  it('flushes pending saves before enqueuing the explicit write and returns its result', async () => {
    const order: string[] = []
    const modelPersistence = createModelPersistence()
    const flush = vi.fn(async () => {
      order.push('flush')
      return true
    })
    const enqueue = vi.fn(async (task: () => Promise<any>) => {
      order.push('enqueue')
      return task()
    })
    modelPersistence.bind({ flush, enqueue })

    await expect(
      modelPersistence.run(async () => {
        order.push('task')
        return 42
      })
    ).resolves.toBe(42)

    expect(order).toEqual(['flush', 'enqueue', 'task'])
    expect(flush).toHaveBeenCalledTimes(1)
    expect(enqueue).toHaveBeenCalledTimes(1)
  })

  it('exposes the saved model snapshot from the active binding', () => {
    const modelPersistence = createModelPersistence()
    expect(modelPersistence.getSavedModelState()).toBeUndefined()

    const snapshot = { ai: { provider: 'bailian' } }
    modelPersistence.bind({
      flush: vi.fn(),
      enqueue: vi.fn(),
      getSavedModelState: () => snapshot
    })

    expect(modelPersistence.getSavedModelState()).toBe(snapshot)
  })
})
