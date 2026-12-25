import { normalizeMcpServer } from './mcp.js'
import { normalizeSandbox } from './pluginSandbox.js'
import { SETTINGS_PATH, visibleTools } from './navTools.js'
import { SETTINGS_TAB_IDS } from './settingsTabs.js'
import { SEND_KINDS, SEND_TARGETS } from './sendTo.js'
import { TEMPLATE_CATEGORIES } from './templates.js'

export const PLUGIN_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/

export const PLUGIN_COMMAND_ID_PATTERN = PLUGIN_NAME_PATTERN

export const PLUGIN_COMMAND_ACTIONS = Object.freeze(['navigate', 'settings', 'send'])
export const PLUGIN_PANEL_FORMATS = Object.freeze(['markdown'])
export const PLUGIN_PROVIDER_KINDS = Object.freeze(['image-host'])

export const PLUGIN_API_VERSION = 4

export const PLUGIN_PERMISSIONS = Object.freeze([
  { id: 'skills', label: '运行插件技能', risk: 'medium' },
  { id: 'connectors', label: '连接外部 MCP 服务', risk: 'high' },
  { id: 'commands', label: '注册命令与快捷动作', risk: 'low' },
  { id: 'templates', label: '注入模板', risk: 'low' },
  { id: 'sandbox', label: '执行声明式沙箱动作', risk: 'medium' },
  { id: 'panels', label: '展示只读面板', risk: 'low' },
  { id: 'modules', label: '注册模块页面', risk: 'low' },
  { id: 'ui', label: '渲染声明式交互界面', risk: 'medium' },
  { id: 'html', label: '渲染沙箱 HTML 组件', risk: 'high' },
  { id: 'providers', label: '贡献 Provider 预设', risk: 'medium' }
])

const PLUGIN_PERMISSION_IDS = new Set(PLUGIN_PERMISSIONS.map((permission) => permission.id))

const MAX_SKILLS = 32
const MAX_CONNECTORS = 16
const MAX_COMMANDS = 32
const MAX_TEMPLATES = 32
const MAX_PANELS = 8
const MAX_MODULES = 8
const MAX_UI_NODES = 64
const MAX_UI_DEPTH = 3
const MAX_UI_OPTIONS = 20
const MAX_UI_PARAMS = 32
const MAX_UI_CONDITION_DEPTH = 3
const MAX_UI_CONDITION_TERMS = 16
const MAX_UI_CONDITION_LEAVES = 32
const MAX_UI_STEPS = 8
const MAX_UI_HTML = 20000
const MAX_PROVIDERS = 8
const MAX_TEXT = 20000

const TEXT_TARGETS = new Set(
  SEND_TARGETS.filter((target) => (target.accepts as string[]).includes(SEND_KINDS.TEXT)).map((target) => target.path)
)
const NAVIGABLE_PATHS = new Set(visibleTools.map((tool) => tool.path))
const TEMPLATE_CATEGORY_IDS = new Set(TEMPLATE_CATEGORIES.map((category) => category.id))
const UI_SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
// 避免 __proto__ 等原型相关名称进入技能参数
const UI_PARAM_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
const UI_INPUT_TYPES = Object.freeze(['text', 'textarea', 'number'])
const UI_INPUT_FORMATS = Object.freeze(['email', 'url', 'integer'])
const UI_CONDITION_OPS = Object.freeze([
  'equals',
  'notEquals',
  'contains',
  'greaterThan',
  'lessThan',
  'isEmpty',
  'notEmpty'
])
const UI_ALERT_TONES = Object.freeze(['info', 'success', 'warning', 'danger'])
const UI_BUTTON_VARIANTS = Object.freeze(['primary', 'ghost'])
const UI_RESULT_FORMATS = Object.freeze(['text', 'markdown'])

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function normalizePluginCommand(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id, 32).toLowerCase()
  if (!PLUGIN_COMMAND_ID_PATTERN.test(id)) return null
  const title = cleanText(raw.title, 80)
  if (!title) return null
  const action = cleanText(raw.action, 16)
  if (!PLUGIN_COMMAND_ACTIONS.includes(action)) return null
  const target = cleanText(raw.target, 120)
  const base = { id, title, subtitle: cleanText(raw.subtitle, 200), keywords: cleanText(raw.keywords, 200), action }
  if (action === 'send') {
    if (!TEXT_TARGETS.has(target)) return null
    const text = typeof raw.text === 'string' ? raw.text : ''
    if (!text.trim()) return null
    return { ...base, target, text: text.slice(0, MAX_TEXT) }
  }
  if (action === 'settings') {
    if (!SETTINGS_TAB_IDS.includes(target)) return null
    return { ...base, target }
  }
  if (!NAVIGABLE_PATHS.has(target) && target !== SETTINGS_PATH) return null
  return { ...base, target }
}

