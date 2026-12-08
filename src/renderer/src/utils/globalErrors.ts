import { ref } from 'vue'
import type { App } from 'vue'
import type { Router } from 'vue-router'

export interface FatalErrorState {
  message: string
}

export const fatalError = ref<FatalErrorState | null>(null)

const CHUNK_ERROR_PATTERN =
  /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|chunkloaderror/i

const DEDUPE_WINDOW_MS = 3000

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name || 'Unknown error'
  if (typeof error === 'string' && error) return error
  if (error === undefined || error === null) return 'Unknown error'
  try {
    const text = JSON.stringify(error)
    return text && text !== '{}' ? text : String(error)
  } catch {
    return String(error)
  }
}

export function isChunkLoadError(error: unknown): boolean {
  return CHUNK_ERROR_PATTERN.test(errorMessage(error))
}

export interface GlobalErrorReporter {
  report: (_error: unknown, _source: string) => boolean
  reset: () => void
}

export function createGlobalErrorReporter(
  options: {
    notify?: (_message: string) => void
    showFatal?: (_state: FatalErrorState) => void
    now?: () => number
  } = {}
): GlobalErrorReporter {
  const notify = options.notify || (() => {})
  const showFatal =
    options.showFatal ||
    ((state: FatalErrorState) => {
      fatalError.value = state
    })
  const now = options.now || Date.now
  const seen = new Map<string, number>()

  return {
    report(error, source) {
      const message = errorMessage(error)
      const stamp = now()
      for (const [key, at] of seen) {
        if (stamp - at > DEDUPE_WINDOW_MS) seen.delete(key)
      }
      if (seen.has(message)) return false
      seen.set(message, stamp)
      console.error(`[global-error] ${source}:`, error)
      if (isChunkLoadError(error)) {
        showFatal({ message })
        return true
      }
      notify(message)
      return true
    },
    reset() {
      seen.clear()
      fatalError.value = null
    }
  }
}

export function installGlobalErrorHandlers(options: {
  app: App
  router?: Router
  reporter: GlobalErrorReporter
}): () => void {
  const { app, router, reporter } = options
  app.config.errorHandler = (error, _instance, info) => {
    reporter.report(error, info ? `vue:${info}` : 'vue')
  }
  const onWindowError = (event: Event) => {
    const detail = event as ErrorEvent
    if (!detail.message) return
    reporter.report(detail.error ?? detail.message, 'window')
  }
  const onUnhandledRejection = (event: Event) => {
    reporter.report((event as PromiseRejectionEvent).reason, 'unhandledrejection')
  }
  window.addEventListener('error', onWindowError)
  window.addEventListener('unhandledrejection', onUnhandledRejection)
  router?.onError((error) => {
    reporter.report(error, 'router')
  })
  return () => {
    window.removeEventListener('error', onWindowError)
    window.removeEventListener('unhandledrejection', onUnhandledRejection)
  }
}
