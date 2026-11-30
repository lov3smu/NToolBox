<template>
  <Teleport to="body">
    <div v-if="visible" class="search-overlay" :class="`is-${sizeClass}`" @click.self="close">
      <div class="search-modal">
        <div class="search-input-wrapper">
          <AppIcon name="search" class="search-icon" />
          <AppInput
            ref="searchInput"
            v-model="searchQuery"
            plain
            type="text"
            class="search-input"
            :placeholder="t('搜索工具或命令...')"
            @input="onInput"
            @paste="onPaste"
            @keydown.down="navigateDown"
            @keydown.up="navigateUp"
            @keydown.enter="selectCurrent($event)"
            @keydown.esc="close"
          />
          <span class="search-shortcut">ESC</span>
        </div>
        <div v-if="quickFinding" class="quick-card">
          <div class="quick-head">
            <span class="quick-kind">{{ t(QUICK_KIND_LABELS[quickFinding.kind]) }}</span>
            <span class="quick-size">{{ t('{p0} 字符', { p0: quickFinding.size }) }}</span>
            <span class="quick-spacer" />
            <button type="button" class="quick-close" :title="t('清空')" @click="dismissQuick">×</button>
          </div>
          <div class="quick-body">
            <span
              v-if="quickFinding.kind === 'color'"
              class="quick-swatch"
              :style="{ background: quickFinding.payload.hex }"
            />
            <div class="quick-details">
              <div v-for="item in quickDetails" :key="item.label" class="quick-row">
                <span class="quick-row-label">{{ item.label }}</span>
                <span class="quick-row-value">{{ item.value }}</span>
              </div>
            </div>
            <pre v-if="quickPreview" class="quick-pre">{{ quickPreview }}</pre>
          </div>
          <div class="quick-actions">
            <AppButton v-if="quickFinding.send" type="button" variant="primary" size="sm" @click="openQuickTarget">
              {{ t('发送到 {p0}', { p0: quickTargetName }) }}
            </AppButton>
            <AppButton type="button" size="sm" @click="copyQuick">
              {{ quickCopied ? t('已复制') : t('复制') }}
            </AppButton>
          </div>
        </div>
        <div v-if="recentTools.length > 0 && !searchQuery.trim() && activeCategory === 'all'" class="recent-section">
          <div class="section-title">{{ t('最近使用') }}</div>
          <div class="recent-tools">
            <button
              v-for="tool in recentTools"
              :key="tool.path"
              type="button"
              class="recent-tool-item"
              :title="t(tool.description)"
              @click="selectTool(tool)"
            >
              <span class="tool-icon" v-html="tool.icon" />
              <span class="recent-tool-name">{{ t(tool.name) }}</span>
            </button>
          </div>
        </div>
        <div v-if="categoryTabs.length > 1" class="search-categories" role="tablist" :aria-label="t('搜索分类')">
          <button
            v-for="category in categoryTabs"
            :key="category.id"
            type="button"
            role="tab"
            class="search-category"
            :class="{ active: activeCategory === category.id }"
            :aria-selected="activeCategory === category.id"
            @click="setCategory(category.id)"
          >
            {{ t(category.label) }}
            <span class="search-category-count">{{ category.count }}</span>
          </button>
        </div>
        <div v-if="groupedActions.length > 0" class="all-tools-section">
          <div class="section-title">{{ resultsTitle }}</div>
          <div ref="resultsRef" class="search-results">
            <template v-for="group in groupedActions" :key="group.id">
              <div v-if="showGroupTitle(group)" class="search-group-title">
                {{ t(group.label) }}
                <span class="search-group-count">{{ group.items.length }}</span>
              </div>
              <div
                v-for="entry in group.items"
                :key="entry.action.id"
                class="search-result-item"
                :class="{ active: activeIndex === entry.index }"
                @click="selectEntry(entry.action)"
                @mouseenter="activeIndex = entry.index"
              >
                <div class="tool-icon" v-html="entry.action.icon" />
                <div class="tool-info">
                  <div class="tool-name">
                    {{ t(entry.action.title) }}
                    <span v-if="showKindBadge(entry.action)" class="action-kind">
                      {{ t(entry.action.categoryLabel || ACTION_GROUP_LABELS[entry.action.group]) }}
                    </span>
                  </div>
                  <div v-if="entry.action.subtitle" class="tool-desc">
                    {{ t(entry.action.subtitle) }}
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
        <div v-else class="search-empty">
          <span>{{ t('未找到匹配的结果') }}</span>
        </div>
        <div v-if="matchedActions.length > 0" class="search-footer">
          <span class="search-footer-count">{{ t('{p0} 项结果', { p0: matchedActions.length }) }}</span>
          <span>{{ t('↑↓ 选择 · Enter 打开 · Esc 关闭') }}</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import {
  clipboardHistory,
  dbToolsState,
  getConfig,
  imageHostState,
  mdListRecents,
  openSettings,
  pluginsList
} from '@/api'
import { t } from '@/i18n'
import { ACTION_GROUP_LABELS, buildSearchActions } from '@/actions/searchActions'
import { filterActions } from '@shared/actionSearch'
import { detectQuickInput } from '@shared/quickInput'
import { getRecentTools, addToRecent, MENU_GROUP_ORDER, SETTINGS_PATH, visibleTools } from '@shared/navTools'
import { HTTP_HISTORY_KEY, HTTP_HISTORY_LIMIT } from '@shared/httpClient'
import { BUILTIN_TEMPLATES, collectPluginTemplates } from '@shared/templates'
import { addRecentAction, getRecentActions } from '@/utils/recentActions'
import { sendResourceTo, useSplitView } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
const QUICK_KIND_LABELS = Object.freeze({
  json: 'JSON',
  sql: 'SQL',
  jwt: 'JWT',
  url: 'URL',
  timestamp: '时间戳',
  color: '颜色',
  base64: 'Base64',
  urlencoded: 'URL 编码'
})

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  size: { type: String, default: 'md' }
})

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))