export function normalizePluginTemplate(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id, 32).toLowerCase()
  if (!PLUGIN_COMMAND_ID_PATTERN.test(id)) return null
  const name = cleanText(raw.name, 80)
  if (!name) return null
  const content = typeof raw.content === 'string' ? raw.content : ''
  if (!content.trim()) return null
  const category = cleanText(raw.category, 24) || 'docs'
  if (!TEMPLATE_CATEGORY_IDS.has(category)) return null
  const targetPath = cleanText(raw.targetPath, 120)
  if (targetPath && !TEXT_TARGETS.has(targetPath)) return null
  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .map((tag) => cleanText(tag, 24))
        .filter(Boolean)
        .slice(0, 8)
    : []
  return {
    id,
    name,
    description: cleanText(raw.description, 200),
    category,
    targetPath: targetPath || null,
    tags,
    content: content.slice(0, MAX_TEXT)
  }
}

export function normalizePluginPanel(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id, 32).toLowerCase()
  if (!PLUGIN_COMMAND_ID_PATTERN.test(id)) return null
  const title = cleanText(raw.title, 80)
  if (!title) return null
  const content = typeof raw.content === 'string' ? raw.content : ''
  if (!content.trim()) return null
  const format = cleanText(raw.format, 16) || 'markdown'
  if (!PLUGIN_PANEL_FORMATS.includes(format)) return null
  return {
    id,
    title,
    description: cleanText(raw.description, 200),
    format,
    content: content.slice(0, MAX_TEXT)
  }
}

export function normalizePluginUiAction(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const type = cleanText(raw.type, 16).toLowerCase()
  if (type === 'copy') {
    const text = typeof raw.text === 'string' ? raw.text.slice(0, MAX_TEXT) : ''
    if (!text.trim()) return null
    return { type, text }
  }
  if (type === 'skill') {
    const skill = cleanText(raw.skill, 64).toLowerCase()
    if (!UI_SKILL_NAME_PATTERN.test(skill)) return null
    const action = cleanText(raw.action, 64)
    if (action && !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(action)) return null
    const params: Record<string, string | number | boolean> = {}
    if (raw.params !== undefined) {
      if (!raw.params || typeof raw.params !== 'object' || Array.isArray(raw.params)) return null
      const entries = Object.entries(raw.params)
      if (entries.length > MAX_UI_PARAMS) return null
      for (const [key, value] of entries) {
        if (!UI_PARAM_KEY_PATTERN.test(key)) return null
        if (typeof value === 'string') params[key] = value.slice(0, MAX_TEXT)
        else if (typeof value === 'number' && Number.isFinite(value)) params[key] = value
        else if (typeof value === 'boolean') params[key] = value
        else return null
      }
    }
    return {
      type,
      skill,
      ...(action ? { action } : {}),
      ...(Object.keys(params).length ? { params } : {})
    }
  }
  if (type === 'sandbox') {
    const actionId = cleanText(raw.actionId, 32).toLowerCase()
    if (!PLUGIN_COMMAND_ID_PATTERN.test(actionId)) return null
    const text = typeof raw.text === 'string' ? raw.text.slice(0, MAX_TEXT) : ''
    return { type, actionId, ...(text ? { text } : {}) }
  }
  if (type === 'reset') return { type }
  return null
}

