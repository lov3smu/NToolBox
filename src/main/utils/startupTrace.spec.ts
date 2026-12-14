import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const TRACE_ENV = 'NTB_STARTUP_TRACE_FILE'
const originalTraceEnv = process.env[TRACE_ENV]
let loaded: { flushStartupTrace: () => void } | null = null
const tempDirs: string[] = []

afterEach(() => {
  if (loaded) process.removeListener('exit', loaded.flushStartupTrace)
  loaded = null
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.resetModules()
  if (originalTraceEnv === undefined) delete process.env[TRACE_ENV]
  else process.env[TRACE_ENV] = originalTraceEnv
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('startup trace', () => {
  it('is a no-op without NTB_STARTUP_TRACE_FILE', async () => {
    delete process.env[TRACE_ENV]
    vi.resetModules()
    const module = await import('./startupTrace')
    expect(module.isStartupTraceEnabled()).toBe(false)
    expect(() => {
      module.traceStartup('demo')
      module.flushStartupTrace()
    }).not.toThrow()
  })

  it('records opt-in events and flushes them to the configured file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-startup-trace-'))
    tempDirs.push(dir)
    const file = path.join(dir, 'nested', 'trace.json')
    process.env[TRACE_ENV] = file
    vi.useFakeTimers()
    vi.resetModules()
    const module = await import('./startupTrace')
    loaded = module
    expect(module.isStartupTraceEnabled()).toBe(true)

    module.traceStartup('demo', { ok: true, count: 2, ignored: undefined, note: 'safe' })
    vi.advanceTimersByTime(100)

    const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(snapshot.pid).toBe(process.pid)
    expect(snapshot.timeOrigin).toEqual(expect.any(Number))
    expect(snapshot.events[0].event).toBe('trace:init')
    const demo = snapshot.events.find((entry: any) => entry.event === 'demo')
    expect(demo).toMatchObject({ detail: { ok: true, count: 2, note: 'safe' } })
    expect(demo.detail).not.toHaveProperty('ignored')
    expect(demo.t).toEqual(expect.any(Number))
  })
})
