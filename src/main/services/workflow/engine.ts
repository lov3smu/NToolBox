import {
  evaluateWorkflowWhen,
  renderWorkflowTemplate,
  validateWorkflow,
  WORKFLOW_LIMITS
} from '../../../shared/workflow.js'

export type WorkflowNodeResult = {
  nodeId: string
  title: string
  type: string
  status: 'pending' | 'running' | 'success' | 'error' | 'skipped'
  output: string
  error: string
  attempts: number
  durationMs: number
  startedAt: number
  endedAt: number
  metadata?: any
}

function initialResults(workflow) {
  const results: Record<string, WorkflowNodeResult> = {}
  for (const node of workflow.nodes || []) {
    results[node.id] = {
      nodeId: node.id,
      title: node.title,
      type: node.type,
      status: 'pending',
      output: '',
      error: '',
      attempts: 0,
      durationMs: 0,
      startedAt: 0,
      endedAt: 0
    }
  }
  return results
}

function resolveNodeInput(node: any, workflowInput: string, results: Record<string, WorkflowNodeResult>) {
  const outputs: Record<string, string> = {}
  for (const [id, entry] of Object.entries(results)) {
    if (entry && entry.status === 'success') outputs[id] = entry.output
  }
  const deps = Array.isArray(node.dependsOn) ? node.dependsOn : []
  const prev =
    deps.length === 1
      ? (outputs[deps[0]] ?? '')
      : deps.length > 1
        ? deps
            .map((id) => outputs[id] ?? '')
            .filter(Boolean)
            .join('\n\n')
        : workflowInput
  if (node.inputTemplate) {
    return renderWorkflowTemplate(node.inputTemplate, {
      input: workflowInput,
      workflowInput,
      prev,
      nodes: outputs,
      results
    })
  }
  if (Array.isArray(node.dependsOn) && node.dependsOn.length > 0) {
    if (node.dependsOn.length === 1) return outputs[node.dependsOn[0]] ?? ''
    return node.dependsOn
      .map((id) => `[${id}]\n${outputs[id] ?? ''}`)
      .filter(Boolean)
      .join('\n\n')
  }
  return workflowInput
}