const emit = defineEmits(['close'])

const router = useRouter()
const { openSplit } = useSplitView()
const searchQuery = ref('')
const searchInput = ref(null)
const resultsRef = ref(null)
const activeIndex = ref(0)
const quickText = ref('')
const quickHidden = ref(false)
const quickCopied = ref(false)
const pluginCommands = ref([])
const recentList = ref(getRecentActions())
const resourceData = ref({
  templates: [],
  connections: [],
  httpHistory: [],
  imageHostHistory: [],
  clipboardEntries: [],
  recentDocs: [],
  dbSnippets: []
})

const recentTools = computed(() => getRecentTools())

const quickFinding = computed(() => {
  if (quickHidden.value) return null
  return detectQuickInput(quickText.value || searchQuery.value.trim())
})

const quickDetails = computed(() => {
  const finding = quickFinding.value
  if (!finding) return []
  const payload = finding.payload
  switch (finding.kind) {
    case 'json':
      if (!payload.valid) return [{ label: t('状态'), value: t('格式无效') }]
      return [
        { label: t('类型'), value: payload.type === 'array' ? t('数组') : t('对象') },
        {
          label: t('数量'),
          value:
            payload.type === 'array' ? t('{p0} 项', { p0: payload.count }) : t('{p0} 个字段', { p0: payload.count })
        }
      ]
    case 'sql':
      return [
        { label: t('语句'), value: payload.statement },
        { label: t('行数'), value: String(payload.lines) }
      ]
    case 'jwt':
      return [
        { label: t('算法'), value: payload.algorithm },
        {
          label: t('状态'),
          value: payload.expired === null ? t('无过期时间') : payload.expired ? t('已过期') : t('未过期')
        }
      ]
    case 'url':
      return [
        { label: t('协议'), value: payload.protocol },
        { label: t('主机'), value: payload.host },
        { label: t('参数'), value: String(payload.params) }
      ]
    case 'timestamp':
      return [
        { label: t('精度'), value: payload.unit === 'seconds' ? t('秒级') : t('毫秒级') },
        { label: t('本地时间'), value: payload.local },
        { label: 'ISO 8601', value: payload.iso }
      ]
    case 'color':
      return [
        { label: 'HEX', value: payload.hex },
        { label: 'RGB', value: payload.rgb },
        { label: 'HSL', value: payload.hsl }
      ]
    case 'base64':
    case 'urlencoded':
      return [{ label: t('解码长度'), value: t('{p0} 字符', { p0: payload.decoded.length }) }]
    default:
      return []
  }
})

