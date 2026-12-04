import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-storage-stats-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let storage
let chatRepository
let storageStats

beforeAll(async () => {
  storage = await import('../src/main/services/sqlite/index.js')
  chatRepository = await import('../src/main/services/sqlite/chatRepository.js')
  storageStats = await import('../src/main/services/storageStats.js')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function makeSession(id, messages) {
  return {
    id,
    title: `会话 ${id}`,
    provider: 'bailian',
    model: 'qwen-max',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    messages
  }
}

describe('存储统计', () => {
  it('返回数据库体积、数据表与会话占用', async () => {
    await chatRepository.saveChatSession(
      makeSession('s1', [
        { role: 'user', content: '你好' },
        { role: 'assistant', content: '你好，有什么可以帮你？' }
      ])
    )
    await chatRepository.saveChatSession(makeSession('s2', [{ role: 'user', content: '第二条会话' }]))

    const stats = await storageStats.getStorageStats()
    expect(stats.success).toBe(true)
    expect(stats.database.path.endsWith('ntoolbox.db')).toBe(true)
    expect(stats.database.size).toBeGreaterThan(0)
    expect(stats.pages.pageSize).toBeGreaterThan(0)

    const tables = stats.tables.map((table) => table.name)
    expect(tables).toContain('chat_sessions')
    expect(tables).toContain('chat_messages')
    expect(tables).toContain('chat_messages_fts')
    expect(tables.some((name) => name.startsWith('chat_messages_fts_'))).toBe(false)
    expect(tables).toContain('knowledge_files_fts')
    expect(tables.some((name) => name.startsWith('knowledge_files_fts_'))).toBe(false)

    const session = stats.sessions.find((item) => item.id === 's1')
    expect(session).toEqual(expect.objectContaining({ title: '会话 s1', messages: 2 }))
    expect(session.bytes).toBeGreaterThan(0)
  })

  it('按会话清理消息并同步全文索引', async () => {
    expect(await chatRepository.clearChatSessionMessages('s1')).toBe(true)

    const sessions = await chatRepository.loadChatSessions()
    expect(sessions.find((item) => item.id === 's1').messages).toHaveLength(0)
    expect(sessions.find((item) => item.id === 's2').messages).toHaveLength(1)

    const db = await storage.getStorage()
    const fts = await db.get('SELECT COUNT(*) AS total FROM chat_messages_fts WHERE session_id = ?', ['s1'])
    expect(Number(fts.total)).toBe(0)

    const stats = await storageStats.getStorageStats()
    expect(stats.sessions.some((item) => item.id === 's1')).toBe(false)
  })

  it('整理数据库后返回最新统计', async () => {
    const stats = await storageStats.vacuumStorage()
    expect(stats.success).toBe(true)
    expect(stats.pages.freePages).toBe(0)
  })
})