function normalizePluginUiCondition(raw = undefined, state: any = { count: 0 }, depth = 1) {
  if (depth > MAX_UI_CONDITION_DEPTH) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const hasAll = raw.all !== undefined
  const hasAny = raw.any !== undefined
  if (hasAll || hasAny) {
    if (hasAll === hasAny) return null
    const terms = hasAll ? raw.all : raw.any
    if (!Array.isArray(terms) || !terms.length || terms.length > MAX_UI_CONDITION_TERMS) return null
    const conditions: any[] = []
    for (const term of terms) {
      const condition = normalizePluginUiCondition(term, state, depth + 1)
      if (!condition) return null
      conditions.push(condition)
    }
    return hasAll ? { all: conditions } : { any: conditions }
  }
  if (state.count >= MAX_UI_CONDITION_LEAVES) return null
  state.count += 1
  const input = cleanText(raw.input, 32).toLowerCase()
  if (!PLUGIN_COMMAND_ID_PATTERN.test(input)) return null
  const op = cleanText(raw.op, 16) || 'equals'
  if (!UI_CONDITION_OPS.includes(op)) return null
  const needsValue = !['isEmpty', 'notEmpty'].includes(op)
  let value
  if (raw.value !== undefined) {
    if (typeof raw.value === 'string') value = raw.value.slice(0, 2000)
    else if (typeof raw.value === 'number' && Number.isFinite(raw.value)) value = raw.value
    else if (typeof raw.value === 'boolean') value = raw.value
    else return null
  }
  if (needsValue && value === undefined) return null
  return { input, op, ...(value !== undefined ? { value } : {}) }
}

function normalizePluginUiNode(raw = undefined, state: any = null, depth = 1) {
  const node = normalizePluginUiNodeCore(raw, state, depth)
  if (!node) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.when === undefined) return node
  const when = normalizePluginUiCondition(raw.when)
  if (!when) return null
  return { ...node, when }
}

