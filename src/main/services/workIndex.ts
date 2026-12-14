import { normalizeAgentTaskMeta } from '../../shared/agentTask'
import { WORK_SOURCES, normalizeWorkQuery, normalizeWorkStatus, normalizeWorkSummary } from '../../shared/work'
import { loadChatSessionMetaRows } from './sqlite/chatRepository'
import { listScheduledTasks } from './automation/scheduledTasks'
import { listAutomationRuns } from './sqlite/automationRepository'
import { t } from './i18n'

function latestAt(values) {
  return values.map((value) => Number(value) || 0).reduce((max, value) => Math.max(max, value), 0)
}

function chatWork(session) {
  const meta = normalizeAgentTaskMeta(session?.task)
  if (!meta.goal && !meta.status) return null
  const status = normalizeWorkStatus(meta.status || 'draft')
  return normalizeWorkSummary({
    source: 'chat',
    sourceId: session.id,
    title: session.title || meta.goal || t('未命名任务'),
    status,
    trigger: 'manual',
    workspace: session.workspace || '',
    enabled: true,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt
  })
}

function scheduledWork(task) {
  const enabled = task?.enabled !== false
  const status = enabled ? normalizeWorkStatus(task?.lastStatus || 'ready') : 'disabled'
  return normalizeWorkSummary({
    source: 'scheduled',
    sourceId: task.id,
    title: task.name || t('未命名任务'),
    status,
    trigger: 'schedule',
    workspace: task.workspace || '',
    enabled,
    createdAt: task.createdAt,
    updatedAt: latestAt([task.lastRunAt, task.updatedAt, task.createdAt])
  })
}

function automationWork(run) {
  if (!run?.id) return null
  return normalizeWorkSummary({
    source: 'automation',
    sourceId: run.id,
    title: run.ruleName || t('本地自动化'),
    status: normalizeWorkStatus(run.status || 'ready'),
    trigger: 'event',
    workspace: '',
    enabled: true,
    createdAt: run.createdAt,
    updatedAt: latestAt([run.endedAt, run.startedAt, run.createdAt])
  })
}

function sortWorks(items) {
  return [...items].sort((a, b) => {
    const byTime = (b.updatedAt || 0) - (a.updatedAt || 0)
    return byTime !== 0 ? byTime : b.id.localeCompare(a.id)
  })
}

export async function listWork(options: any = {}) {
  const query = normalizeWorkQuery(options)
  const [chatResult, scheduledResult, automationResult] = await Promise.allSettled([
    loadChatSessionMetaRows(),
    listScheduledTasks(),
    listAutomationRuns({ limit: 100 })
  ])

  const chatItems = (chatResult.status === 'fulfilled' && Array.isArray(chatResult.value) ? chatResult.value : [])
    .filter((session) => session && !session.archived)
    .map(chatWork)
    .filter(Boolean)
  const scheduledItems =
    scheduledResult.status === 'fulfilled' && Array.isArray(scheduledResult.value?.tasks)
      ? scheduledResult.value.tasks.map(scheduledWork).filter(Boolean)
      : []
  const automationItems =
    automationResult.status === 'fulfilled' && Array.isArray(automationResult.value)
      ? automationResult.value.map(automationWork).filter(Boolean)
      : []

  const counts = {
    chat: chatItems.length,
    scheduled: scheduledItems.length,
    automation: automationItems.length
  }
  const all = [...chatItems, ...scheduledItems, ...automationItems]
  const scoped = query.source ? all.filter((item) => item.source === query.source) : all
  return {
    success: true,
    items: sortWorks(scoped).slice(query.offset, query.offset + query.limit),
    total: scoped.length,
    offset: query.offset,
    counts,
    sources: [...WORK_SOURCES],
    generatedAt: Date.now()
  }
}