function withTimeout(promise, timeoutMs, onTimeout?: () => void) {
  let timer: any = null
  return new Promise((resolve, reject) => {
    let settled = false
    timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        onTimeout?.()
      } catch {
        // ignore timeout hook failures
      }
      reject(new Error(`节点执行超时（${Math.round(timeoutMs / 1000)} 秒）`))
    }, timeoutMs)
    Promise.resolve(promise).then(
      (value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

function serializeOutput(value) {
  if (typeof value === 'string') return value.slice(0, WORKFLOW_LIMITS.outputLength)
  if (value === undefined || value === null) return ''
  try {
    return JSON.stringify(value).slice(0, WORKFLOW_LIMITS.outputLength)
  } catch {
    return String(value).slice(0, WORKFLOW_LIMITS.outputLength)
  }
}

export function effectiveDependencies(node: any): string[] {
  const deps = new Set<string>(Array.isArray(node?.dependsOn) ? node.dependsOn : [])
  if (node?.when?.nodeId) deps.add(node.when.nodeId)
  return [...deps]
}

export async function runWorkflowDag({ workflow, input = '', runNode, shouldStop, concurrency, onResults }: any) {
  const validation = validateWorkflow(workflow)
  if (!validation.ok) {
    return { status: 'error', error: validation.error, results: initialResults(workflow || {}) }
  }
  const results = initialResults(workflow)
  const stopRequested = () => (typeof shouldStop === 'function' ? Boolean(shouldStop()) : false)
  const limit = Math.min(
    WORKFLOW_LIMITS.maxConcurrency,
    Math.max(1, Math.floor(Number(concurrency) || WORKFLOW_LIMITS.maxConcurrency))
  )
  const notify = () => {
    if (typeof onResults === 'function') {
      try {
        onResults(JSON.parse(JSON.stringify(results)))
      } catch {
        // ignore callback errors
      }
    }
  }
  const terminal = (status) => status === 'success' || status === 'error' || status === 'skipped'
  const active = new Map<string, Promise<void>>()

  async function executeNode(node) {
    const entry = results[node.id]
    const startedAt = Date.now()
    entry.status = 'running'
    entry.startedAt = startedAt
    entry.attempts = 0
    notify()
    const resolvedInput = resolveNodeInput(node, input, results)
    let lastError = ''
    for (let attempt = 0; attempt <= (Number(node.retries) || 0); attempt += 1) {
      if (stopRequested()) {
        entry.status = 'skipped'
        entry.error = '已取消'
        entry.endedAt = Date.now()
        entry.durationMs = entry.endedAt - startedAt
        notify()
        return
      }
      entry.attempts = attempt + 1
      notify()
      try {
        const timeoutMs = Math.max(1, Number(node.timeoutSec) || 60) * 1000
        const outcome: any = await withTimeout(
          Promise.resolve(
            runNode({
              node,
              input: resolvedInput,
              workflowInput: input,
              results,
              shouldStop: stopRequested
            })
          ),
          timeoutMs
        )
        if (outcome && outcome.success === false) throw new Error(outcome.error || '节点执行失败')
        entry.status = 'success'
        entry.output = serializeOutput(outcome?.output ?? outcome?.content ?? outcome)
        entry.error = ''
        if (outcome?.metadata && typeof outcome.metadata === 'object') entry.metadata = outcome.metadata
        entry.endedAt = Date.now()
        entry.durationMs = entry.endedAt - startedAt
        notify()
        return
      } catch (error) {
        lastError = error?.message || String(error)
        entry.error = lastError
      }
    }
    entry.status = 'error'
    entry.error = lastError || '节点执行失败'
    entry.endedAt = Date.now()
    entry.durationMs = entry.endedAt - startedAt
    notify()
  }

  function skipNode(node, reason = '') {
    const entry = results[node.id]
    entry.status = 'skipped'
    entry.error = reason
    entry.endedAt = Date.now()
    entry.durationMs = 0
  }

  for (;;) {
    if (stopRequested()) {
      for (const node of workflow.nodes) {
        const entry = results[node.id]
        if (entry.status === 'pending') skipNode(node, '已取消')
      }
      notify()
      return { status: 'cancelled', error: '运行已取消', results }
    }

    let progressed = false
    for (const node of workflow.nodes) {
      if (results[node.id].status !== 'pending') continue
      const deps = effectiveDependencies(node)
      if (!deps.every((id) => results[id] && terminal(results[id].status))) continue
      progressed = true
      const depEntries = deps.map((id) => results[id])
      if (depEntries.some((entry) => entry.status === 'error' || entry.status === 'skipped')) {
        skipNode(node, '依赖节点未成功完成')
        continue
      }
      if (!evaluateWorkflowWhen(node.when, results)) {
        skipNode(node, '未满足执行条件')
        continue
      }
      const task = executeNode(node).finally(() => {
        active.delete(node.id)
      })
      active.set(node.id, task)
      notify()
      if (active.size >= limit) break
    }
    if (progressed) {
      if (active.size === 0) continue
    }
    if (active.size === 0) {
      const pending = workflow.nodes.filter((node) => results[node.id].status === 'pending')
      if (pending.length === 0) break
      for (const node of pending) skipNode(node, '无法满足依赖顺序')
      notify()
      break
    }
    await Promise.race([...active.values()])
  }

  const failed = workflow.nodes.filter((node) => results[node.id].status === 'error')
  const status = failed.length > 0 ? 'error' : 'success'
  const error = failed.length > 0 ? `${failed[0].title || failed[0].id}：${results[failed[0].id].error}` : ''
  notify()
  return { status, error, results }
}
