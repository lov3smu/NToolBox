import {
  cancelWorkflowRun,
  deleteWorkflow,
  getWorkflowRun,
  getWorkflowState,
  listWorkflowRuns,
  runWorkflow,
  saveWorkflow
} from '../../../services/workflow'
import { WORKFLOW_NODE_TYPE_LABELS } from '../../../../shared/workflow'

function parseWorkflowParam(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
    } catch {
      return null
    }
  }
  return null
}

function summarizeRun(run) {
  const results = run?.results && typeof run.results === 'object' ? run.results : {}
  const nodes = Object.values(results) as any[]
  if (!nodes.length) return run?.error || `状态：${run?.status || 'unknown'}`
  return nodes
    .map((node) => {
      const marker =
        node.status === 'success'
          ? '✓'
          : node.status === 'skipped'
            ? '↷'
            : node.status === 'error'
              ? '✗'
              : node.status === 'running'
                ? '…'
                : '·'
      const label = WORKFLOW_NODE_TYPE_LABELS[node.type] || node.type
      const detail = node.status === 'success' ? node.output : node.error || node.status
      const clipped = String(detail || '').slice(0, 600)
      return `${marker} [${node.title || node.nodeId}] (${label}) ${clipped}`
    })
    .join('\n')
}

export default async function handler(params: any = {}, runtime: any = {}) {
  const action = String(params?.action || 'list').trim()
  try {
    if (action === 'list') {
      const state = await getWorkflowState()
      const workflows = state.workflows || []
      const runs = state.runs || []
      const content = workflows.length
        ? workflows
            .map(
              (workflow) =>
                `- ${workflow.name}（${workflow.id}）· ${workflow.nodes.length} 个节点${workflow.enabled ? '' : ' · 已停用'}`
            )
            .join('\n')
        : '还没有保存的工作流'
      return {
        success: true,
        content,
        metadata: { action, workflows, runs: runs.slice(0, 10) }
      }
    }

    if (action === 'save') {
      const workflow = parseWorkflowParam(params.workflow)
      if (!workflow) return { success: false, error: '缺少有效的 workflow 定义对象' }
      const result = await saveWorkflow(workflow)
      if (!result.success) return result
      return {
        success: true,
        content: `工作流已保存：${result.workflow.name}（${result.workflow.id}）`,
        metadata: { action, workflow: result.workflow }
      }
    }

    if (action === 'run') {
      const id = String(params.workflow_id || params.id || '').trim()
      if (!id) return { success: false, error: '缺少 workflow_id' }
      const workspace = typeof params.workspace === 'string' ? params.workspace.trim() : runtime?.workspacePath || ''
      const result = await runWorkflow({ id, input: params.input, workspace })
      const run = result.run || null
      if (!result.success) {
        return {
          success: false,
          error: result.error || '工作流执行失败',
          content: run ? summarizeRun(run) : '',
          metadata: { action, run }
        }
      }
      return {
        success: true,
        content: summarizeRun(run),
        metadata: { action, run }
      }
    }

    if (action === 'runs') {
      const runs = await listWorkflowRuns({
        workflowId: params.workflow_id,
        limit: params.limit
      })
      const content = runs.length
        ? runs
            .map(
              (run) =>
                `- ${run.id} · ${run.workflowName || run.workflowId} · ${run.status} · ${new Date(run.startedAt || run.createdAt).toLocaleString()}`
            )
            .join('\n')
        : '暂无运行记录'
      return { success: true, content, metadata: { action, runs } }
    }

    if (action === 'get') {
      const id = String(params.run_id || params.workflow_id || '').trim()
      if (!id) return { success: false, error: '缺少 run_id' }
      const result = await getWorkflowRun(id)
      if (!result.success) return result
      return {
        success: true,
        content: summarizeRun(result.run),
        metadata: { action, run: result.run }
      }
    }

    if (action === 'delete') {
      const id = String(params.workflow_id || params.id || '').trim()
      if (!id) return { success: false, error: '缺少 workflow_id' }
      const result = await deleteWorkflow(id)
      if (!result.success) return result
      return { success: true, content: `工作流已删除：${id}`, metadata: { action, workflowId: id } }
    }

    if (action === 'cancel') {
      const id = String(params.run_id || '').trim()
      if (!id) return { success: false, error: '缺少 run_id' }
      return cancelWorkflowRun(id)
    }

    return { success: false, error: `不支持的 action：${action}` }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
