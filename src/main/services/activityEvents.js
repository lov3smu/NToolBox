import { getStorage } from './sqlite/index.js'
import { normalizeActivityEvent } from '../../shared/activity.js'

const RETENTION_COUNT = 500

let writeQueue = Promise.resolve()

function makeId() {
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export async function recordActivityEvent(input) {
  const event = normalizeActivityEvent(input)
  if (!event) return null
  const id = makeId()
  const task = writeQueue
    .catch(() => {})
    .then(async () => {
      const db = await getStorage()
      await db.run(
        `INSERT INTO activity_events (id, kind, title, body, route, ref_id, status, duration, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          event.kind,
          event.title,
          event.body,
          event.route,
          event.refId,
          event.status,
          event.duration,
          event.ts,
          event.ts
        ]
      )
      await db.run(
        `DELETE FROM activity_events WHERE id NOT IN (SELECT id FROM activity_events ORDER BY created_at DESC LIMIT ?)`,
        [RETENTION_COUNT]
      )
    })
  writeQueue = task.catch(() => {})
  return { id, ...event }
}
