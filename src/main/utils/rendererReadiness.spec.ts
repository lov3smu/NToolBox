import { describe, expect, it, vi } from 'vitest'
import { RENDERER_READY_PROBE, waitForRendererReady, type RendererReadinessTarget } from './rendererReadiness'

function targetWith(probe: (_call: number) => Promise<unknown> | unknown, destroyed = false): RendererReadinessTarget {
  let calls = 0
  return {
    isDestroyed: () => destroyed,
    executeJavaScript: vi.fn(async (code: string) => {
      calls += 1
      expect(code).toBe(RENDERER_READY_PROBE)
      return probe(calls)
    })
  }
}

describe('waitForRendererReady', () => {
  it('resolves as soon as the renderer route-ready marker is present', async () => {
    const target = targetWith(() => true)
    const result = await waitForRendererReady(target, { timeoutMs: 100, pollMs: 1 })

    expect(result).toMatchObject({ ready: true, timedOut: false, destroyed: false, attempts: 1 })
    expect(target.executeJavaScript).toHaveBeenCalledTimes(1)
  })

  it('retries failed probes and false markers until the route is ready', async () => {
    const target = targetWith((call) => {
      if (call === 1) throw new Error('context is navigating')
      return call >= 3
    })
    const result = await waitForRendererReady(target, { timeoutMs: 100, pollMs: 1 })

    expect(result.ready).toBe(true)
    expect(result.timedOut).toBe(false)
    expect(result.attempts).toBe(3)
  })

  it('times out instead of waiting forever when the marker never appears', async () => {
    const target = targetWith(() => false)
    const result = await waitForRendererReady(target, { timeoutMs: 20, pollMs: 1 })

    expect(result.ready).toBe(false)
    expect(result.timedOut).toBe(true)
    expect(result.attempts).toBeGreaterThan(1)
    expect(result.waitedMs).toBeGreaterThanOrEqual(20)
  })

  it('stops without probing when the window webContents is already destroyed', async () => {
    const target = targetWith(() => true, true)
    const result = await waitForRendererReady(target, { timeoutMs: 100, pollMs: 1 })

    expect(result).toMatchObject({ ready: false, timedOut: false, destroyed: true, attempts: 0 })
    expect(target.executeJavaScript).not.toHaveBeenCalled()
  })
})
