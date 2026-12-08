// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { getStorage } from './index'
import {
  clampLimit,
  countRows,
  createWriteQueue,
  insertStatement,
  parseJsonObject,
  retentionStatement
} from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const DEFAULT_LIMIT = 50
const MAX_LIMIT = 200
// 建单时只写入基础列，其余列保持表默认值，完成/认领时再更新
const RUN_DEFAULTED_FIELDS = ['result', 'error', 'duration_ms', 'started_at', 'ended_at']
const RUN_COLUMNS = TABLE_COLUMNS.automation_runs.filter((column) => !RUN_DEFAULTED_FIELDS.includes(column))

const enqueue = createWriteQueue()

function fromRow(row) {
  return {
    id: row.id,
    ruleId: row.rule_id,
    ruleName: row.rule_name,
    event: row.event,
    action: row.action,
    status: row.status,
    input: row.input,
    result: row.result,
    error: row.error,
    durationMs: Number(row.duration_ms) || 0,
    createdAt: Number(row.created_at) || 0,
    startedAt: Number(row.started_at) || 0,
    endedAt: Number(row.ended_at) || 0
  }
}

export async function insertAutomationRun(run) {
  return enqueue(async () => {
    const db = await getStorage()
    const now = Date.now()
    const row = {
      id: String(run.id || ''),
      ruleId: String(run.ruleId || ''),
      ruleName: String(run.ruleName || ''),
      event: String(run.event || ''),
      action: String(run.action || ''),
      status: 'pending',
      input: String(run.input || ''),
      payload: JSON.stringify(run.payload && typeof run.payload === 'object' ? run.payload : {}),
      ruleJson: JSON.stringify(run.rule && typeof run.rule === 'object' ? run.rule : {}),
      createdAt: Number(run.createdAt) || now
    }
    const statement = insertStatement(
      'automation_runs',
      {
        id: row.id,
        rule_id: row.ruleId,
        rule_name: row.ruleName,
        event: row.event,
        action: row.action,
        status: row.status,
        input: row.input,
        payload: row.payload,
        rule_json: row.ruleJson,
        created_at: row.createdAt,
        updated_at: now
      },
      RUN_COLUMNS
    )
    await db.run(statement.sql, statement.params)
    return { ...row, result: '', error: '', durationMs: 0, startedAt: 0, endedAt: 0 }
  })
}

export async function claimNextAutomationRun() {
  return enqueue(async () => {
    const db = await getStorage()
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const row = await db.get(`SELECT * FROM automation_runs WHERE status = 'pending' ORDER BY created_at ASC LIMIT 1`)
      if (!row) return null
      const now = Date.now()
      const result = await db.run(
        `UPDATE automation_runs SET status = 'running', started_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'`,
        [now, now, row.id]
      )
      if (Number(result?.changes) > 0) {
        return {
          ...fromRow(row),
          status: 'running',
          startedAt: now,
          payload: parseJsonObject(row.payload),
          rule: parseJsonObject(row.rule_json)
        }
      }
    }
    return null
  })
}

export async function finishAutomationRun(id, { status, result = '', error = '', durationMs = 0 } = {}) {
  return enqueue(async () => {
    const db = await getStorage()
    const now = Date.now()
    await db.run(
      `UPDATE automation_runs SET status = ?, result = ?, error = ?, duration_ms = ?, ended_at = ?, updated_at = ? WHERE id = ?`,
      [status, String(result || ''), String(error || ''), Number(durationMs) || 0, now, now, String(id)]
    )
    return true
  })
}

export async function listAutomationRuns({ limit } = {}) {
  const db = await getStorage()
  const rows = await db.all(`SELECT * FROM automation_runs ORDER BY created_at DESC LIMIT ?`, [
    clampLimit(limit, DEFAULT_LIMIT, MAX_LIMIT)
  ])
  return rows.map(fromRow)
}

export async function countPendingAutomationRuns() {
  const db = await getStorage()
  return countRows(db, 'automation_runs', "WHERE status IN ('pending', 'running')")
}

export async function clearAutomationRuns() {
  return enqueue(async () => {
    const db = await getStorage()
    const result = await db.run(`DELETE FROM automation_runs WHERE status IN ('success', 'error')`)
    return Number(result?.changes) || 0
  })
}

export async function pruneAutomationRuns({ keep = 500 } = {}) {
  return enqueue(async () => {
    const db = await getStorage()
    const limit = Math.max(1, Math.floor(Number(keep)) || 500)
    const statement = retentionStatement('automation_runs', {
      orderBy: 'created_at DESC',
      limit,
      filter: "status IN ('success', 'error')",
      innerFilter: ''
    })
    const result = await db.run(statement.sql, statement.params)
    return Number(result?.changes) || 0
  })
}
