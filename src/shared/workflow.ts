import { HTTP_METHODS } from './httpClient.js'
import { normalizeRecipeSteps, RECIPE_LIMITS } from './recipes.js'

export const WORKFLOW_LIMITS = Object.freeze({
  maxWorkflows: 50,
  nameLength: 60,
  descriptionLength: 200,
  maxNodes: 20,
  nodeIdLength: 40,
  nodeTitleLength: 60,
  inputTemplateLength: 4000,
  promptLength: RECIPE_LIMITS.promptLength,
  textLength: 100000,
  outputLength: 20000,
  runRetention: 200,
  runListLimit: 50,
  maxRetries: 3,
  minTimeoutSec: 1,
  maxTimeoutSec: 600,
  maxConcurrency: 4,
  maxRunInput: 20000,
  maxResultsLength: 400000
})

export const WORKFLOW_NODE_TYPES = Object.freeze(['recipe', 'ai', 'http', 'agent', 'condition'])
export const WORKFLOW_NODE_TYPE_LABELS = Object.freeze({
  recipe: 'Recipe',
  ai: 'AI',
  http: 'HTTP',
  agent: 'Agent',
  condition: '条件'
})
export const WORKFLOW_CONDITION_OPERATORS = Object.freeze([
  'contains',
  'not-contains',
  'equals',
  'not-equals',
  'empty',
  'not-empty',
  'regex'
])
export const WORKFLOW_APPROVAL_POLICIES = Object.freeze(['all', 'high-risk', 'auto'])
export const WORKFLOW_RUN_STATUSES = Object.freeze(['running', 'success', 'error', 'cancelled'])
export const WORKFLOW_NODE_STATUSES = Object.freeze(['pending', 'running', 'success', 'error', 'skipped'])

const NODE_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/
const TEMPLATE_PATTERN = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g