function normalizePluginUiNodeCore(raw = undefined, state: any = null, depth = 1) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (state) {
    state.count += 1
    if (state.count > MAX_UI_NODES) return null
  }
  const type = cleanText(raw.type, 16).toLowerCase()
  if (type === 'divider') return { type }
  if (type === 'heading') {
    const text = cleanText(raw.text, 120)
    if (!text) return null
    return { type, text, level: [1, 2, 3].includes(raw.level) ? raw.level : 2 }
  }
  if (type === 'text') {
    const text = cleanText(raw.text, 2000)
    if (!text) return null
    return { type, text }
  }
  if (type === 'alert') {
    const text = cleanText(raw.text, 1000)
    if (!text) return null
    const tone = cleanText(raw.tone, 16).toLowerCase()
    return { type, tone: UI_ALERT_TONES.includes(tone) ? tone : 'info', text }
  }
  if (type === 'section') {
    if (depth >= MAX_UI_DEPTH) return null
    const title = cleanText(raw.title, 80)
    const description = cleanText(raw.description, 300)
    if (!title && !description) return null
    const nodes = normalizePluginUiNodes(raw.nodes, state, depth + 1)
    if (!nodes) return null
    return { type, title, description, nodes }
  }
  if (type === 'steps') {
    if (depth >= MAX_UI_DEPTH) return null
    if (!Array.isArray(raw.steps) || raw.steps.length < 2 || raw.steps.length > MAX_UI_STEPS) return null
    const title = cleanText(raw.title, 80)
    const description = cleanText(raw.description, 300)
    const steps: any[] = []
    for (const step of raw.steps) {
      if (!step || typeof step !== 'object' || Array.isArray(step)) return null
      const stepTitle = cleanText(step.title, 80)
      if (!stepTitle) return null
      const stepDescription = cleanText(step.description, 300)
      const nodes = normalizePluginUiNodes(step.nodes, state, depth + 1)
      if (!nodes) return null
      steps.push({ title: stepTitle, description: stepDescription, nodes })
    }
    return { type, title, description, steps }
  }
  if (type === 'html') {
    const html = typeof raw.html === 'string' ? raw.html.trim() : ''
    if (!html) return null
    const rawHeight = raw.height
    const height =
      rawHeight === undefined
        ? 160
        : Number.isInteger(rawHeight) && rawHeight >= 40 && rawHeight <= 600
          ? rawHeight
          : null
    if (height === null) return null
    return { type, title: cleanText(raw.title, 80), height, html: html.slice(0, MAX_UI_HTML) }
  }
  if (type === 'columns') {
    if (depth >= MAX_UI_DEPTH) return null
    if (!Array.isArray(raw.columns) || raw.columns.length < 2 || raw.columns.length > 3) return null
    const columns: any[] = []
    for (const column of raw.columns) {
      const nodes = normalizePluginUiNodes(column, state, depth + 1)
      if (!nodes) return null
      columns.push(nodes)
    }
    return { type, columns }
  }
  if (type === 'input' || type === 'select' || type === 'switch') {
    const id = cleanText(raw.id, 32).toLowerCase()
    if (!PLUGIN_COMMAND_ID_PATTERN.test(id)) return null
    const label = cleanText(raw.label, 120)
    if (!label) return null
    const help = cleanText(raw.help, 300)
    if (state) {
      if (state.inputIds.has(id)) return null
      state.inputIds.add(id)
    }
    if (type === 'switch') {
      return { type, id, label, defaultValue: raw.defaultValue === true, ...(help ? { help } : {}) }
    }
    if (type === 'input') {
      const inputType = cleanText(raw.inputType, 16).toLowerCase()
      const format = cleanText(raw.format, 16).toLowerCase()
      if (format && !UI_INPUT_FORMATS.includes(format)) return null
      const readLength = (value) => {
        if (value === undefined) return undefined
        if (!Number.isInteger(value) || value < 0 || value > MAX_TEXT) return null
        return value
      }
      const readNumber = (value) => {
        if (value === undefined) return undefined
        if (typeof value !== 'number' || !Number.isFinite(value)) return null
        return value
      }
      const minLength = readLength(raw.minLength)
      const maxLength = readLength(raw.maxLength)
      const min = readNumber(raw.min)
      const max = readNumber(raw.max)
      if (
        minLength === null ||
        maxLength === null ||
        min === null ||
        max === null ||
        (minLength !== undefined && maxLength !== undefined && minLength > maxLength) ||
        (min !== undefined && max !== undefined && min > max)
      ) {
        return null
      }
      const defaultValue =
        typeof raw.defaultValue === 'string'
          ? raw.defaultValue.slice(0, 2000)
          : typeof raw.defaultValue === 'number' && Number.isFinite(raw.defaultValue)
            ? String(raw.defaultValue)
            : ''
      return {
        type,
        id,
        label,
        inputType: UI_INPUT_TYPES.includes(inputType) ? inputType : 'text',
        placeholder: cleanText(raw.placeholder, 200),
        defaultValue,
        required: raw.required === true,
        ...(minLength !== undefined ? { minLength } : {}),
        ...(maxLength !== undefined ? { maxLength } : {}),
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(format ? { format } : {}),
        ...(help ? { help } : {})
      }
    }
    const rawOptions = Array.isArray(raw.options) ? raw.options.slice(0, MAX_UI_OPTIONS) : []
    const options: any[] = []
    for (const option of rawOptions) {
      if (!option || typeof option !== 'object' || Array.isArray(option)) return null
      const label = cleanText(option.label, 80)
      const value = cleanText(option.value, 80)
      if (!label || !value || options.some((entry) => entry.value === value)) return null
      options.push({ label, value })
    }
    if (!options.length) return null
    const defaultValue = cleanText(raw.defaultValue, 80)
    return {
      type,
      id,
      label,
      options,
      defaultValue: options.some((option) => option.value === defaultValue) ? defaultValue : options[0].value,
      required: raw.required === true,
      ...(help ? { help } : {})
    }
  }
  if (type === 'button') {
    const label = cleanText(raw.label, 80)
    if (!label) return null
    const action = normalizePluginUiAction(raw.action)
    if (!action) return null
    const variant = cleanText(raw.variant, 16).toLowerCase()
    const resultFormat = cleanText(raw.resultFormat, 16).toLowerCase()
    const disabledWhen = raw.disabledWhen === undefined ? undefined : normalizePluginUiCondition(raw.disabledWhen)
    if (raw.disabledWhen !== undefined && !disabledWhen) return null
    return {
      type,
      label,
      variant: UI_BUTTON_VARIANTS.includes(variant) ? variant : 'primary',
      resultFormat: UI_RESULT_FORMATS.includes(resultFormat) ? resultFormat : 'text',
      ...(disabledWhen ? { disabledWhen } : {}),
      action
    }
  }
  return null
}

