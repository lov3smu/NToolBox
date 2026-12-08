import { t } from '@/i18n'
import { joinPath } from '@/utils/path'

const ARTIFACT_ACTIONS = new Set(['write', 'append', 'mkdir', 'copy', 'move'])

export function hostnameOf(url) {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

export function parseToolArgs(value) {
  if (!value) return {}
  if (typeof value === 'object') return value
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function collectToolRuns(sessionList) {
  const runs: any[] = []
  for (const session of sessionList) {
    const sessionRuns: any[] = []
    ;(session.messages || []).forEach((message, messageIndex) => {
      for (const [stepIndex, step] of (message.steps || []).entries()) {
        if (!step || !step.name) continue
        sessionRuns.push({
          ...step,
          key: `${session.id}-${messageIndex}-${step.id || stepIndex}`,
          statusText:
            step.statusText ||
            (step.status === 'running' ? t('执行中') : step.status === 'error' ? t('失败') : t('完成'))
        })
      }
    })
    runs.push(...sessionRuns.reverse())
  }
  return runs
}

export function collectArtifacts(runs, workspace) {
  const artifacts = new Map()
  for (const run of runs) {
    const meta = run.metadata && typeof run.metadata === 'object' ? run.metadata : null
    const action = meta?.action || ''
    let relative = meta && ARTIFACT_ACTIONS.has(action) ? meta.destination || meta.path : ''
    if (!relative) {
      const match = String(run.result || '').match(/(?:已写入|已追加|已创建目录|已复制|已移动)：([^（\n]+)/)
      if (!match) continue
      relative = match[1].split('->').pop().trim()
    }
    if (!relative || relative === '.') continue
    const parts = relative.split(/[\\/]+/).filter(Boolean)
    if (parts.length === 0) continue
    const key = parts.join('/')
    if (artifacts.has(key)) continue
    artifacts.set(key, {
      key: `file:${key}`,
      type: 'file',
      label: parts[parts.length - 1],
      detail: key,
      path: relative,
      target: workspace ? joinPath(workspace, parts) : ''
    })
  }
  return [...artifacts.values()]
}

export function collectWebPages(runs) {
  const pages = new Map()
  for (const run of runs) {
    const meta = run.metadata && typeof run.metadata === 'object' ? run.metadata : null
    const args = parseToolArgs(run.arguments)
    const url = meta?.finalUrl || meta?.url || (run.name === 'web-fetch' ? args.url : '')
    if (!url || typeof url !== 'string') continue
    if (pages.has(url)) continue
    const host = hostnameOf(url)
    pages.set(url, {
      key: `web:${url}`,
      type: 'web',
      label: meta?.title || host || url,
      detail: host || url,
      url,
      target: url
    })
  }
  return [...pages.values()]
}

export function collectSubagents(runs) {
  return runs
    .filter((run) => run.name === 'subagent')
    .map((run) => {
      const args = parseToolArgs(run.arguments)
      const task = typeof args.task === 'string' ? args.task.trim() : ''
      return {
        key: run.key,
        status: run.status || 'done',
        statusText: run.statusText,
        task:
          task ||
          String(run.result || '')
            .trim()
            .slice(0, 80) ||
          t('子智能体任务'),
        duration: run.duration
      }
    })
}

export function collectSources(webPages, artifacts, sessionList) {
  const sources = [...webPages]
  const seen = new Set(sources.map((item) => item.key))
  for (const item of artifacts) {
    if (seen.has(item.key)) continue
    seen.add(item.key)
    sources.push(item)
  }
  for (const session of sessionList) {
    ;(session.messages || []).forEach((message, messageIndex) => {
      for (const [index, attachment] of (message.attachments || []).entries()) {
        const key = `attachment:${session.id}-${messageIndex}-${index}`
        if (seen.has(key)) continue
        seen.add(key)
        sources.push({
          key,
          type: 'attachment',
          label: attachment.name || t('附件'),
          detail: attachment.kind === 'image' ? t('图片附件') : t('文本附件'),
          target: ''
        })
      }
    })
  }
  return sources
}
