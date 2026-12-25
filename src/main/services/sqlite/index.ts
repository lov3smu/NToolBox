import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'
import { SqliteClient } from './client'
import { traceStartup } from '../../utils/startupTrace'

let client = null
let opening = null
let generation = 0

export function getDatabasePath() {
  const override = String(process.env.NTB_SQLITE_PATH || '').trim()
  if (override) return override
  // 无 Electron app（vitest 等）时禁止落到 cwd，避免测试读写仓库内的真实开发库
  const base = typeof app?.getPath === 'function' ? app.getPath('userData') : os.tmpdir()
  const fileName = typeof app?.getPath === 'function' ? 'ntoolbox.db' : `ntoolbox-test-${process.pid}.db`
  return path.join(base, fileName)
}

function restrictDatabasePermissions(dbPath) {
  if (process.platform === 'win32') return
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.chmodSync(`${dbPath}${suffix}`, 0o600)
    } catch {
      // WAL/SHM 可能尚未创建
    }
  }
}

export async function getStorage() {
  if (client) return client
  if (!opening) {
    const current = generation
    opening = (async () => {
      traceStartup('sqlite:open:start')
      const dbPath = getDatabasePath()
      try {
        const instance = new SqliteClient(dbPath)
        await instance.open()
        traceStartup('sqlite:open:end', { mode: instance.mode })
        restrictDatabasePermissions(dbPath)
        if (current === generation) client = instance
        return instance
      } catch (error) {
        traceStartup('sqlite:open:failed')
        throw error
      }
    })().finally(() => {
      if (current === generation) opening = null
    })
  }
  return opening
}

export async function closeStorage() {
  generation += 1
  const pending = opening
  opening = null
  if (pending) {
    const late = await pending.catch(() => null)
    if (late) await late.close()
  }
  const current = client
  client = null
  if (current) await current.close()
}

export function getStorageMode() {
  return client?.mode || ''
}