function normalizePluginUiNodes(raw, state, depth) {
  if (!Array.isArray(raw) || !raw.length) return null
  const nodes: any[] = []
  for (const item of raw) {
    const node = normalizePluginUiNode(item, state, depth)
    if (!node) return null
    nodes.push(node)
  }
  return nodes
}

export function normalizePluginUi(raw = undefined) {
  if (!Array.isArray(raw)) return null
  const state = { count: 0, inputIds: new Set<string>() }
  return normalizePluginUiNodes(raw, state, 1)
}

function uiContainsNodeType(nodes, type) {
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node) continue
    if (node.type === type) return true
    if (node.type === 'section' && uiContainsNodeType(node.nodes, type)) return true
    if (node.type === 'columns' && node.columns?.some((column) => uiContainsNodeType(column, type))) return true
    if (node.type === 'steps' && node.steps?.some((step) => uiContainsNodeType(step.nodes, type))) return true
  }
  return false
}

export function normalizePluginModule(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id, 32).toLowerCase()
  if (!PLUGIN_COMMAND_ID_PATTERN.test(id)) return null
  const title = cleanText(raw.title, 80)
  if (!title) return null
  const rawPanelId = raw.panelId
  const panelId = cleanText(rawPanelId, 32).toLowerCase()
  const hasPanelId = typeof rawPanelId === 'string' && rawPanelId.trim() !== ''
  if (hasPanelId && !PLUGIN_COMMAND_ID_PATTERN.test(panelId)) return null
  const hasUi = raw.ui !== undefined && raw.ui !== null
  const ui = hasUi ? normalizePluginUi(raw.ui) : null
  if (hasUi && !ui) return null
  if (!hasPanelId && !ui) return null
  return {
    id,
    title,
    description: cleanText(raw.description, 200),
    panelId: hasPanelId ? panelId : '',
    keywords: cleanText(raw.keywords, 200),
    ...(ui ? { ui } : {})
  }
}