const quickPreview = computed(() => {
  const finding = quickFinding.value
  if (!finding) return ''
  if (finding.kind === 'jwt') {
    const text = JSON.stringify(finding.payload.claims, null, 2)
    return text.length > 600 ? `${text.slice(0, 600)}…` : text
  }
  if (finding.kind === 'base64' || finding.kind === 'urlencoded') {
    return finding.payload.preview
  }
  return ''
})

const quickTargetName = computed(() => {
  const path = quickFinding.value?.send?.path
  const tool = visibleTools.find((item) => item.path === path)
  return tool ? t(tool.name) : t('工具')
})

const allActions = computed(() =>
  buildSearchActions({
    navigate: (path) => router.push(path),
    addRecent: addToRecent,
    pluginCommands: pluginCommands.value,
    sendText: (payload, path) => sendResourceTo(payload, path),
    openSplit,
    currentPath: router.currentRoute.value.path,
    templates: resourceData.value.templates,
    connections: resourceData.value.connections,
    httpHistory: resourceData.value.httpHistory,
    imageHostHistory: resourceData.value.imageHostHistory,
    clipboardEntries: resourceData.value.clipboardEntries,
    recentDocs: resourceData.value.recentDocs,
    dbSnippets: resourceData.value.dbSnippets,
    searchQuery: searchQuery.value
  })
)

const recentActions = computed(() => {
  const byId = new Map(allActions.value.map((action) => [action.id, action]))
  const items = []
  for (const stored of recentList.value) {
    const action = byId.get(stored.id)
    if (!action || action.group === 'tool') continue
    items.push({
      ...action,
      id: `recent:${action.id}`,
      recordId: action.id,
      group: 'recent',
      categoryLabel: action.categoryLabel || ACTION_GROUP_LABELS[action.group]
    })
  }
  return items
})

const everything = computed(() => [...recentActions.value, ...allActions.value])

const activeCategory = ref('all')
const CATEGORY_ORDER = ['recent', 'tool', 'split', 'resource', 'command', 'settings', 'plugin']
const GROUP_RANK = Object.freeze({ recent: 0, tool: 1, split: 2, resource: 3, command: 4, settings: 5, plugin: 6 })

function sortByGroup(actions) {
  const rank = (action) => {
    const base = GROUP_RANK[action.group] ?? 99
    if (action.group !== 'tool') return base * 100
    return base * 100 + Math.max(0, MENU_GROUP_ORDER.indexOf(action.menuGroup))
  }
  return [...actions].sort((a, b) => rank(a) - rank(b))
}

const categoryTabs = computed(() => {
  const counts = new Map()
  for (const action of everything.value) {
    counts.set(action.group, (counts.get(action.group) || 0) + 1)
  }
  const tabs = [{ id: 'all', label: '全部', count: everything.value.length }]
  for (const id of CATEGORY_ORDER) {
    if (counts.get(id)) tabs.push({ id, label: ACTION_GROUP_LABELS[id], count: counts.get(id) })
  }
  return tabs
})

const matchedActions = computed(() => {
  const query = searchQuery.value.trim()
  const category = activeCategory.value
  if (category === 'all') {
    if (!query) {
      return sortByGroup(everything.value.filter((action) => action.group === 'tool' || action.group === 'recent'))
    }
    return sortByGroup(
      filterActions(
        everything.value.filter((action) => action.group !== 'recent'),
        query,
        t
      )
    )
  }
  const scoped = everything.value.filter((action) => action.group === category)
  return sortByGroup(query ? filterActions(scoped, query, t) : scoped)
})

const groupedActions = computed(() => {
  let index = 0
  const groups = []
  for (const action of matchedActions.value) {
    const id = action.group === 'tool' ? `tool:${action.menuGroup || ''}` : action.group
    let group = groups.find((item) => item.id === id)
    if (!group) {
      group = {
        id,
        label:
          action.group === 'tool'
            ? action.categoryLabel || ACTION_GROUP_LABELS.tool
            : ACTION_GROUP_LABELS[action.group],
        items: []
      }
      groups.push(group)
    }
    group.items.push({ action, index: index++ })
  }
  return groups
})

function showGroupTitle(group) {
  if (activeCategory.value === 'all') return true
  return groupedActions.value.length > 1 || group.id !== activeCategory.value
}