function clipText(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function normalizeText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function createWorkflowId() {
  return `wf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function createWorkflowRunId() {
  return `wfr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function createWorkflowNode(type = 'ai', index = 0) {
  const nodeType = WORKFLOW_NODE_TYPES.includes(type) ? type : 'ai'
  const base: any = {
    id: `node-${index + 1}`,
    title: WORKFLOW_NODE_TYPE_LABELS[nodeType] || nodeType,
    type: nodeType,
    dependsOn: [],
    retries: 0,
    timeoutSec: nodeType === 'agent' ? 180 : 60,
    inputTemplate: '',
    when: null,
    config: {}
  }
  if (nodeType === 'recipe') base.config = { recipeId: '', steps: [] }
  else if (nodeType === 'ai') base.config = { prompt: '' }
  else if (nodeType === 'http') base.config = { method: 'GET', url: '', headersText: '', body: '' }
  else if (nodeType === 'agent') base.config = { prompt: '', approvalPolicy: 'all', maxIterations: 6 }
  else base.config = { operator: 'not-empty', value: '' }
  return base
}

export function normalizeWorkflowNode(raw: any = {}, index = 0) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const type = WORKFLOW_NODE_TYPES.includes(source.type) ? source.type : 'ai'
  const id =
    typeof source.id === 'string' && NODE_ID_PATTERN.test(source.id.trim()) ? source.id.trim() : `node-${index + 1}`
  const title = normalizeText(source.title, WORKFLOW_LIMITS.nodeTitleLength) || id
  const dependsOn = Array.isArray(source.dependsOn)
    ? [
        ...new Set(
          source.dependsOn.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
        )
      ]
        .filter((item) => item !== id)
        .slice(0, WORKFLOW_LIMITS.maxNodes)
    : []
  const retriesRaw = Number(source.retries)
  const retries = Number.isFinite(retriesRaw)
    ? Math.min(WORKFLOW_LIMITS.maxRetries, Math.max(0, Math.floor(retriesRaw)))
    : 0
  const timeoutRaw = Number(source.timeoutSec)
  const timeoutSec = Number.isFinite(timeoutRaw)
    ? Math.min(WORKFLOW_LIMITS.maxTimeoutSec, Math.max(WORKFLOW_LIMITS.minTimeoutSec, Math.round(timeoutRaw)))
    : type === 'agent'
      ? 180
      : 60
  const inputTemplate = clipText(source.inputTemplate, WORKFLOW_LIMITS.inputTemplateLength)
  const whenSource = source.when && typeof source.when === 'object' ? source.when : null
  const when =
    whenSource && typeof whenSource.nodeId === 'string' && whenSource.nodeId.trim()
      ? {
          nodeId: whenSource.nodeId.trim(),
          ...(typeof whenSource.equals === 'string' ? { equals: whenSource.equals.slice(0, 500) } : {}),
          ...(typeof whenSource.notEquals === 'string' ? { notEquals: whenSource.notEquals.slice(0, 500) } : {})
        }
      : null

  const rawConfig = source.config && typeof source.config === 'object' ? source.config : {}
  let config: any
  if (type === 'recipe') {
    const recipeId = normalizeText(rawConfig.recipeId, 80)
    const steps = recipeId ? [] : normalizeRecipeSteps(rawConfig.steps)
    config = { recipeId, steps }
  } else if (type === 'ai') {
    config = { prompt: normalizeText(rawConfig.prompt, WORKFLOW_LIMITS.promptLength) }
  } else if (type === 'http') {
    const methodRaw = typeof rawConfig.method === 'string' ? rawConfig.method.trim().toUpperCase() : 'GET'
    config = {
      method: HTTP_METHODS.includes(methodRaw) ? methodRaw : 'GET',
      url: normalizeText(rawConfig.url, 2048),
      headersText: clipText(rawConfig.headersText, 8000),
      body: clipText(rawConfig.body, WORKFLOW_LIMITS.textLength)
    }
  } else if (type === 'agent') {
    const policy = WORKFLOW_APPROVAL_POLICIES.includes(rawConfig.approvalPolicy) ? rawConfig.approvalPolicy : 'all'
    const iterations = Number(rawConfig.maxIterations)
    config = {
      prompt: normalizeText(rawConfig.prompt, WORKFLOW_LIMITS.promptLength),
      approvalPolicy: policy,
      maxIterations: Number.isFinite(iterations) ? Math.min(12, Math.max(1, Math.floor(iterations))) : 6
    }
  } else {
    const operator = WORKFLOW_CONDITION_OPERATORS.includes(rawConfig.operator) ? rawConfig.operator : 'not-empty'
    config = { operator, value: clipText(rawConfig.value, 1000) }
  }

  return { id, title, type, dependsOn, retries, timeoutSec, inputTemplate, when, config }
}

export function normalizeWorkflow(raw: any = {}) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const now = Date.now()
  const createdAt = Number.isFinite(source.createdAt) && source.createdAt > 0 ? Number(source.createdAt) : now
  const nodesRaw = Array.isArray(source.nodes) ? source.nodes : []
  const nodes = nodesRaw.slice(0, WORKFLOW_LIMITS.maxNodes).map((node, index) => normalizeWorkflowNode(node, index))
  return {
    id: typeof source.id === 'string' && source.id.trim() ? source.id.trim().slice(0, 80) : createWorkflowId(),
    name: normalizeText(source.name, WORKFLOW_LIMITS.nameLength),
    description: normalizeText(source.description, WORKFLOW_LIMITS.descriptionLength),
    enabled: source.enabled !== false,
    nodes,
    createdAt,
    updatedAt: Number.isFinite(source.updatedAt) && source.updatedAt > 0 ? Number(source.updatedAt) : createdAt
  }
}

export function normalizeWorkflowRunInput(raw: any = {}) {
  return normalizeText(raw?.input, WORKFLOW_LIMITS.maxRunInput)
}

