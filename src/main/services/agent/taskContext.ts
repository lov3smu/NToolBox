import { loadHttpClientState } from '../sqlite/httpClientRepository'
import { getConfig } from '../config'
import { getWorkspaceInfo } from './workspace'
import { normalizeAgentTaskMeta } from '../../../shared/agentTask'

function clip(value, max = 80) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function taskStatusLabel(status) {
  return (
    {
      draft: '草稿',
      ready: '待运行',
      running: '运行中',
      completed: '已完成',
      failed: '失败',
      cancelled: '已取消'
    }[status] || status
  )
}

export function formatTaskContextBlock({ task = null, git = null, database = [], http = null } = {}) {
  const meta = normalizeAgentTaskMeta(task)
  const lines = []
  if (meta.goal) lines.push(`任务目标：${clip(meta.goal, 300)}`)
  if (meta.status) lines.push(`任务状态：${taskStatusLabel(meta.status)}`)
  if (git?.isGit) {
    lines.push(`Git：${clip(git.branch || 'detached', 80)}，${Number(git.changes) || 0} 个变更`)
  }
  const connectionNames = database
    .map((item) => clip(item?.name, 40))
    .filter(Boolean)
    .slice(0, 5)
  if (connectionNames.length) lines.push(`数据库连接：${connectionNames.join('、')}`)
  const collections = Array.isArray(http?.collections) ? http.collections : []
  if (collections.length) {
    const names = collections
      .map((item) => clip(item?.name, 40))
      .filter(Boolean)
      .slice(0, 5)
    lines.push(`HTTP 集合：${names.join('、')}`)
  }
  if (meta.history.length) {
    const previous = [...meta.history].reverse().find((item) => item.goal || item.status)
    if (previous) lines.push(`上一状态：${clip(previous.goal, 120) || '未命名'} / ${taskStatusLabel(previous.status)}`)
  }
  if (!lines.length) return ''
  return `\n\n<task_context>\n${lines.join('\n')}\n</task_context>`
}

export async function buildTaskContextBlock(workspacePath, taskContext) {
  try {
    const config = getConfig()
    const database = Array.isArray(config?.database?.connections) ? config.database.connections : []
    const [git, httpState] = await Promise.all([
      workspacePath ? getWorkspaceInfo(workspacePath) : Promise.resolve(null),
      loadHttpClientState().catch(() => null)
    ])
    return formatTaskContextBlock({
      task: taskContext,
      git: git?.success ? git : null,
      database,
      http: httpState
    })
  } catch {
    return ''
  }
}
