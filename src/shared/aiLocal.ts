import { LOCAL_PROVIDER_TYPES } from './aiCost'
import { normalizeToolAllowlist } from './aiBehavior'
import { TOOL_METADATA_LIST } from './toolMetadata'

export const AI_LOCAL_COMPRESSION_OPTIONS = Object.freeze([
  {
    value: 'auto',
    label: '自动（推荐）',
    hint: '使用本地模型或纯本地模式时采用本地启发式压缩，不调用云端模型'
  },
  {
    value: 'heuristic',
    label: '始终本地压缩',
    hint: '不请求任何模型，按对话结构提取摘要并保留最近的完整消息'
  },
  {
    value: 'provider',
    label: '模型压缩',
    hint: '使用场景模型或当前模型生成摘要；纯本地模式下仍会自动回退到本地压缩'
  }
])

export const AI_LOCAL_COMPRESSION_MODES = AI_LOCAL_COMPRESSION_OPTIONS.map((option) => option.value)
export const AI_LOCAL_COMPRESSION_DEFAULT = 'auto'

export const PURE_LOCAL_BLOCKED_TOOLS = Object.freeze(
  TOOL_METADATA_LIST.filter((tool) => !tool.local).map((tool) => tool.name)
)

// 纯本地模式只放行已知不触达外部资源的工具，未知/新增工具默认阻断（fail-closed）
export const PURE_LOCAL_ALLOWED_TOOLS = Object.freeze(
  TOOL_METADATA_LIST.filter((tool) => tool.local).map((tool) => tool.name)
)

const PURE_LOCAL_BLOCKED_SET = new Set(PURE_LOCAL_BLOCKED_TOOLS)
const PURE_LOCAL_ALLOWED_SET = new Set(PURE_LOCAL_ALLOWED_TOOLS)

export function normalizeAiLocalCompression(value = undefined, fallback = AI_LOCAL_COMPRESSION_DEFAULT) {
  const raw = typeof value === 'string' ? value.trim() : ''
  return AI_LOCAL_COMPRESSION_MODES.includes(raw) ? raw : fallback
}

export function normalizeAiLocalConfig(raw = undefined) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    pure_mode: source.pure_mode === true,
    compression: normalizeAiLocalCompression(source.compression),
    allow_tools: normalizeToolAllowlist(source.allow_tools),
    block_tools: normalizeToolAllowlist(source.block_tools)
  }
}

export function isLocalProviderType(type) {
  return LOCAL_PROVIDER_TYPES.has(String(type || '').trim())
}

export function isToolBlockedInPureLocal(name) {
  const value = typeof name === 'string' ? name.trim() : ''
  if (!value) return true
  if (value.startsWith('mcp__')) return true
  if (PURE_LOCAL_BLOCKED_SET.has(value)) return true
  return !PURE_LOCAL_ALLOWED_SET.has(value)
}

export function isToolAllowedInPureLocal(name, localConfig) {
  const value = typeof name === 'string' ? name.trim() : ''
  if (isToolBlockedInPureLocal(value)) return false
  const local = normalizeAiLocalConfig(localConfig)
  if (local.block_tools.includes(value)) return false
  if (local.allow_tools.length && !local.allow_tools.includes(value)) return false
  return true
}

function localListAllows(name, local) {
  if (local.block_tools.includes(name)) return false
  if (local.allow_tools.length && !local.allow_tools.includes(name)) return false
  return true
}

export function isToolBlockedByLocalPolicy(name, localConfig, { localProvider = false } = {}) {
  const value = typeof name === 'string' ? name.trim() : ''
  if (!value) return true
  const local = normalizeAiLocalConfig(localConfig)
  if (local.pure_mode) return !isToolAllowedInPureLocal(value, local)
  if (!localProvider) return false
  return !localListAllows(value, local)
}

export function filterToolsForAiMode(definitions, localConfig, { localProvider = false } = {}) {
  const list = Array.isArray(definitions) ? definitions : []
  const local = normalizeAiLocalConfig(localConfig)
  if (!local.pure_mode && !localProvider) return list
  return list.filter((definition) => {
    const name = definition?.function?.name || definition?.name || ''
    if (!name) return true
    if (local.pure_mode) return isToolAllowedInPureLocal(name, local)
    return localListAllows(name, local)
  })
}

export function shouldUseLocalCompression({
  localConfig = undefined,
  providerType = '',
  scenarioProviderType = ''
}: any = {}) {
  const local = normalizeAiLocalConfig(localConfig)
  if (local.pure_mode) return true
  if (local.compression === 'heuristic') return true
  if (local.compression === 'provider') return false
  return isLocalProviderType(providerType) || isLocalProviderType(scenarioProviderType)
}

export function resolveToolExecutionScope(name) {
  return isToolBlockedInPureLocal(name) ? 'external' : 'local'
}