export function validateWorkflow(workflow: any) {
  if (!workflow || typeof workflow !== 'object') return { ok: false, error: '工作流数据无效' }
  if (!workflow.name) return { ok: false, error: '请填写工作流名称' }
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : []
  if (!nodes.length) return { ok: false, error: '工作流至少需要一个节点' }
  if (nodes.length > WORKFLOW_LIMITS.maxNodes) {
    return { ok: false, error: `节点数量不能超过 ${WORKFLOW_LIMITS.maxNodes} 个` }
  }
  const ids = new Set<string>()
  for (const node of nodes) {
    if (!NODE_ID_PATTERN.test(node.id)) return { ok: false, error: `节点 ID 无效：${node.id || '空'}` }
    if (ids.has(node.id)) return { ok: false, error: `节点 ID 重复：${node.id}` }
    ids.add(node.id)
  }
  const byId = new Map(nodes.map((node) => [node.id, node]))
  for (const node of nodes) {
    if (!WORKFLOW_NODE_TYPES.includes(node.type)) return { ok: false, error: `节点类型无效：${node.type}` }
    if (node.dependsOn.includes(node.id)) return { ok: false, error: `节点 ${node.id} 不能依赖自身` }
    for (const dep of node.dependsOn) {
      if (!byId.has(dep)) return { ok: false, error: `节点 ${node.id} 依赖不存在的节点：${dep}` }
    }
    if (node.when && !byId.has(node.when.nodeId)) {
      return { ok: false, error: `节点 ${node.id} 的条件引用了不存在的节点：${node.when.nodeId}` }
    }
    if (node.type === 'recipe') {
      if (!node.config.recipeId && !(Array.isArray(node.config.steps) && node.config.steps.length)) {
        return { ok: false, error: `Recipe 节点 ${node.id} 需要选择 Recipe 或配置步骤` }
      }
      if (!node.config.recipeId && node.config.steps.some((step) => step.type === 'ai' && !step.prompt)) {
        return { ok: false, error: `Recipe 节点 ${node.id} 的 AI 步骤缺少提示词` }
      }
    } else if (node.type === 'ai') {
      if (!node.config.prompt) return { ok: false, error: `AI 节点 ${node.id} 缺少提示词` }
    } else if (node.type === 'http') {
      if (!node.config.url) return { ok: false, error: `HTTP 节点 ${node.id} 缺少请求地址` }
      const sample = node.config.url.replace(TEMPLATE_PATTERN, 'sample')
      let parsed: URL | null
      try {
        parsed = new URL(sample)
      } catch {
        parsed = null
      }
      if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
        return { ok: false, error: `HTTP 节点 ${node.id} 的请求地址必须是 http/https` }
      }
    } else if (node.type === 'agent') {
      if (!node.config.prompt) return { ok: false, error: `Agent 节点 ${node.id} 缺少提示词` }
    } else if (node.type === 'condition') {
      if (!WORKFLOW_CONDITION_OPERATORS.includes(node.config.operator)) {
        return { ok: false, error: `条件节点 ${node.id} 的运算符无效` }
      }
      if (node.config.operator === 'regex') {
        try {
          new RegExp(node.config.value)
        } catch {
          return { ok: false, error: `条件节点 ${node.id} 的正则表达式无效` }
        }
      }
    }
  }
  const order = topologicalWorkflowOrder(nodes)
  if (!order) return { ok: false, error: '节点依赖存在循环，无法执行' }
  return { ok: true, order }
}

export function topologicalWorkflowOrder(nodes: any[]) {
  const list = Array.isArray(nodes) ? nodes : []
  const indegree = new Map<string, number>()
  const edges = new Map<string, string[]>()
  for (const node of list) {
    indegree.set(node.id, node.dependsOn.length)
    edges.set(node.id, [])
  }
  for (const node of list) {
    for (const dep of node.dependsOn) {
      const target = edges.get(dep)
      if (!target) return null
      target.push(node.id)
    }
  }
  const queue = list.filter((node) => (indegree.get(node.id) || 0) === 0).map((node) => node.id)
  const order: string[] = []
  while (queue.length) {
    const id = queue.shift()!
    order.push(id)
    for (const next of edges.get(id) || []) {
      const remaining = (indegree.get(next) || 0) - 1
      indegree.set(next, remaining)
      if (remaining === 0) queue.push(next)
    }
  }
  return order.length === list.length ? order : null
}