const resultsTitle = computed(() => {
  if (searchQuery.value.trim()) return t('搜索结果')
  if (activeCategory.value === 'all') return t('所有工具')
  return t(ACTION_GROUP_LABELS[activeCategory.value])
})

function showKindBadge(action) {
  return activeCategory.value === 'all' && action.group !== 'tool'
}

function setCategory(id) {
  if (activeCategory.value === id) return
  activeCategory.value = id
  activeIndex.value = 0
  nextTick(() => {
    if (resultsRef.value) resultsRef.value.scrollTop = 0
  })
  searchInput.value?.focus()
}

watch(
  () => props.visible,
  (newVal) => {
    if (newVal) {
      refreshCommandSources()
      nextTick(() => {
        searchInput.value?.focus()
      })
    } else {
      searchQuery.value = ''
      quickText.value = ''
      quickHidden.value = false
      quickCopied.value = false
      activeIndex.value = 0
      activeCategory.value = 'all'
    }
  }
)

function collectCommandEntries(plugins) {
  const commands = []
  for (const plugin of Array.isArray(plugins) ? plugins : []) {
    if (plugin?.enabled === false) continue
    for (const command of Array.isArray(plugin?.commands) ? plugin.commands : []) {
      commands.push({ ...command, plugin: plugin.name })
    }
    for (const action of Array.isArray(plugin?.sandbox?.actions) ? plugin.sandbox.actions : []) {
      commands.push({
        id: `sandbox-${action.id}`,
        title: action.title,
        subtitle: t('插件沙箱'),
        keywords: `沙箱 sandbox ${action.description || ''}`,
        action: 'run',
        target: action.id,
        plugin: plugin.name
      })
    }
  }
  return commands
}

function loadHttpHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HTTP_HISTORY_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((entry) => entry && typeof entry.url === 'string' && typeof entry.method === 'string')
      .slice(0, HTTP_HISTORY_LIMIT)
  } catch {
    return []
  }
}

async function loadConnections() {
  try {
    const config = await getConfig()
    const list = Array.isArray(config?.database?.connections) ? config.database.connections : []
    return list.map((conn) => ({
      name: conn?.name,
      engine: conn?.engine,
      host: conn?.host,
      port: conn?.port,
      database: conn?.database,
      group: conn?.group
    }))
  } catch {
    return []
  }
}

async function loadImageHostHistory() {
  try {
    const state = await imageHostState({ offset: 0 })
    return Array.isArray(state?.history?.items) ? state.history.items : []
  } catch {
    return []
  }
}

async function loadClipboardEntries() {
  try {
    const state = await clipboardHistory()
    return Array.isArray(state?.entries) ? state.entries : []
  } catch {
    return []
  }
}

async function loadRecentDocs() {
  try {
    const list = await mdListRecents()
    return Array.isArray(list?.recents) ? list.recents : []
  } catch {
    return []
  }
}

async function loadDbSnippets() {
  try {
    const state = await dbToolsState({})
    return Array.isArray(state?.snippets) ? state.snippets : []
  } catch {
    return []
  }
}

async function refreshCommandSources() {
  const list = await pluginsList()
  const plugins = Array.isArray(list) ? list : []
  pluginCommands.value = collectCommandEntries(plugins)
  const [connections, imageHostHistory, clipboardEntries, recentDocs, dbSnippets] = await Promise.all([
    loadConnections(),
    loadImageHostHistory(),
    loadClipboardEntries(),
    loadRecentDocs(),
    loadDbSnippets()
  ])
  resourceData.value = {
    templates: [...BUILTIN_TEMPLATES, ...collectPluginTemplates(plugins)],
    connections,
    httpHistory: loadHttpHistory(),
    imageHostHistory,
    clipboardEntries,
    recentDocs,
    dbSnippets
  }
  recentList.value = getRecentActions()
}

watch(searchQuery, () => {
  activeIndex.value = 0
  nextTick(() => {
    if (resultsRef.value) resultsRef.value.scrollTop = 0
  })
})

watch(activeIndex, scrollActiveIntoView)

function scrollActiveIntoView() {
  nextTick(() => {
    const container = resultsRef.value
    const active = container?.querySelector('.search-result-item.active')
    if (!container || !active) return
    const containerRect = container.getBoundingClientRect()
    const activeRect = active.getBoundingClientRect()
    if (activeRect.top < containerRect.top) {
      container.scrollTop -= containerRect.top - activeRect.top
    } else if (activeRect.bottom > containerRect.bottom) {
      container.scrollTop += activeRect.bottom - containerRect.bottom
    }
  })
}

