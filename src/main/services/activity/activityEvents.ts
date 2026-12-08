import { normalizeActivityEvent } from '../../../shared/activity'
import { getStorage } from '.././sqlite/index'
import { createStorageWriter, insertStatement, makeId, retentionStatement } from '.././sqlite/repositoryKit'
import { TABLE_COLUMNS } from '.././sqlite/tableCatalog'

const RETENTION_COUNT = 500
const EVENT_COLUMNS = TABLE_COLUMNS.activity_events

const write = createStorageWriter()

export async function recordActivityEvent(input) {
  const event = normalizeActivityEvent(input)
  if (!event) return null
  const id = makeId('act')
  write(async (db) => {
    const insert = insertStatement(
      'activity_events',
      {
        id,
        kind: event.kind,
        title: event.title,
        body: event.body,
        route: event.route,
        ref_id: event.refId,
        status: event.status,
        duration: event.duration,
        created_at: event.ts,
        updated_at: event.ts
      },
      EVENT_COLUMNS
    )
    await db.run(insert.sql, insert.params)
    const prune = retentionStatement('activity_events', { orderBy: 'created_at DESC', limit: RETENTION_COUNT })
    await db.run(prune.sql, prune.params)
  }).catch(() => {})
  return { id, ...event }
}

export async function pruneActivityEventsBefore(cutoff) {
  const threshold = Number(cutoff)
  if (!Number.isFinite(threshold)) return 0
  const db = await getStorage()
  const result = await db.run('DELETE FROM activity_events WHERE created_at < ?', [threshold])
  return Number(result?.changes) || 0
}