export function renderWorkflowTemplate(template: string, variables: Record<string, any> = {}) {
  const text = typeof template === 'string' ? template : ''
  return text.replace(TEMPLATE_PATTERN, (match, key) => {
    if (key === 'input' || key === 'workflowInput') {
      return String(variables.input ?? '')
    }
    if (key === 'prev') return String(variables.prev ?? '')
    if (key.startsWith('node.')) {
      const id = key.slice(5)
      const nodes = variables.nodes && typeof variables.nodes === 'object' ? variables.nodes : {}
      return Object.hasOwn(nodes, id) ? String(nodes[id] ?? '') : ''
    }
    if (key.startsWith('result.')) {
      const id = key.slice(7)
      const results = variables.results && typeof variables.results === 'object' ? variables.results : {}
      const entry = results[id]
      return entry ? String(entry.output ?? '') : ''
    }
    return ''
  })
}

export function evaluateWorkflowCondition(operator: string, source: string, value = '') {
  const text = String(source ?? '')
  const expected = String(value ?? '')
  switch (operator) {
    case 'contains':
      return text.includes(expected)
    case 'not-contains':
      return !text.includes(expected)
    case 'equals':
      return text.trim() === expected.trim()
    case 'not-equals':
      return text.trim() !== expected.trim()
    case 'empty':
      return text.trim().length === 0
    case 'not-empty':
      return text.trim().length > 0
    case 'regex':
      try {
        return new RegExp(expected).test(text)
      } catch {
        return false
      }
    default:
      return false
  }
}

export function evaluateWorkflowWhen(when: any, results: Record<string, any> = {}) {
  if (!when || !when.nodeId) return true
  const entry = results[when.nodeId]
  if (!entry) return false
  const output = String(entry.output ?? entry.error ?? '')
  if (typeof when.equals === 'string' && output.trim() !== when.equals.trim()) return false
  if (typeof when.notEquals === 'string' && output.trim() === when.notEquals.trim()) return false
  return true
}

export function buildWorkflowTemplates() {
  return [
    {
      id: 'ai-summary',
      name: 'AI 摘要流水线',
      description: '整理输入 → AI 摘要 → 文本清洗输出',
      workflow: {
        name: 'AI 摘要流水线',
        description: '先整理输入，再用 AI 生成结构化摘要',
        nodes: [
          {
            id: 'clean',
            title: '整理输入',
            type: 'recipe',
            config: { steps: [{ type: 'text', operation: 'collapse-spaces' }] }
          },
          {
            id: 'summary',
            title: 'AI 摘要',
            type: 'ai',
            dependsOn: ['clean'],
            config: { prompt: '把输入内容总结为 5 条要点，使用简洁的中文列表。' }
          }
        ]
      }
    },
    {
      id: 'conditional-notify',
      name: '条件通知流水线',
      description: '判断输入是否包含关键词，按条件执行 AI 处理',
      workflow: {
        name: '条件通知流水线',
        description: '输入包含 urgent 时生成一条处理建议',
        nodes: [
          {
            id: 'check',
            title: '检查关键词',
            type: 'condition',
            config: { operator: 'contains', value: 'urgent' }
          },
          {
            id: 'advice',
            title: '生成建议',
            type: 'ai',
            dependsOn: ['check'],
            when: { nodeId: 'check', equals: 'true' },
            config: { prompt: '针对这条紧急事项给出 3 条可执行的处置建议。' }
          }
        ]
      }
    },
    {
      id: 'http-agent',
      name: 'Agent 调研流水线',
      description: '只读 Agent 调研 → HTTP 回调通知',
      workflow: {
        name: 'Agent 调研流水线',
        description: 'Agent 只读调研后将结果 POST 到回调地址',
        nodes: [
          {
            id: 'research',
            title: '只读调研',
            type: 'agent',
            config: { prompt: '根据输入主题检索资料并整理关键结论。', approvalPolicy: 'all' }
          },
          {
            id: 'notify',
            title: '回调通知',
            type: 'http',
            dependsOn: ['research'],
            config: {
              method: 'POST',
              url: 'https://httpbin.org/post',
              headersText: 'Content-Type: application/json',
              body: '{"result":"{{prev}}"}'
            }
          }
        ]
      }
    }
  ]
}

export const WORKFLOW_TEMPLATES = Object.freeze(buildWorkflowTemplates())