function navigateDown() {
  if (activeIndex.value < matchedActions.value.length - 1) {
    activeIndex.value++
  }
}

function navigateUp() {
  if (activeIndex.value > 0) {
    activeIndex.value--
  }
}

function selectCurrent(e) {
  if (e && e.isComposing) return
  if (quickText.value && quickFinding.value?.send) {
    openQuickTarget()
    return
  }
  const action = matchedActions.value[activeIndex.value]
  if (action) selectEntry(action)
}

function selectEntry(action) {
  rememberAction(action)
  action.run()
  close()
}

function rememberAction(action) {
  if (!action || action.group === 'tool') return
  addRecentAction({
    id: action.recordId || action.id,
    title: action.title,
    subtitle: action.subtitle || ''
  })
}

function onInput() {
  quickText.value = ''
  quickHidden.value = false
  quickCopied.value = false
}

function onPaste(event) {
  const text = event.clipboardData?.getData('text/plain') || ''
  if (!text || !detectQuickInput(text)) return
  event.preventDefault()
  quickText.value = text
  quickHidden.value = false
  quickCopied.value = false
  searchQuery.value = ''
}

function dismissQuick() {
  quickHidden.value = true
  searchInput.value?.focus()
}

function openQuickTarget() {
  const send = quickFinding.value?.send
  if (!send) return
  sendResourceTo({ kind: 'text', text: send.text, title: send.title }, send.path)
  close()
}

async function copyQuick() {
  const copyText = quickFinding.value?.copyText
  if (!copyText) return
  quickCopied.value = await copyToClipboard(copyText)
}

function selectTool(tool) {
  if (tool.path === SETTINGS_PATH) {
    openSettings()
  } else {
    router.push(tool.path)
  }
  addToRecent(tool)
  close()
}

function close() {
  emit('close')
}
</script>

<style scoped>
.search-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--overlay-bg);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 80px;
  z-index: 9999;
}

.search-modal {
  width: 680px;
  max-width: calc(100vw - 32px);
  max-height: min(500px, calc(100vh - 112px));
  background: var(--surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: search-modal-in var(--motion-panel) var(--motion-ease);
}

.search-input-wrapper {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-color);
  gap: 12px;
}

.search-icon {
  width: var(--icon-size-sm);
  height: var(--icon-size-sm);
  color: var(--text-tertiary);
  flex-shrink: 0;
}

.search-input {
  flex: 1;
  border: none;
  outline: none;
  font-size: var(--font-size-md);
  background: transparent;
  color: var(--text-primary);
}

.search-overlay.is-xl .search-modal {
  width: 780px;
}

.search-overlay.is-xl .search-input-wrapper {
  padding: 14px 18px;
}

.search-overlay.is-xl .search-input {
  font-size: var(--font-size-lg);
}

.search-overlay.is-lg .search-modal {
  width: 720px;
}

.search-overlay.is-lg .search-input {
  font-size: var(--font-size-md);
}

.search-overlay.is-sm .search-modal {
  width: 600px;
}

.search-overlay.is-sm .search-input-wrapper {
  padding: 10px 14px;
}

.search-overlay.is-sm .search-input,
.search-overlay.is-sm .search-result-item {
  font-size: var(--font-size-sm);
}

.search-overlay.is-sm .search-result-item {
  padding: 8px 10px;
}

.search-overlay.is-xs .search-modal {
  width: 480px;
}

.search-overlay.is-xs .search-input-wrapper {
  padding: 8px 12px;
}

.search-overlay.is-xs .search-input,
.search-overlay.is-xs .search-result-item {
  font-size: var(--font-size-xs);
}

.search-overlay.is-xs .search-result-item {
  gap: 8px;
  padding: 6px 8px;
}

.search-input::placeholder {
  color: var(--text-tertiary);
}

.search-shortcut {
  font-size: var(--font-size-sm);
  color: var(--text-tertiary);
  background: var(--inset-bg);
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-weight: 500;
}

.search-categories {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--border-color);
  overflow-x: auto;
  scrollbar-width: none;
}

