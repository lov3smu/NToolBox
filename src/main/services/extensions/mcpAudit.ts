// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import fs from 'fs'
import path from 'path'
import { log } from '../../utils'
import { writeFileAtomic } from '../../utils/atomicFile'
import { getDataDir } from '../../utils/path'

const MAX_ENTRIES = 500
const MAX_ARG_KEYS = 20
const MAX_ERROR_LENGTH = 200

let entries = null
let writeQueue = Promise.resolve()

function enqueueWrite(task) {
  const run = writeQueue.then(task, task)
  writeQueue = run.catch(() => {})
  return run
}

function auditFile() {
  return path.join(getDataDir(), 'mcp', 'audit.jsonl')
}

function normalizeEntry(raw) {
  const time = typeof raw?.time === 'string' && raw.time ? raw.time : ''
  const server = typeof raw?.server === 'string' ? raw.server : ''
  const tool = typeof raw?.tool === 'string' ? raw.tool : ''
  if (!time || !server || !tool) return null
  const args = Array.isArray(raw.args) ? raw.args.filter((key) => typeof key === 'string').slice(0, MAX_ARG_KEYS) : []
  return {
    time,
    server,
    tool,
    status: raw.status === 'error' ? 'error' : 'ok',
    durationMs: Number.isFinite(raw.durationMs) ? Math.max(0, Math.round(raw.durationMs)) : 0,
    args,
    error: typeof raw.error === 'string' ? raw.error.slice(0, MAX_ERROR_LENGTH) : ''
  }
}

function loadEntries() {
  if (entries) return entries
  entries = []
  let lines = 0
  try {
    const text = fs.readFileSync(auditFile(), 'utf8')
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue
      lines += 1
      try {
        const item = normalizeEntry(JSON.parse(line))
        if (item) entries.push(item)
      } catch {
        // 跳过损坏行
      }
    }
  } catch {
    entries = []
  }
  entries.reverse()
  if (entries.length > MAX_ENTRIES) {
    entries = entries.slice(0, MAX_ENTRIES)
    rewriteFile()
  } else if (lines > MAX_ENTRIES * 2) {
    rewriteFile()
  }
  return entries
}

function rewriteFile() {
  const file = auditFile()
  const body = [...entries]
    .reverse()
    .map((item) => JSON.stringify(item))
    .join('\n')
  enqueueWrite(async () => {
    await fs.promises.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
    await writeFileAtomic(file, body ? `${body}\n` : '', 'utf8')
  }).catch((error) => log.warn(`MCP 审计日志写入失败: ${error.message}`))
}

export function recordMcpToolCall({ server, tool, status, durationMs, args, error } = {}) {
  const list = loadEntries()
  const item = normalizeEntry({
    time: new Date().toISOString(),
    server,
    tool,
    status,
    durationMs,
    args: args && typeof args === 'object' && !Array.isArray(args) ? Object.keys(args) : [],
    error
  })
  if (!item) return
  list.unshift(item)
  if (list.length > MAX_ENTRIES) list.length = MAX_ENTRIES
  const file = auditFile()
  const line = `${JSON.stringify(item)}\n`
  enqueueWrite(async () => {
    await fs.promises.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
    await fs.promises.appendFile(file, line, { encoding: 'utf8', mode: 0o600 })
  }).catch((err) => log.warn(`MCP 审计日志追加失败: ${err.message}`))
}

export function getMcpAuditLog({ limit = 100 } = {}) {
  const size = Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), MAX_ENTRIES) : 100
  return loadEntries().slice(0, size)
}

export async function clearMcpAuditLog() {
  entries = []
  const file = auditFile()
  try {
    await enqueueWrite(async () => {
      await fs.promises.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
      await writeFileAtomic(file, '', 'utf8')
    })
  } catch (error) {
    log.warn(`MCP 审计日志清空失败: ${error.message}`)
  }
  return { success: true }
}