// Provider 只能声明内置上传器可解释的预设，不包含可执行代码。
export function normalizePluginProvider(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id, 32).toLowerCase()
  if (!PLUGIN_COMMAND_ID_PATTERN.test(id)) return null
  const kind = cleanText(raw.kind, 24) || 'image-host'
  if (!PLUGIN_PROVIDER_KINDS.includes(kind)) return null
  const name = cleanText(raw.name, 80)
  if (!name) return null
  const url = cleanText(raw.url, 2048)
  if (!/^https?:\/\//i.test(url)) return null
  const field = cleanText(raw.field, 40) || 'file'
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(field)) return null
  const urlPrefix = cleanText(raw.urlPrefix, 2048)
  if (urlPrefix && !/^https?:\/\//i.test(urlPrefix)) return null
  const docsUrl = cleanText(raw.docsUrl, 2048)
  if (docsUrl && !/^https?:\/\//i.test(docsUrl)) return null
  return {
    id,
    kind,
    name,
    description: cleanText(raw.description, 200),
    url,
    field,
    responsePath: cleanText(raw.responsePath, 120),
    urlPrefix,
    docsUrl,
    docsLabel: cleanText(raw.docsLabel, 80)
  }
}

function normalizeRelativePath(value) {
  if (typeof value !== 'string') return ''
  const raw = value.trim().replace(/\\/g, '/')
  if (!raw || raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) return ''
  const parts = raw.split('/').filter((part) => part && part !== '.')
  if (!parts.length || parts.some((part) => part === '..')) return ''
  return parts.join('/')
}

function normalizePluginPermissions(raw, used) {
  if (raw === undefined || raw === null) return { permissions: used }
  if (!Array.isArray(raw)) return { error: 'plugin.json 的 permissions 字段必须是数组' }
  const permissions: any[] = []
  for (const item of raw) {
    const id = cleanText(item, 32).toLowerCase()
    if (!id) continue
    if (!PLUGIN_PERMISSION_IDS.has(id)) return { error: `未知的插件权限：${id}` }
    if (!permissions.includes(id)) permissions.push(id)
  }
  const missing = used.find((id) => !permissions.includes(id))
  if (missing) {
    const label = PLUGIN_PERMISSIONS.find((permission) => permission.id === missing)?.label || missing
    return { error: `插件包含需要使用「${label}」的内容，请在 permissions 中声明 ${missing}` }
  }
  return { permissions }
}

export function normalizePluginManifest(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'plugin.json 格式无效' }
  }

  const name = typeof raw.name === 'string' ? raw.name.trim().toLowerCase() : ''
  if (!PLUGIN_NAME_PATTERN.test(name)) {
    return { error: 'plugin.json 的 name 字段无效（仅允许小写字母、数字和连字符，最长 32 位）' }
  }

  const version = typeof raw.version === 'string' ? raw.version.trim() : ''
  if (version && !/^[0-9a-zA-Z][0-9a-zA-Z._+-]{0,31}$/.test(version)) {
    return { error: 'plugin.json 的 version 字段无效' }
  }

  let apiVersion = PLUGIN_API_VERSION
  if (raw.apiVersion !== undefined && raw.apiVersion !== null && raw.apiVersion !== '') {
    const parsed = Number(raw.apiVersion)
    if (!Number.isInteger(parsed) || parsed < 1) {
      return { error: 'plugin.json 的 apiVersion 字段无效' }
    }
    if (parsed > PLUGIN_API_VERSION) {
      return {
        error: `插件需要插件 API v${parsed}，当前 NToolBox 仅支持 v${PLUGIN_API_VERSION}，请升级应用后再安装`
      }
    }
    apiVersion = parsed
  }

  const rawSkills = Array.isArray(raw.skills) ? raw.skills : []
  if (rawSkills.length > MAX_SKILLS) {
    return { error: `插件包含的技能不能超过 ${MAX_SKILLS} 个` }
  }
  const skills: any[] = []
  for (const item of rawSkills) {
    const relativePath = normalizeRelativePath(item)
    if (!relativePath) {
      return { error: `插件技能路径无效：${String(item)}` }
    }
    if (!skills.includes(relativePath)) skills.push(relativePath)
  }

  const rawConnectors = Array.isArray(raw.connectors) ? raw.connectors : []
  if (rawConnectors.length > MAX_CONNECTORS) {
    return { error: `插件包含的连接器不能超过 ${MAX_CONNECTORS} 个` }
  }
  const connectors: any[] = []
  for (const item of rawConnectors) {
    const server = normalizeMcpServer(item)
    if (!server) {
      return { error: `连接器配置无效：${String(item?.name || '未命名')}` }
    }
    if (connectors.some((entry) => entry.name === server.name)) {
      return { error: `连接器名称重复：${server.name}` }
    }
    connectors.push(server)
  }

  const rawCommands = Array.isArray(raw.commands) ? raw.commands : []
  if (rawCommands.length > MAX_COMMANDS) {
    return { error: `插件包含的命令不能超过 ${MAX_COMMANDS} 个` }
  }
  const commands: any[] = []
  for (const item of rawCommands) {
    const command = normalizePluginCommand(item)
    if (!command) {
      return { error: `命令配置无效：${String(item?.id || item?.title || '未命名')}` }
    }
    if (commands.some((entry) => entry.id === command.id)) {
      return { error: `命令 ID 重复：${command.id}` }
    }
    commands.push(command)
  }

  const rawTemplates = Array.isArray(raw.templates) ? raw.templates : []
  if (rawTemplates.length > MAX_TEMPLATES) {
    return { error: `插件包含的模板不能超过 ${MAX_TEMPLATES} 个` }
  }
  const templates: any[] = []
  for (const item of rawTemplates) {
    const template = normalizePluginTemplate(item)
    if (!template) {
      return { error: `模板配置无效：${String(item?.id || item?.name || '未命名')}` }
    }
    if (templates.some((entry) => entry.id === template.id)) {
      return { error: `模板 ID 重复：${template.id}` }
    }
    templates.push(template)
  }

  const rawPanels = Array.isArray(raw.panels) ? raw.panels : []
  if (rawPanels.length > MAX_PANELS) {
    return { error: `插件包含的面板不能超过 ${MAX_PANELS} 个` }
  }
  const panels: any[] = []
  for (const item of rawPanels) {
    const panel = normalizePluginPanel(item)
    if (!panel) {
      return { error: `面板配置无效：${String(item?.id || item?.title || '未命名')}` }
    }
    if (panels.some((entry) => entry.id === panel.id)) {
      return { error: `面板 ID 重复：${panel.id}` }
    }
    panels.push(panel)
  }

  const rawProviders = Array.isArray(raw.providers) ? raw.providers : []
  if (rawProviders.length > MAX_PROVIDERS) {
    return { error: `插件包含的 Provider 不能超过 ${MAX_PROVIDERS} 个` }
  }
  const providers: any[] = []
  for (const item of rawProviders) {
    const provider = normalizePluginProvider(item)
    if (!provider) {
      return { error: `Provider 配置无效：${String(item?.id || item?.name || '未命名')}` }
    }
    if (providers.some((entry) => entry.id === provider.id)) {
      return { error: `Provider ID 重复：${provider.id}` }
    }
    providers.push(provider)
  }

  const sandboxResult = normalizeSandbox(raw.sandbox)
  if (sandboxResult.error) {
    return { error: sandboxResult.error }
  }
  const sandbox = sandboxResult.sandbox

  const rawModules = Array.isArray(raw.modules) ? raw.modules : []
  if (rawModules.length > MAX_MODULES) {
    return { error: `插件包含的模块不能超过 ${MAX_MODULES} 个` }
  }
  const modules: any[] = []
  for (const item of rawModules) {
    const module = normalizePluginModule(item)
    if (!module) {
      return { error: `模块配置无效：${String(item?.id || item?.title || '未命名')}` }
    }
    if (modules.some((entry) => entry.id === module.id)) {
      return { error: `模块 ID 重复：${module.id}` }
    }
    if (module.panelId && !panels.some((panel) => panel.id === module.panelId)) {
      return { error: `模块引用的面板不存在：${module.panelId}` }
    }
    modules.push(module)
  }

  const usedPermissions: any[] = []
  if (skills.length) usedPermissions.push('skills')
  if (connectors.length) usedPermissions.push('connectors')
  if (commands.length) usedPermissions.push('commands')
  if (templates.length) usedPermissions.push('templates')
  if (sandbox.actions.length) usedPermissions.push('sandbox')
  if (panels.length) {
    if (apiVersion < 2) {
      return { error: '插件面板需要插件 API v2，请将 apiVersion 设置为 2' }
    }
    usedPermissions.push('panels')
  }
  if (modules.length) {
    if (apiVersion < 3) {
      return { error: '插件模块需要插件 API v3，请将 apiVersion 设置为 3' }
    }
    usedPermissions.push('modules')
    if (modules.some((module) => module.ui)) {
      if (apiVersion < 4) {
        return { error: '插件交互界面需要插件 API v4，请将 apiVersion 设置为 4' }
      }
      usedPermissions.push('ui')
      if (modules.some((module) => module.ui && uiContainsNodeType(module.ui, 'html'))) {
        usedPermissions.push('html')
      }
    }
  }
  if (providers.length) {
    if (apiVersion < 2) {
      return { error: '插件 Provider 需要插件 API v2，请将 apiVersion 设置为 2' }
    }
    usedPermissions.push('providers')
  }
  const permissionResult = normalizePluginPermissions(raw.permissions, usedPermissions)
  if (permissionResult.error) {
    return { error: permissionResult.error }
  }

  if (
    !skills.length &&
    !connectors.length &&
    !commands.length &&
    !templates.length &&
    !sandbox.actions.length &&
    !panels.length &&
    !modules.length &&
    !providers.length
  ) {
    return { error: '插件至少需要包含一个技能、连接器、命令、模板、沙箱动作、面板、模块或 Provider' }
  }

  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 500) : ''
  const author = typeof raw.author === 'string' ? raw.author.trim().slice(0, 100) : ''

  return {
    manifest: {
      name,
      version,
      apiVersion,
      description,
      author,
      permissions: permissionResult.permissions,
      skills,
      connectors,
      commands,
      templates,
      sandbox,
      panels,
      modules,
      providers
    }
  }
}
