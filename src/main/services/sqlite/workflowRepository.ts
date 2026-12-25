import { getStorage } from './index'
import { clampLimit, createWriteQueue, insertStatement, retentionStatement } from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'
import { normalizeWorkflow, WORKFLOW_LIMITS } from '../../../shared/workflow'

const DEFAULT_LIMIT = 50
const MAX_LIMIT = 200
const enqueue = createWriteQueue()

function parseWorkflowRow(row) {
  let nodes = []
  try {
    const parsed = JSON.parse(row.nodes_json)
    if (Array.isArray(parsed)) nodes = parsed
  } catch {
    nodes = []
  }
  return normalizeWorkflow({
    id: row.id,
    name: row.name,
    description: row.description,
    enabled: Boolean(Number(row.enabled)),
    nodes,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  })
}

function parseWorkflowRunRow(row) {
  let workflow = null
  try {
    const parsed = JSON.parse(row.workflow_json)
    if (parsed && typeof parsed === 'object') workflow = parsed
  } catch {
    workflow = null
  }
  let results = {}
  try {
    const parsed = JSON.parse(row.results_json)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) results = parsed
  } catch {
    results = {}
  }
  return {
    id: row.id,
    workflowId: row.workflow_id,
    workflowName: row.workflow_name,
    status: row.status,
    input: row.input,
    workflow,
    results,
    error: row.error || '',
    durationMs: Number(row.duration_ms) || 0,
    startedAt: Number(row.started_at) || 0,
    endedAt: Number(row.ended_at) || 0,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

export async function listWorkflowRecords() {
  const db = await getStorage()
  const rows = await db.all(`SELECT * FROM workflows ORDER BY updated_at DESC LIMIT ?`, [WORKFLOW_LIMITS.maxWorkflows])
  return rows.map(parseWorkflowRow)
}

export async function getWorkflowRecord(id) {
  const db = await getStorage()
  const row = await db.get(`SELECT * FROM workflows WHERE id = ?`, [String(id || '')])
  return row ? parseWorkflowRow(row) : null
}

export async function saveWorkflowRecord(workflow) {
  return enqueue(async () => {
    const db = await getStorage()
    const normalized = normalizeWorkflow(workflow)
    const now = Date.now()
    normalized.updatedAt = now
    const row = {
      id: normalized.id,
      name: normalized.name,
      description: normalized.description,
      enabled: normalized.enabled ? 1 : 0,
      nodes_json: JSON.stringify(normalized.nodes),
      created_at: normalized.createdAt,
      updated_at: normalized.updatedAt
    }
    const statement = insertStatement('workflows', row, TABLE_COLUMNS.workflows, {
      conflict: 'id',
      update: TABLE_COLUMNS.workflows
    })
    await db.run(statement.sql, statement.params)
    return normalized
  })
}

export async function deleteWorkflowRecord(id) {
  return enqueue(async () => {
    const db = await getStorage()
    const result: any = await db.run(`DELETE FROM workflows WHERE id = ?`, [String(id || '')])
    return Number(result?.changes) || 0
  })
}

export async function countWorkflowRecords() {
  const db = await getStorage()
  const row = await db.get(`SELECT COUNT(*) AS total FROM workflows`)
  return Number(row?.total) || 0
}

export async function insertWorkflowRun(run) {
  return enqueue(async () => {
    const db = await getStorage()
    const now = Date.now()
    const row = {
      id: String(run.id || ''),
      workflow_id: String(run.workflowId || ''),
      workflow_name: String(run.workflowName || ''),
      status: String(run.status || 'running'),
      input: String(run.input || ''),
      workflow_json: JSON.stringify(run.workflow || {}),
      results_json: JSON.stringify(run.results || {}),
      error: String(run.error || ''),
      duration_ms: Number(run.durationMs) || 0,
      started_at: Number(run.startedAt) || now,
      ended_at: Number(run.endedAt) || 0,
      created_at: Number(run.createdAt) || now,
      updated_at: now
    }
    const statement = insertStatement('workflow_runs', row, TABLE_COLUMNS.workflow_runs, {
      conflict: 'id',
      update: TABLE_COLUMNS.workflow_runs
    })
    await db.run(statement.sql, statement.params)
    return parseWorkflowRunRow(row)
  })
}

export async function updateWorkflowRun(id, patch: any = {}) {
  return enqueue(async () => {
    const db = await getStorage()
    const now = Date.now()
    const fields: string[] = []
    const params: any[] = []
    if (patch.status !== undefined) {
      fields.push('status = ?')
      params.push(String(patch.status))
    }
    if (patch.results !== undefined) {
      fields.push('results_json = ?')
      params.push(JSON.stringify(patch.results || {}))
    }
    if (patch.error !== undefined) {
      fields.push('error = ?')
      params.push(String(patch.error))
    }
    if (patch.durationMs !== undefined) {
      fields.push('duration_ms = ?')
      params.push(Number(patch.durationMs) || 0)
    }
    if (patch.endedAt !== undefined) {
      fields.push('ended_at = ?')
      params.push(Number(patch.endedAt) || 0)
    }
    fields.push('updated_at = ?')
    params.push(now)
    params.push(String(id || ''))
    await db.run(`UPDATE workflow_runs SET ${fields.join(', ')} WHERE id = ?`, params)
    const row = await db.get(`SELECT * FROM workflow_runs WHERE id = ?`, [String(id || '')])
    return row ? parseWorkflowRunRow(row) : null
  })
}

export async function getWorkflowRunRecord(id) {
  const db = await getStorage()
  const row = await db.get(`SELECT * FROM workflow_runs WHERE id = ?`, [String(id || '')])
  return row ? parseWorkflowRunRow(row) : null
}

export async function listWorkflowRuns({ workflowId = '', limit = DEFAULT_LIMIT }: any = {}) {
  const db = await getStorage()
  const size = clampLimit(limit, DEFAULT_LIMIT, MAX_LIMIT)
  const id = String(workflowId || '').trim()
  const rows = id
    ? await db.all(`SELECT * FROM workflow_runs WHERE workflow_id = ? ORDER BY created_at DESC LIMIT ?`, [id, size])
    : await db.all(`SELECT * FROM workflow_runs ORDER BY created_at DESC LIMIT ?`, [size])
  return rows.map(parseWorkflowRunRow)
}

export async function clearWorkflowRuns({ workflowId = '' }: any = {}) {
  return enqueue(async () => {
    const db = await getStorage()
    const id = String(workflowId || '').trim()
    const result: any = id
      ? await db.run(`DELETE FROM workflow_runs WHERE workflow_id = ? AND status != 'running'`, [id])
      : await db.run(`DELETE FROM workflow_runs WHERE status != 'running'`)
    return Number(result?.changes) || 0
  })
}

export async function pruneWorkflowRuns({ keep = WORKFLOW_LIMITS.runRetention, workflowId = '' }: any = {}) {
  return enqueue(async () => {
    const db = await getStorage()
    const limit = Math.max(1, Math.floor(Number(keep)) || WORKFLOW_LIMITS.runRetention)
    const id = String(workflowId || '').trim()
    const statement = retentionStatement('workflow_runs', {
      orderBy: 'created_at DESC',
      limit,
      filter: "status != 'running'",
      filterParams: [],
      innerFilter: "status != 'running'",
      innerParams: []
    })
    let result: any
    if (!id) {
      result = await db.run(statement.sql, statement.params)
    } else {
      const scoped = retentionStatement('workflow_runs', {
        orderBy: 'created_at DESC',
        limit,
        filter: "status != 'running' AND workflow_id = ?",
        filterParams: [id],
        innerFilter: 'workflow_id = ?',
        innerParams: [id]
      })
      result = await db.run(scoped.sql, scoped.params)
    }
    return Number(result?.changes) || 0
  })
}
