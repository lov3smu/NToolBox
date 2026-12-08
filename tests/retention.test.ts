import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-retention-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/main/services/config.js', () => ({
  getConfig: vi.fn(() => ({
    app: { retention: { chat_days: 30, activity_days: 90, usage_days: 180 } }
  }))
}))

const DAY = 24 * 60 * 60 * 1000
const NOW = 1800000000000

let storage
let chatRepository
let activityEvents
let retention
let retentionSettings

beforeAll(async () => {
  storage = await import('../src/main/services/sqlite/index')
  chatRepository = await import('../src/main/services/sqlite/chatRepository')
  activityEvents = await import('../src/main/services/activityEvents')
  retention = await import('../src/main/services/retention')
  retentionSettings = await import('../src/shared/retention')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function makeSession(id, updatedAt, extra = {}) {
  return {
    id,
    title: `会话 ${id}`,
    provider: 'bailian',
    model: 'qwen-max',
    createdAt: updatedAt,
    updatedAt,
    messages: [{ role: 'user', content: `消息 ${id}` }],
    ...extra
  }
}

describe('retention settings', () => {
  it('normalizes retention days with conservative defaults', () => {
    expect(retentionSettings.normalizeRetentionConfig(null)).toEqual({
      chat_days: 0,
      activity_days: 90,
      usage_days: 180,
      clipboard_days: 0,
      agent_days: 7,
      audit_days: 180
    })
    expect(
      retentionSettings.normalizeRetentionConfig({ chat_days: '30', activity_days: 0, usage_days: '365' })
    ).toEqual({
      chat_days: 30,
      activity_days: 0,
      usage_days: 365,
      clipboard_days: 0,
      agent_days: 7,
      audit_days: 180
    })
    expect(retentionSettings.normalizeRetentionConfig({ chat_days: 45, activity_days: 1, usage_days: 0 })).toEqual({
      chat_days: 0,
      activity_days: 90,
      usage_days: 180,
      clipboard_days: 0,
      agent_days: 7,
      audit_days: 180
    })
  })
})

describe('retention pruning', () => {
  it('removes expired unpinned sessions and keeps pinned or recent ones', async () => {
    await chatRepository.saveChatSession(makeSession('stale', NOW - 40 * DAY))
    await chatRepository.saveChatSession(makeSession('stale-pinned', NOW - 40 * DAY, { pinned: true }))
    await chatRepository.saveChatSession(makeSession('fresh', NOW - 1 * DAY))

    const removed = await chatRepository.pruneChatSessions(NOW - 30 * DAY)
    expect(removed).toBe(1)

    const sessions = await chatRepository.loadChatSessions()
    expect(sessions.map((session) => session.id).sort()).toEqual(['fresh', 'stale-pinned'])

    const db = await storage.getStorage()
    const fts = await db.get('SELECT COUNT(*) AS total FROM chat_messages_fts WHERE session_id = ?', ['stale'])
    expect(Number(fts.total)).toBe(0)
  })

  it('removes expired activity events only', async () => {
    const db = await storage.getStorage()
    const insertEvent = (id, title, ts) =>
      db.run(
        `INSERT INTO activity_events (id, kind, title, body, route, ref_id, status, duration, created_at, updated_at)
         VALUES (?, 'query', ?, '', '', '', 'success', 0, ?, ?)`,
        [id, title, ts, ts]
      )
    await insertEvent('old-event', '旧活动', NOW - 120 * DAY)
    await insertEvent('new-event', '新活动', NOW - 1 * DAY)

    const removed = await activityEvents.pruneActivityEventsBefore(NOW - 90 * DAY)
    expect(removed).toBe(1)

    const rows = await db.all('SELECT title FROM activity_events ORDER BY created_at DESC')
    expect(rows.map((row) => row.title)).toEqual(['新活动'])
  })

  it('removes expired clipboard entries (keeping pinned) and audit records', async () => {
    const db = await storage.getStorage()
    const clipboardRepository = await import('../src/main/services/sqlite/clipboardRepository')
    const auditRepository = await import('../src/main/services/sqlite/auditRepository')

    const insertClipboard = (id, updatedAt, pinned = 0) =>
      db.run(
        'INSERT INTO clipboard_history (id, payload, preview, pinned, size, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          id,
          JSON.stringify({ type: 'text', text: id, createdAt: updatedAt, updatedAt }),
          id,
          pinned,
          id.length,
          updatedAt,
          updatedAt
        ]
      )
    await insertClipboard('clip-old', NOW - 120 * DAY)
    await insertClipboard('clip-pinned', NOW - 120 * DAY, 1)
    await insertClipboard('clip-new', NOW - 1 * DAY)

    expect(await clipboardRepository.pruneClipboardEntriesBefore(NOW - 90 * DAY)).toBe(1)
    const rows = await db.all('SELECT id FROM clipboard_history ORDER BY id')
    expect(rows.map((row) => row.id)).toEqual(['clip-new', 'clip-pinned'])

    const insertAudit = (id, time) =>
      db.run(
        `INSERT INTO db_audit_log (id, connection, database_name, table_name, action, sql, success, duration, row_count, source, error, readonly_blocked, created_at, updated_at)
         VALUES (?, '', '', '', 'select', '', 1, 0, 0, '', '', 0, ?, ?)`,
        [id, time, time]
      )
    await insertAudit('audit-old', NOW - 400 * DAY)
    await insertAudit('audit-new', NOW - 1 * DAY)
    expect(await auditRepository.pruneAuditRecordsBefore(NOW - 180 * DAY)).toBe(1)
  })

  it('applies the configured policy and reports counts', async () => {
    await chatRepository.saveChatSession(makeSession('policy-stale', NOW - 60 * DAY))

    const report = await retention.applyRetentionPolicy({ now: NOW })
    expect(report.settings).toEqual({
      chat_days: 30,
      activity_days: 90,
      usage_days: 180,
      clipboard_days: 0,
      agent_days: 7,
      audit_days: 180
    })
    expect(report.chatSessions).toBe(1)
    expect(report.activityEvents).toBe(0)
    expect(report.usageEvents).toBe(0)

    const sessions = await chatRepository.loadChatSessions()
    expect(sessions.some((session) => session.id === 'policy-stale')).toBe(false)
  })
})
