import fs from 'node:fs'
import path from 'node:path'

type StartupTraceDetail = Record<string, string | number | boolean | null | undefined>

interface StartupTraceEvent {
  t: number
  event: string
  detail?: Record<string, string | number | boolean | null>
}

const traceFilePath = String(process.env.NTB_STARTUP_TRACE_FILE || '').trim()
const traceTimeOrigin =
  typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number' ? performance.timeOrigin : Date.now()
const traceEvents: StartupTraceEvent[] = []
let directoryReady = false
let writeErrorWarned = false

export function isStartupTraceEnabled() {
  return Boolean(traceFilePath)
}

export function traceStartup(event: string, detail?: StartupTraceDetail) {
  if (!traceFilePath) return
  const entry: StartupTraceEvent = { t: Number(performance.now().toFixed(3)), event }
  if (detail) {
    const cleaned: Record<string, string | number | boolean | null> = {}
    for (const [key, value] of Object.entries(detail)) {
      if (value !== undefined) cleaned[key] = value
    }
    if (Object.keys(cleaned).length > 0) entry.detail = cleaned
  }
  traceEvents.push(entry)
}

export function flushStartupTrace() {
  if (!traceFilePath) return
  try {
    if (!directoryReady) {
      fs.mkdirSync(path.dirname(traceFilePath), { recursive: true })
      directoryReady = true
    }
    fs.writeFileSync(
      traceFilePath,
      JSON.stringify({
        generatedAt: new Date().toISOString(),
        pid: process.pid,
        timeOrigin: traceTimeOrigin,
        events: traceEvents
      }),
      'utf8'
    )
  } catch (error) {
    if (!writeErrorWarned) {
      writeErrorWarned = true
      process.stderr.write(`[startup-trace] 写入失败: ${error?.message || error}\n`)
    }
  }
}

if (traceFilePath) {
  traceStartup('trace:init')
  flushStartupTrace()
  const timer = setInterval(flushStartupTrace, 100)
  ;(timer as any).unref?.()
  process.once('exit', flushStartupTrace)
}
