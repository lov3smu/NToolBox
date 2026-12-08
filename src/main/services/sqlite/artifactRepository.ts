import { getStorage } from './index'
import { createWriteQueue, insertStatement } from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const RESULT_COLUMNS = TABLE_COLUMNS.tool_results
const SNAPSHOT_COLUMNS = TABLE_COLUMNS.tool_snapshots

const enqueue = createWriteQueue()

export async function recordToolResult(record) {
  if (!record || !record.id) return false
  const createdAt = Number(record.createdAt) || Date.now()
  const row: any = {
    id: String(record.id),
    request_id: String(record.requestId || ''),
    conversation_id: String(record.conversationId || ''),
    tool: String(record.tool || ''),
    bytes: Number(record.bytes) || 0,
    truncated: record.truncated ? 1 : 0,
    file_path: String(record.filePath || ''),
    created_at: createdAt,
    updated_at: createdAt
  }
  return enqueue(async () => {
    const db = await getStorage()
    const statement = insertStatement('tool_results', row, RESULT_COLUMNS, { conflict: 'id' })
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function recordSnapshot(record) {
  if (!record || !record.requestId) return false
  const createdAt = Number(record.createdAt) || Date.now()
  const row: any = {
    id: String(record.id || record.requestId),
    request_id: String(record.requestId),
    conversation_id: String(record.conversationId || ''),
    file_count: Number(record.fileCount) || 0,
    directory: String(record.directory || ''),
    created_at: createdAt,
    updated_at: createdAt
  }
  return enqueue(async () => {
    const db = await getStorage()
    const statement = insertStatement('tool_snapshots', row, SNAPSHOT_COLUMNS, {
      conflict: 'request_id',
      update: ['conversation_id', 'file_count', 'directory', 'created_at', 'updated_at']
    })
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function pruneArtifacts(cutoff) {
  const value = Number(cutoff)
  if (!Number.isFinite(value)) return
  const db = await getStorage()
  await Promise.all([
    db.run('DELETE FROM tool_results WHERE created_at < ?', [value]),
    db.run('DELETE FROM tool_snapshots WHERE created_at < ?', [value])
  ])
}
