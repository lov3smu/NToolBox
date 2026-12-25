import { toolModuleManifests } from './toolModules/index.js'

export const SETTINGS_PATH = '/settings'
export const MARKET_PATH = '/market'

export const MENU_GROUP_ORDER = Object.freeze(['primary', 'file', 'dev', 'content', 'system', 'extensions', 'settings'])

export const MENU_GROUP_LABELS = Object.freeze({
  primary: '核心',
  file: '文件',
  dev: '开发工具',
  content: '文本与内容',
  system: '系统与资源',
  extensions: '扩展',
  settings: '设置'
})

const MENU_GROUP_ALIASES = Object.freeze({
  primary: '核心 core 常用',
  file: '文件 file 目录',
  dev: '开发 开发工具 dev developer 转换 解析 调试',
  content: '文本 内容 创作 content text 写作',
  system: '系统 资源 system 效率',
  extensions: '扩展 市场 extension market',
  settings: '设置 settings 配置'
})

export const tools = [...toolModuleManifests]

export const visibleTools = tools.filter((tool) => !(tool as any).hidden)

export const dashboardTools = visibleTools.filter((tool) => tool.path !== '/' && tool.menuGroup !== 'extensions')

const SPLIT_EXCLUDED_PATHS = new Set(['/', SETTINGS_PATH, MARKET_PATH])

export const splitTools = visibleTools.filter((tool) => !SPLIT_EXCLUDED_PATHS.has(tool.path))

function disabledModuleSet(disabledIds: readonly string[] = []) {
  return new Set(Array.isArray(disabledIds) ? disabledIds : [])
}

export function getVisibleTools(disabledIds: readonly string[] = []) {
  const disabled = disabledModuleSet(disabledIds)
  return visibleTools.filter((tool) => !disabled.has(tool.id))
}

export function getDashboardTools(disabledIds: readonly string[] = []) {
  const disabled = disabledModuleSet(disabledIds)
  return dashboardTools.filter((tool) => !disabled.has(tool.id))
}

export function getSplitTools(disabledIds: readonly string[] = []) {
  const disabled = disabledModuleSet(disabledIds)
  return splitTools.filter((tool) => !disabled.has(tool.id))
}

export function isSplitTool(path) {
  return splitTools.some((tool) => tool.path === path)
}

export function normalizeSplitPath(value = undefined) {
  return typeof value === 'string' && isSplitTool(value) ? value : ''
}

export const RECENT_TOOLS_KEY = 'recent_tools'
export const MAX_RECENT = 4

export const RECENT_TOOLS_LIMIT_OPTIONS = Object.freeze(
  [2, 3, 4, 5, 6, 8].map((value) => ({
    value,
    label: value === MAX_RECENT ? '{p0} 个（默认）' : '{p0} 个',
    hint: '首页「最近使用」最多保留 {p0} 个工具'
  }))
)

export const RECENT_TOOLS_LIMIT_MIN = 2
export const RECENT_TOOLS_LIMIT_MAX = 8

export const PINNED_TOOLS_MAX = 8

export function isPinnableTool(tool) {
  return (
    Boolean(tool) &&
    !(tool as any).hidden &&
    tool.path !== '/' &&
    tool.menuGroup !== 'extensions' &&
    tool.path !== SETTINGS_PATH
  )
}

export function normalizePinnedTools(raw = undefined) {
  if (!Array.isArray(raw)) return []
  const result: any[] = []
  for (const path of raw) {
    if (typeof path !== 'string') continue
    const tool = getToolByPath(path)
    if (!isPinnableTool(tool) || result.includes(path)) continue
    result.push(path)
    if (result.length >= PINNED_TOOLS_MAX) break
  }
  return result
}

export function normalizeRecentToolsLimit(value = undefined) {
  if (value === null || value === undefined || value === '') return MAX_RECENT
  const num = Number(value)
  if (!Number.isFinite(num)) return MAX_RECENT
  return Math.min(RECENT_TOOLS_LIMIT_MAX, Math.max(RECENT_TOOLS_LIMIT_MIN, Math.round(num)))
}

let activeRecentLimit = MAX_RECENT

export function setRecentToolsLimit(limit) {
  activeRecentLimit = normalizeRecentToolsLimit(limit)
}

export function getRecentToolsLimit() {
  return activeRecentLimit
}

export function getRecentTools(disabledIds: readonly string[] = []) {
  const disabled = disabledModuleSet(disabledIds)
  try {
    const recent = JSON.parse(localStorage.getItem(RECENT_TOOLS_KEY) || '[]')
    if (!Array.isArray(recent)) return []
    return recent
      .filter((path) => path !== '/')
      .slice(0, activeRecentLimit)
      .map((path) => tools.find((tool) => tool.path === path))
      .filter(
        (tool) => Boolean(tool) && tool.menuGroup !== 'extensions' && !(tool as any).hidden && !disabled.has(tool.id)
      )
  } catch {
    return []
  }
}

export function addToRecent(tool) {
  if (!tool || tool.path === '/' || tool.menuGroup === 'extensions' || tool.hidden) return
  try {
    let recent = JSON.parse(localStorage.getItem(RECENT_TOOLS_KEY) || '[]')
    if (!Array.isArray(recent)) recent = []
    recent = recent.filter((path) => path !== tool.path)
    recent.unshift(tool.path)
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(recent.slice(0, activeRecentLimit)))
  } catch {
    // ignore storage failures
  }
}

export function getToolByPath(path) {
  return tools.find((tool) => tool.path === path)
}

export function getToolsByMenuGroup(group, disabledIds: readonly string[] = []) {
  const disabled = disabledModuleSet(disabledIds)
  return visibleTools.filter((tool) => tool.menuGroup === group && !disabled.has(tool.id))
}

export function getTrayTopTools(disabledIds: readonly string[] = []) {
  const disabled = disabledModuleSet(disabledIds)
  return tools.filter((tool) => tool.trayGroup === 'top' && !disabled.has(tool.id))
}

export function getTrayTools(disabledIds: readonly string[] = []) {
  const disabled = disabledModuleSet(disabledIds)
  return tools.filter((tool) => tool.trayGroup === 'tools' && !disabled.has(tool.id))
}

export function getToolAccelerator(tool, shortcuts: any = {}) {
  if (tool.shortcutKey && typeof shortcuts[tool.shortcutKey] === 'string') {
    return shortcuts[tool.shortcutKey]
  }
  return tool.accelerator
}

export function getToolSearchText(tool) {
  return [
    tool.name,
    tool.description,
    tool.keywords,
    tool.path,
    MENU_GROUP_LABELS[tool.menuGroup],
    MENU_GROUP_ALIASES[tool.menuGroup]
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export function searchTools(query, disabledIds: readonly string[] = []) {
  const enabledTools = getVisibleTools(disabledIds)
  const tokens = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!tokens.length) return enabledTools
  return enabledTools.filter((tool) => {
    const haystack = getToolSearchText(tool)
    return tokens.every((token) => haystack.includes(token))
  })
}
