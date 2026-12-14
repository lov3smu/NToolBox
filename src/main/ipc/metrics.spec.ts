import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() }
}))
vi.mock('../utils', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}))

import { createIpcHandle } from './moduleRuntime'
import {
  createIpcMetrics,
  measurePayloadBytes,
  measurePayloadListBytes,
  startIpcMetricsWriter,
  type IpcMetrics
} from './metrics'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

function trustedEvent() {
  return { senderFrame: { url: 'file:///tmp/ntoolbox/out/renderer/index.html' } }
}

function wrapHandler(metrics: IpcMetrics, handler: (..._args: any[]) => any) {
  const ipc = { handle: vi.fn() }
  createIpcHandle(ipc, undefined, metrics)('demo', handler)
  return ipc.handle.mock.calls[0][1]
}

function recorder() {
  const record = vi.fn()
  return {
    metrics: { record, snapshot: vi.fn() } as unknown as IpcMetrics,
    record
  }
}

describe('IPC metrics', () => {
  it('aggregates calls, byte sizes, errors and percentiles with top hotspots sorted by total time', () => {
    const metrics = createIpcMetrics()
    metrics.record('slow', {
      durationMs: 100,
      requestBytes: 10,
      responseBytes: 20,
      error: false,
      cpuUserUs: 1000,
      cpuSystemUs: 500
    })
    metrics.record('slow', {
      durationMs: 200,
      requestBytes: 30,
      responseBytes: 0,
      error: true,
      cpuUserUs: 2000,
      cpuSystemUs: 1000
    })
    metrics.record('fast', {
      durationMs: 10,
      requestBytes: 4,
      responseBytes: 6,
      error: false,
      cpuUserUs: 100,
      cpuSystemUs: 50
    })
    metrics.record('fast', {
      durationMs: 20,
      requestBytes: 4,
      responseBytes: 6,
      error: false,
      cpuUserUs: 100,
      cpuSystemUs: 50
    })
    metrics.record('fast', {
      durationMs: 30,
      requestBytes: 4,
      responseBytes: 6,
      error: false,
      cpuUserUs: 100,
      cpuSystemUs: 50
    })

    const snapshot = metrics.snapshot()

    expect(snapshot.topHotspots.map((item) => item.channel)).toEqual(['slow', 'fast'])
    expect(snapshot.topHotspots[0]).toMatchObject({
      calls: 2,
      errors: 1,
      requestBytes: 40,
      responseBytes: 20,
      avgRequestBytes: 20,
      avgResponseBytes: 10,
      totalMs: 300,
      cpuUserMs: 3,
      cpuSystemMs: 1.5,
      p50Ms: 100,
      p95Ms: 200,
      latencySamples: 2
    })
    expect(snapshot.topHotspots[1]).toMatchObject({
      calls: 3,
      errors: 0,
      requestBytes: 12,
      responseBytes: 18,
      avgRequestBytes: 4,
      avgResponseBytes: 6,
      totalMs: 60,
      cpuUserMs: 0.3,
      cpuSystemMs: 0.15,
      p50Ms: 20,
      p95Ms: 30,
      latencySamples: 3
    })
    expect(snapshot.memory.rss).toBeGreaterThan(0)
    expect(typeof snapshot.cpu.userMs).toBe('number')
    expect(typeof snapshot.cpu.systemMs).toBe('number')
    expect(snapshot.latencySampleLimit).toBeGreaterThan(0)
  })

  it('measures only byte sizes and excludes payload values from the recorded metrics', async () => {
    const { metrics, record } = recorder()
    const handler = wrapHandler(metrics, async (_event, value) => ({ echo: value }))

    await expect(handler(trustedEvent(), { token: 'secret-token' })).resolves.toEqual({
      __ipc: true,
      ok: true,
      data: { echo: { token: 'secret-token' } }
    })
    expect(record).toHaveBeenCalledWith('demo', {
      durationMs: expect.any(Number),
      requestBytes: measurePayloadBytes({ token: 'secret-token' }),
      responseBytes: measurePayloadBytes({ echo: { token: 'secret-token' } }),
      error: false,
      cpuUserUs: expect.any(Number),
      cpuSystemUs: expect.any(Number)
    })
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret-token')

    const failed = wrapHandler(metrics, async (_event, value) => {
      throw new Error(`boom ${value}`)
    })
    record.mockClear()
    await expect(failed(trustedEvent(), 'secret-error')).resolves.toEqual({
      __ipc: true,
      ok: false,
      error: 'boom secret-error'
    })
    expect(record).toHaveBeenCalledWith('demo', {
      durationMs: expect.any(Number),
      requestBytes: measurePayloadBytes('secret-error'),
      responseBytes: 0,
      error: true,
      cpuUserUs: expect.any(Number),
      cpuSystemUs: expect.any(Number)
    })
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret-error')
  })

  it('does not record untrusted senders', async () => {
    const { metrics, record } = recorder()
    const handler = wrapHandler(metrics, async () => 'ok')

    await expect(handler({ senderFrame: { url: 'https://evil.example/' } })).resolves.toEqual({
      __ipc: true,
      ok: false,
      error: 'IPC sender is not trusted'
    })
    expect(record).not.toHaveBeenCalled()
  })

  it('measures argument lists and safely handles undefined values', () => {
    expect(measurePayloadBytes(undefined)).toBe(0)
    expect(measurePayloadListBytes([{ a: 1 }, 'two'])).toBe(measurePayloadBytes({ a: 1 }) + measurePayloadBytes('two'))
  })

  it('writes a JSON snapshot file without payload values', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-ipc-metrics-'))
    tempDirs.push(dir)
    const file = path.join(dir, 'metrics.json')
    const metrics = createIpcMetrics()
    metrics.record('demo', {
      durationMs: 1,
      requestBytes: 12,
      responseBytes: 34,
      error: false,
      cpuUserUs: 10,
      cpuSystemUs: 20
    })

    const stop = startIpcMetricsWriter(metrics, file, 60000)
    try {
      const written = fs.readFileSync(file, 'utf8')
      expect(JSON.parse(written).topHotspots[0]).toMatchObject({ channel: 'demo', requestBytes: 12 })
      expect(written).not.toContain('payload')
    } finally {
      stop()
    }
  })
})
