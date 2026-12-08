import fs from 'node:fs'
import { log } from '../../utils/index'

// 崩溃自检采用「运行标记」：进程存活时标记存在，正常退出时清除。
// 下次启动若发现标记仍在，说明上次未正常退出，先跑 quick_check 再继续使用。

export function isMemoryDatabase(dbPath: string): boolean {
  return dbPath === ':memory:' || dbPath.startsWith('file:')
}

export function openMarkerPath(dbPath: string): string {
  return `${dbPath}.open`
}

export function hasOpenMarker(dbPath: string): boolean {
  if (isMemoryDatabase(dbPath)) return false
  return fs.existsSync(openMarkerPath(dbPath))
}

export function markDatabaseOpen(dbPath: string): void {
  if (isMemoryDatabase(dbPath)) return
  try {
    fs.writeFileSync(openMarkerPath(dbPath), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
  } catch (error: any) {
    log.warn(`写入 SQLite 运行标记失败：${error?.message || error}`)
  }
}

export function clearDatabaseOpenMarker(dbPath: string): void {
  if (isMemoryDatabase(dbPath)) return
  try {
    fs.rmSync(openMarkerPath(dbPath), { force: true })
  } catch {
    // 标记文件删除失败不影响数据，下次启动最多多跑一次 quick_check
  }
}

export function interpretQuickCheck(rows: any[] = []): { ok: boolean; value: string } {
  const first = rows[0]
  const value = first ? String(Object.values(first)[0] ?? '') : ''
  return { ok: value.toLowerCase() === 'ok', value }
}

export function snapshotCorruptDatabase(dbPath: string, now: () => Date = () => new Date()): string {
  if (isMemoryDatabase(dbPath)) return ''
  const stamp = now().toISOString().replace(/[:.]/g, '-')
  const base = `${dbPath}.corrupt-${stamp}`
  try {
    fs.copyFileSync(dbPath, base)
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(`${dbPath}${suffix}`)) fs.copyFileSync(`${dbPath}${suffix}`, `${base}${suffix}`)
    }
    log.warn(`已将疑似损坏的 SQLite 数据文件备份至 ${base}`)
    return base
  } catch (error: any) {
    log.warn(`备份疑似损坏的 SQLite 数据文件失败：${error?.message || error}`)
    return ''
  }
}