.search-categories::-webkit-scrollbar {
  display: none;
}

.search-category {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--control-height-sm);
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: var(--inset-bg);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: var(--transition-fast);
}

.search-category:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.search-category:focus-visible {
  outline: 2px solid var(--accent-color);
  outline-offset: 2px;
}

.search-category.active {
  border-color: var(--accent-color);
  background: var(--accent-color);
  color: var(--btn-primary-text);
}

.search-category-count {
  opacity: 0.6;
  font-variant-numeric: tabular-nums;
}

.search-category.active .search-category-count {
  opacity: 0.85;
}

.quick-card {
  margin: 12px 16px 0;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.quick-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.quick-kind {
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: rgba(var(--accent-rgb), 0.12);
  color: var(--accent-color);
  font-size: var(--font-size-xs);
  font-weight: 600;
  letter-spacing: 0.4px;
}

.quick-size {
  font-size: var(--font-size-xs);
  color: var(--text-tertiary);
}

.quick-spacer {
  flex: 1;
}

.quick-close {
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  font-size: var(--font-size-md);
  line-height: 1;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.quick-close:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.quick-body {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.quick-swatch {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  flex-shrink: 0;
}

.quick-details {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.quick-row {
  display: flex;
  gap: 12px;
  font-size: var(--font-size-sm);
  min-width: 0;
}

.quick-row-label {
  width: 64px;
  flex-shrink: 0;
  color: var(--text-tertiary);
}

.quick-row-value {
  flex: 1;
  min-width: 0;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-pre {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--inset-bg);
  color: var(--text-secondary);
  font-family: var(--font-mono, monospace);
  font-size: var(--font-size-xs);
  line-height: 1.5;
  max-height: 120px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.quick-actions {
  display: flex;
  gap: 8px;
}

.section-title {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--text-tertiary);
  padding: 8px 16px 4px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.recent-section {
  flex-shrink: 0;
  border-bottom: 1px solid var(--border-color);
}

.recent-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 16px 12px;
}

.recent-tool-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px 4px 4px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--font-size-xs);
  cursor: pointer;
  transition: var(--transition-fast);
}

.recent-tool-item:hover {
  color: var(--text-primary);
  border-color: var(--accent-color);
}

.recent-tool-item .tool-icon {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-xs);
}

.recent-tool-item .tool-icon :deep(svg) {
  width: var(--icon-size-2xs);
  height: var(--icon-size-2xs);
}

.recent-tool-name {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.all-tools-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.all-tools-section .search-results {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.search-results {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.search-group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--text-tertiary);
  padding: 8px 12px 4px;
  letter-spacing: 0.4px;
}

.search-group-count {
  font-weight: 500;
  opacity: 0.75;
  font-variant-numeric: tabular-nums;
}

.search-result-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: var(--transition-fast);
}

.search-result-item:hover,
.search-result-item.active {
  background: rgba(var(--accent-rgb), 0.08);
}

.search-result-item.active {
  background: rgba(var(--accent-rgb), 0.14);
  box-shadow: inset 2px 0 0 var(--accent-color);
}

.tool-icon {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-gradient);
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

.tool-icon :deep(svg) {
  width: var(--icon-size-sm);
  height: var(--icon-size-sm);
  color: var(--text-inverse);
}

.tool-info {
  flex: 1;
  min-width: 0;
}

.tool-name {
  font-size: var(--font-size-base);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 2px;
}

.tool-desc {
  font-size: var(--font-size-sm);
  color: var(--text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.action-kind {
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--inset-bg);
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  font-weight: 500;
  vertical-align: middle;
}

.search-empty {
  padding: 40px 20px;
  text-align: center;
  color: var(--text-tertiary);
  font-size: var(--font-size-base);
}

.search-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px;
  border-top: 1px solid var(--border-color);
  background: var(--surface-muted);
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.search-footer-count {
  font-variant-numeric: tabular-nums;
}

/* 入场动画只作用于卡片：遮罩层始终不透明，动画帧被节流时也不会留下不可见却拦截点击的全屏层 */
@keyframes search-modal-in {
  from {
    transform: translateY(-8px) scale(0.98);
    opacity: 0.85;
  }
}

@media (prefers-reduced-motion: reduce) {
  .search-modal {
    animation: none;
  }
}
</style>
