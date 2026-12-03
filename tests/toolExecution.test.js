import { describe, it, expect } from 'vitest'
import { runToolCalls, toolConcurrencyLimit } from '../src/main/services/agent/toolExecution.js'
import { toolWriteScope } from '../src/main/services/agent/toolPolicy.js'

function tracker() {
  let running = 0
  let peak = 0
  const active = new Set()
  const pairs = []
  const run = async (task, delay = 10) => {
    running += 1
    peak = Math.max(peak, running)
    for (const other of active) pairs.push([other, task.id])
    active.add(task.id)
    await new Promise((resolve) => setTimeout(resolve, delay))
    active.delete(task.id)
    running -= 1
  }
  return { run, pairs, peak: () => peak }
}

const overlapsWith = (pairs, id) => pairs.filter(([a, b]) => a === id || b === id)

const readTask = (id) => ({ id, name: 'file-ops', args: { action: 'read', path: `${id}.txt` } })
const writeTask = (id, path) => ({ id, name: 'file-ops', args: { action: 'write', path } })

describe('toolConcurrencyLimit', () => {
  it('raises the limit for all-read batches and keeps it for mixed batches', () => {
    const reads = [readTask(1), readTask(2), readTask(3)].map((task) => toolWriteScope(task.name, task.args))
    expect(toolConcurrencyLimit(reads, 2)).toBeGreaterThan(2)
    const mixed = [readTask(1), writeTask(2, 'a.txt')].map((task) => toolWriteScope(task.name, task.args))
    expect(toolConcurrencyLimit(mixed, 2)).toBe(2)
  })
})

describe('runToolCalls', () => {
  it('runs independent reads above the configured limit', async () => {
    const tasks = Array.from({ length: 6 }, (_, index) => readTask(index))
    const seen = tracker()
    await runToolCalls(tasks, 2, (task) => seen.run(task))
    expect(seen.peak()).toBeGreaterThan(2)
  })

  it('serializes writes to the same path', async () => {
    const tasks = [writeTask(1, 'docs/a.md'), writeTask(2, 'docs/a.md'), writeTask(3, 'docs/a.md')]
    const seen = tracker()
    await runToolCalls(tasks, 4, (task) => seen.run(task))
    expect(seen.pairs).toHaveLength(0)
  })

  it('serializes a read against a write of the same path', async () => {
    const tasks = [readTask(1), writeTask(2, '1.txt')]
    const seen = tracker()
    await runToolCalls(tasks, 4, (task) => seen.run(task))
    expect(seen.pairs).toHaveLength(0)
  })

  it('allows writes to different paths to overlap', async () => {
    const tasks = [writeTask(1, 'docs/a.md'), writeTask(2, 'docs/b.md')]
    const seen = tracker()
    await runToolCalls(tasks, 2, (task) => seen.run(task))
    expect(seen.peak()).toBe(2)
  })

  it('runs wildcard writes alone', async () => {
    const tasks = [
      readTask(1),
      { id: 2, name: 'run-command', args: { command: 'ls' } },
      readTask(3),
      writeTask(4, 'docs/a.md')
    ]
    const seen = tracker()
    const order = []
    await runToolCalls(tasks, 4, async (task) => {
      order.push(task.id)
      await seen.run(task)
    })
    expect(overlapsWith(seen.pairs, 2)).toHaveLength(0)
    expect(order).toHaveLength(4)
  })

  it('keeps running remaining tasks and rethrows the first failure', async () => {
    const tasks = [readTask(1), readTask(2), readTask(3)]
    const done = []
    await expect(
      runToolCalls(tasks, 2, async (task) => {
        if (task.id === 2) throw new Error('boom')
        done.push(task.id)
      })
    ).rejects.toThrow('boom')
    expect(done.sort()).toEqual([1, 3])
  })

  it('resolves immediately for an empty batch', async () => {
    await expect(runToolCalls([], 4, async () => {})).resolves.toBeUndefined()
  })
})
