export interface RendererReadinessTarget {
  isDestroyed(): boolean
  executeJavaScript(_code: string, _userGesture?: boolean): Promise<unknown>
}

export interface RendererReadinessResult {
  ready: boolean
  timedOut: boolean
  destroyed: boolean
  attempts: number
  waitedMs: number
}

export interface RendererReadinessOptions {
  timeoutMs?: number
  pollMs?: number
  now?: () => number
  sleep?: (_ms: number) => Promise<void>
}

export const RENDERER_READY_PROBE =
  'Boolean(document.documentElement && document.documentElement.dataset && document.documentElement.dataset.ntbStartupRouteReady === "1")'

export const RENDERER_READY_TIMEOUT_MS = 5000
export const RENDERER_READY_POLL_MS = 15

function waitForProbe<T>(promise: Promise<T>, timeoutMs: number, timeoutValue: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(timeoutValue)
    }, timeoutMs)
    promise.then(
      (value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(timeoutValue)
      }
    )
  })
}

/**
 * Waits for the renderer to finish its initial config read, mount and router
 * navigation. The marker is set by renderer/src/main.ts; this is only a
 * readiness check, never a fixed startup delay.
 */
export async function waitForRendererReady(
  target: RendererReadinessTarget,
  options: RendererReadinessOptions = {}
): Promise<RendererReadinessResult> {
  const timeoutMs = Math.max(1, options.timeoutMs ?? RENDERER_READY_TIMEOUT_MS)
  const pollMs = Math.max(1, options.pollMs ?? RENDERER_READY_POLL_MS)
  const now = options.now ?? (() => Date.now())
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const startedAt = now()
  let attempts = 0

  while (true) {
    if (target.isDestroyed()) {
      return { ready: false, timedOut: false, destroyed: true, attempts, waitedMs: Math.max(0, now() - startedAt) }
    }

    attempts += 1
    const probe = await waitForProbe(
      target.executeJavaScript(RENDERER_READY_PROBE, true),
      Math.min(1000, timeoutMs),
      false
    )
    if (probe === true) {
      return { ready: true, timedOut: false, destroyed: false, attempts, waitedMs: Math.max(0, now() - startedAt) }
    }

    const waitedMs = Math.max(0, now() - startedAt)
    if (waitedMs >= timeoutMs) {
      return { ready: false, timedOut: true, destroyed: false, attempts, waitedMs }
    }
    await sleep(Math.min(pollMs, timeoutMs - waitedMs))
  }
}
