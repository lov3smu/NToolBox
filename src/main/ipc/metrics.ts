import fs from 'node:fs'

const LATENCY_SAMPLE_LIMIT = 4096
const DEFAULT_WRITE_INTERVAL_MS = 1000

interface ChannelMetrics {
  calls: number
  errors: number
  requestBytes: number
  responseBytes: number
  totalMs: number
  cpuUserUs: number
  cpuSystemUs: number
  durationsMs: number[]
}

export interface IpcChannelSummary {
  channel: string
  calls: number
  errors: number
  requestBytes: number
  responseBytes: number
  avgRequestBytes: number
  avgResponseBytes: number
  totalMs: number
  cpuUserMs: number
  cpuSystemMs: number
  p50Ms: number
  p95Ms: number
  latencySamples: number
}

export interface IpcMetricsSnapshot {
  generatedAt: string
  scope: string
  latencySampleLimit: number
  memory: NodeJS.MemoryUsage
  cpu: { userMs: number; systemMs: number }
  topHotspots: IpcChannelSummary[]
  channels: Record<string, IpcChannelSummary>
}

export interface IpcMetrics {
  record: (
    _channel: string,
    _sample: {
      durationMs: number
      requestBytes: number
      responseBytes: number
      error: boolean
      cpuUserUs: number
      cpuSystemUs: number
    }
  ) => void
  snapshot: () => IpcMetricsSnapshot
}

function nonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function percentile(sorted: number[], quantile: number): number {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(quantile * sorted.length) - 1))
  return sorted[index]
}

/** Records only sizes; payload values and error messages are never retained. */
export function measurePayloadBytes(value: unknown): number {
  if (value === undefined) return 0
  try {
    const serialized = JSON.stringify(value)
    return serialized === undefined ? 0 : Buffer.byteLength(serialized, 'utf8')
  } catch {
    return 0
  }
}

export function measurePayloadListBytes(values: unknown[]): number {
  return values.reduce<number>((total, value) => total + measurePayloadBytes(value), 0)
}

export function createIpcMetrics(): IpcMetrics {
  const channels = new Map<string, ChannelMetrics>()

  function record(
    channel: string,
    sample: {
      durationMs: number
      requestBytes: number
      responseBytes: number
      error: boolean
      cpuUserUs: number
      cpuSystemUs: number
    }
  ) {
    let current = channels.get(channel)
    if (!current) {
      current = {
        calls: 0,
        errors: 0,
        requestBytes: 0,
        responseBytes: 0,
        totalMs: 0,
        cpuUserUs: 0,
        cpuSystemUs: 0,
        durationsMs: []
      }
      channels.set(channel, current)
    }
    const durationMs = nonNegative(sample.durationMs)
    current.calls += 1
    current.errors += sample.error ? 1 : 0
    current.requestBytes += nonNegative(sample.requestBytes)
    current.responseBytes += nonNegative(sample.responseBytes)
    current.totalMs += durationMs
    current.cpuUserUs += nonNegative(sample.cpuUserUs)
    current.cpuSystemUs += nonNegative(sample.cpuSystemUs)
    if (current.durationsMs.length < LATENCY_SAMPLE_LIMIT) current.durationsMs.push(durationMs)
  }

  function toSummary(channel: string, entry: ChannelMetrics): IpcChannelSummary {
    const sorted = [...entry.durationsMs].sort((left, right) => left - right)
    return {
      channel,
      calls: entry.calls,
      errors: entry.errors,
      requestBytes: Math.round(entry.requestBytes),
      responseBytes: Math.round(entry.responseBytes),
      avgRequestBytes: entry.calls ? round(entry.requestBytes / entry.calls, 2) : 0,
      avgResponseBytes: entry.calls ? round(entry.responseBytes / entry.calls, 2) : 0,
      totalMs: round(entry.totalMs, 3),
      cpuUserMs: round(entry.cpuUserUs / 1000, 3),
      cpuSystemMs: round(entry.cpuSystemUs / 1000, 3),
      p50Ms: round(percentile(sorted, 0.5), 3),
      p95Ms: round(percentile(sorted, 0.95), 3),
      latencySamples: sorted.length
    }
  }

  function snapshot(): IpcMetricsSnapshot {
    const summaries = [...channels.entries()]
      .map(([channel, entry]) => toSummary(channel, entry))
      .sort((left, right) => left.channel.localeCompare(right.channel))
    const topHotspots = [...summaries]
      .sort(
        (left, right) =>
          right.totalMs - left.totalMs || right.calls - left.calls || left.channel.localeCompare(right.channel)
      )
      .slice(0, 10)
    const usage = process.cpuUsage()
    return {
      generatedAt: new Date().toISOString(),
      scope:
        'Main handler latency, CPU and UTF-8 JSON byte sizes for IPC args/data; Electron transfer/envelope excluded; memory and CPU at snapshot are process-wide.',
      latencySampleLimit: LATENCY_SAMPLE_LIMIT,
      memory: process.memoryUsage(),
      cpu: { userMs: round(usage.user / 1000, 3), systemMs: round(usage.system / 1000, 3) },
      topHotspots,
      channels: Object.fromEntries(summaries.map((summary) => [summary.channel, summary]))
    }
  }

  return { record, snapshot }
}

export function startIpcMetricsWriter(metrics: IpcMetrics, filePath: string, intervalMs: number): () => void {
  const write = () => {
    try {
      fs.writeFileSync(filePath, JSON.stringify(metrics.snapshot(), null, 2), 'utf8')
    } catch (error) {
      process.stderr.write(`[ipc-metrics] 写入失败: ${error?.message || error}\n`)
    }
  }

  write()
  const timer = setInterval(write, intervalMs)
  ;(timer as any).unref?.()
  return () => clearInterval(timer)
}

let activeMetrics: IpcMetrics | null | undefined

/**
 * Opt-in measurement mode: set NTB_IPC_METRICS_FILE to a file path. Collection
 * starts on the first IPC registration in that process; this is a diagnostic
 * mode for dev/test, not a regular UI feature.
 */
export function getIpcMetrics(): IpcMetrics | null {
  if (activeMetrics !== undefined) return activeMetrics
  const filePath = String(process.env.NTB_IPC_METRICS_FILE || '').trim()
  if (!filePath) {
    activeMetrics = null
    return activeMetrics
  }
  const requestedInterval = Number(process.env.NTB_IPC_METRICS_INTERVAL_MS)
  const intervalMs = Number.isFinite(requestedInterval)
    ? Math.min(60000, Math.max(100, Math.round(requestedInterval)))
    : DEFAULT_WRITE_INTERVAL_MS
  activeMetrics = createIpcMetrics()
  startIpcMetricsWriter(activeMetrics, filePath, intervalMs)
  return activeMetrics
}
