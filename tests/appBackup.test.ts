import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-app-backup-'))
const dataRoot = path.join(tempRoot, 'data')
const configRoot = path.join(tempRoot, 'config')
const backupRoot = path.join(tempRoot, 'backups')
process.env.NTB_SQLITE_PATH = path.join(dataRoot, 'ntoolbox.db')

fs.mkdirSync(dataRoot, { recursive: true })
fs.mkdirSync(configRoot, { recursive: true })
fs.mkdirSync(backupRoot, { recursive: true })

vi.mock('electron', () => ({
  app: { getPath: () => dataRoot, getVersion: () => '9.9.9', relaunch: vi.fn(), exit: vi.fn() }
}))

vi.mock('../src/main/utils/path.js', () => ({
  getConfigDir: () => configRoot,
  getDataDir: () => dataRoot
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let storage
let chatRepository
let appBackup

beforeAll(async () => {
  storage = await import('../src/main/services/sqlite/index')
  chatRepository = await import('../src/main/services/sqlite/chatRepository')
  appBackup = await import('../src/main/services/appBackup')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function session(id, content) {
  return {
    id,
    title: `会话 ${id}`,
    provider: 'bailian',
    model: 'qwen-max',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    messages: [{ role: 'user', content }]
  }
}

function readDbRows(file) {
  const db = new Database(file, { readonly: true })
  try {
    return db
      .prepare('SELECT id FROM chat_messages ORDER BY id')
      .all()
      .map((row) => row.id)
  } finally {
    db.close()
  }
}

function readFileOrEmpty(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

let backupDir = ''

describe('应用级备份', () => {
  it('拒绝无效的目标目录', async () => {
    const missing = await appBackup.createAppBackup(path.join(tempRoot, 'missing'))
    expect(missing.success).toBe(false)
    const relative = await appBackup.createAppBackup('relative/path')
    expect(relative.success).toBe(false)
  })

  it('创建备份包含数据库快照、配置与用户数据', async () => {
    await chatRepository.saveChatSession(session('m1', '备份前消息'))
    fs.writeFileSync(path.join(configRoot, 'config.json'), JSON.stringify({ appearance: { language: 'zh-CN' } }))
    fs.writeFileSync(path.join(configRoot, '.dbkey'), 'key-material')
    fs.mkdirSync(path.join(dataRoot, 'memory'), { recursive: true })
    fs.writeFileSync(path.join(dataRoot, 'memory', 'knowledge.json'), '{"entries":[1]}')
    fs.writeFileSync(path.join(dataRoot, 'password-vault.json'), '{"version":2}')

    const created = await appBackup.createAppBackup(backupRoot)
    expect(created.success).toBe(true)
    backupDir = created.path
    expect(path.basename(backupDir).startsWith('ntoolbox-backup-')).toBe(true)

    const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, 'manifest.json'), 'utf8'))
    expect(manifest.type).toBe('ntoolbox-app-backup')
    expect(manifest.version).toBe(1)
    expect(manifest.appVersion).toBe('9.9.9')
    const entries = manifest.entries.map((entry) => entry.path)
    expect(entries).toContain('database/ntoolbox.db')
    expect(entries).toContain('config/config.json')
    expect(entries).toContain('config/.dbkey')
    expect(entries).toContain('data/password-vault.json')
    expect(entries).toContain('data/memory')
    for (const entry of manifest.entries) {
      expect(entry.sha256).toMatch(/^[a-f0-9]{64}$/)
    }
    expect(created.summary.hasDatabase).toBe(true)
    expect(created.summary.hasConfig).toBe(true)
    expect(created.summary.hasVault).toBe(true)
    expect(created.summary.fileCount).toBeGreaterThan(0)

    expect(readDbRows(path.join(backupDir, 'database', 'ntoolbox.db')).some((id) => id.startsWith('m1'))).toBe(true)
  })

  it('检查备份目录并拒绝无效目录', async () => {
    const inspected = await appBackup.inspectAppBackup(backupDir)
    expect(inspected.success).toBe(true)
    expect(inspected.summary.createdAt).toBeGreaterThan(0)
    expect(inspected.manifest.type).toBe('ntoolbox-app-backup')
    expect(inspected.integrity.checked).toBeGreaterThan(0)
    expect(inspected.integrity.skipped).toBe(0)
    expect(inspected.plan.overwrite).toBeGreaterThan(0)

    const missing = await appBackup.inspectAppBackup(path.join(backupRoot, 'missing'))
    expect(missing.success).toBe(false)

    const emptyDir = path.join(backupRoot, 'empty')
    fs.mkdirSync(emptyDir, { recursive: true })
    const empty = await appBackup.inspectAppBackup(emptyDir)
    expect(empty.success).toBe(false)
  })

  it('检测被篡改的备份文件', async () => {
    const created = await appBackup.createAppBackup(backupRoot)
    expect(created.success).toBe(true)
    fs.appendFileSync(path.join(created.path, 'config', 'config.json'), ' ')
    const inspected = await appBackup.inspectAppBackup(created.path)
    expect(inspected.success).toBe(false)
    expect(inspected.error).toContain('校验')
    fs.rmSync(created.path, { recursive: true, force: true })
  })

  it('拒绝来自未来版本的备份格式', async () => {
    const futureDir = path.join(backupRoot, 'future')
    fs.mkdirSync(futureDir, { recursive: true })
    fs.writeFileSync(
      path.join(futureDir, 'manifest.json'),
      JSON.stringify({ type: 'ntoolbox-app-backup', version: 99, entries: [{ path: 'data/memory', kind: 'dir' }] })
    )
    const result: any = await appBackup.inspectAppBackup(futureDir)
    expect(result.success).toBe(false)
    expect(result.error).toContain('版本')
  })
})

describe('应用级恢复', () => {
  it('恢复前必须检查备份目录', async () => {
    const result: any = await appBackup.restoreAppBackup()
    expect(result.success).toBe(false)
  })

  it('恢复数据库、配置与用户数据并保留安全副本', async () => {
    await chatRepository.saveChatSession(session('m2', '备份后消息'))
    fs.writeFileSync(path.join(configRoot, 'config.json'), JSON.stringify({ appearance: { language: 'en-US' } }))
    fs.writeFileSync(path.join(dataRoot, 'memory', 'knowledge.json'), '{"entries":[2]}')
    fs.mkdirSync(path.join(dataRoot, 'mcp'), { recursive: true })
    fs.writeFileSync(path.join(dataRoot, 'mcp', 'audit.jsonl'), '{"tool":"x"}')

    const inspected = await appBackup.inspectAppBackup(backupDir)
    expect(inspected.success).toBe(true)
    expect(inspected.plan.delete).toBeGreaterThan(0)
    expect(inspected.plan.items).toEqual(expect.arrayContaining([{ path: 'data/mcp', kind: 'dir', action: 'delete' }]))

    const result: any = await appBackup.restoreAppBackup()
    expect(result.success).toBe(true)
    expect(result.restartRequired).toBe(true)
    expect(result.safetyPath).toBeTruthy()
    expect(fs.existsSync(path.join(result.safetyPath, 'ntoolbox.db'))).toBe(true)
    const safetyRows = readDbRows(path.join(result.safetyPath, 'ntoolbox.db'))
    expect(safetyRows.some((id) => id.startsWith('m2'))).toBe(true)
    expect(fs.existsSync(path.join(result.safetyPath, 'config', 'config.json'))).toBe(true)

    const restoredRows = readDbRows(path.join(dataRoot, 'ntoolbox.db'))
    expect(restoredRows.some((id) => id.startsWith('m1'))).toBe(true)
    expect(restoredRows.some((id) => id.startsWith('m2'))).toBe(false)
    expect(JSON.parse(readFileOrEmpty(path.join(configRoot, 'config.json')))?.appearance?.language).toBe('zh-CN')
    expect(readFileOrEmpty(path.join(configRoot, '.dbkey'))).toBe('key-material')
    expect(readFileOrEmpty(path.join(dataRoot, 'password-vault.json'))).toBe('{"version":2}')
    expect(readFileOrEmpty(path.join(dataRoot, 'memory', 'knowledge.json'))).toBe('{"entries":[1]}')
    expect(fs.existsSync(path.join(dataRoot, 'mcp'))).toBe(false)

    const again = await appBackup.restoreAppBackup()
    expect(again.success).toBe(false)
  })
})

describe('自动备份', () => {
  it('按间隔触发并只保留指定数量的备份', async () => {
    const autoDir = path.join(tempRoot, 'auto-backups')
    fs.mkdirSync(autoDir, { recursive: true })
    const config = { app: { backup: { auto_enabled: true, directory: autoDir, keep: 3 } } }

    const first = await appBackup.runAutoBackup(config)
    expect(first.success).toBe(true)

    const second = await appBackup.runAutoBackup(config)
    expect(second.skipped).toBe(true)
    expect(second.reason).toBe('interval')

    const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
    for (let index = 0; index < 4; index += 1) {
      const fake = path.join(autoDir, `ntoolbox-backup-2020010${index + 1}-000000`)
      fs.mkdirSync(fake, { recursive: true })
      fs.utimesSync(fake, old, old)
    }

    const forced = await appBackup.runAutoBackup(config, { force: true })
    expect(forced.success).toBe(true)
    expect(forced.pruned.removed.length).toBeGreaterThan(0)
    const remaining = fs.readdirSync(autoDir).filter((name) => name.startsWith('ntoolbox-backup-'))
    expect(remaining).toHaveLength(3)
  })

  it('未启用或目录无效时跳过', async () => {
    expect(await appBackup.runAutoBackup({ app: { backup: { auto_enabled: false } } })).toEqual({
      success: false,
      skipped: true
    })
    const missing = await appBackup.runAutoBackup({
      app: { backup: { auto_enabled: true, directory: path.join(tempRoot, 'no-such-dir') } }
    })
    expect(missing.skipped).toBe(true)
    expect(missing.error).toContain('不存在')
  })
})
