<template>
  <div ref="shellRef" class="app-shell" :class="{ collapsed, 'is-resizing': sidebarResizing }" :style="sidebarStyle">
    <AppTitleBar />

    <div class="app-body">
      <aside class="app-sidebar">
        <div class="sidebar-brand">
          <img :src="iconUrl" alt="NToolBox" class="sidebar-brand-logo" />
          <span class="sidebar-brand-name">NToolBox</span>
        </div>

        <nav class="nav-scroll">
          <div v-for="section in sections" :key="section.title" class="nav-section">
            <div class="nav-section-title">
              {{ section.title }}
            </div>
            <div v-for="tool in section.tools" :key="tool.path" class="nav-row">
              <button
                type="button"
                class="nav-item"
                :class="navItemClass(tool)"
                :title="toolTitle(tool)"
                @click="navigate(tool)"
                @dragover="onToolDragOver($event, tool)"
                @dragleave="onToolDragLeave(tool)"
                @drop="onToolDrop($event, tool)"
              >
                <span class="nav-icon" v-html="tool.icon" />
                <span class="nav-label">{{ t(tool.name) }}</span>
                <span
                  v-if="navBadge(tool)"
                  class="nav-badge"
                  :class="navBadge(tool).tone"
                  :title="navBadge(tool).label"
                  :aria-label="navBadge(tool).label"
                >
                  {{ navBadge(tool).count || '' }}
                </span>
              </button>
              <button
                v-if="canPin(tool)"
                type="button"
                class="nav-pin"
                :class="{ 'is-pinned': isPinned(tool) }"
                :title="isPinned(tool) ? t('取消置顶') : t('置顶')"
                :aria-label="isPinned(tool) ? t('取消置顶') : t('置顶')"
                :aria-pressed="isPinned(tool)"
                @click.stop="togglePin(tool)"
              >
                <AppIcon name="pin" :size="13" />
              </button>
            </div>
          </div>
        </nav>

        <div class="sidebar-footer">
          <button
            v-for="tool in footerTools"
            :key="tool.path"
            type="button"
            class="nav-item"
            :class="navItemClass(tool)"
            :title="t(tool.name)"
            @click="navigate(tool)"
            @dragover="onToolDragOver($event, tool)"
            @dragleave="onToolDragLeave(tool)"
            @drop="onToolDrop($event, tool)"
          >
            <span class="nav-icon" v-html="tool.icon" />
            <span class="nav-label">{{ t(tool.name) }}</span>
          </button>
          <button type="button" class="nav-item" :title="t('设置')" @click="openSettings">
            <span class="nav-icon" v-html="settingsTool?.icon" />
            <span class="nav-label">{{ t('设置') }}</span>
          </button>
        </div>
      </aside>
      <SplitHandle
        v-if="!collapsed && !isNarrow"
        orientation="vertical"
        :resizing="sidebarResizing"
        :label="t('拖动调整导航栏宽度')"
        @pointerdown="startSidebarResize"
        @keydown="onSidebarKeydown"
      />

      <div class="shell-main">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { openSettings as openSettingsWindow, patchConfig, platform } from '@/api'
import {
  SETTINGS_PATH,
  addToRecent,
  getToolByPath,
  getToolsByMenuGroup,
  isPinnableTool,
  normalizePinnedTools,
  PINNED_TOOLS_MAX,
  tools
} from '@shared/navTools'
import { canSendResourceTo, parseSendResource, SEND_TRANSFER_TYPE } from '@shared/sendTo'
import { draggingKind, sendResourceTo, useChatAttention, useConfig, usePaneResize, useSidebar } from '@/composables'
import { t } from '@/i18n'
import SplitHandle from '@/components/layout/SplitHandle.vue'
import AppIcon from '@/components/base/AppIcon.vue'
import AppTitleBar from './AppTitleBar.vue'
import iconUrl from '@assets/icon.png'

const isMac = platform === 'darwin'

const route = useRoute()
const router = useRouter()
const { collapsed } = useSidebar()

const shellRef = ref(null)
const narrowQuery = window.matchMedia('(max-width: 1000px)')
const isNarrow = ref(narrowQuery.matches)
const {
  size: sidebarWidth,
  resizing: sidebarResizing,
  startResize: startSidebarResize,
  onKeydown: onSidebarKeydown
} = usePaneResize({
  key: 'appSidebarWidth',
  initial: 232,
  min: 200,
  max: 360,
  direction: 'horizontal',
  container: () => shellRef.value
})
const sidebarStyle = computed(() => {
  if (collapsed.value || isNarrow.value) return null
  return { '--sidebar-width': `${sidebarWidth.value}px` }
})
const syncNarrow = () => {
  isNarrow.value = narrowQuery.matches
}

onMounted(() => narrowQuery.addEventListener('change', syncNarrow))
onUnmounted(() => narrowQuery.removeEventListener('change', syncNarrow))

const homeTool = tools.find((tool) => tool.path === '/')
const settingsTool = tools.find((tool) => tool.path === SETTINGS_PATH)
const footerTools = getToolsByMenuGroup('extensions')

const { config } = useConfig()
const pinnedPaths = ref([])
watch(
  () => config.value?.app?.pinned_tools,
  (value) => {
    if (!Array.isArray(value)) return
    const normalized = normalizePinnedTools(value)
    if (normalized.join('\n') !== pinnedPaths.value.join('\n')) pinnedPaths.value = normalized
  },
  { immediate: true }
)

const pinnedTools = computed(() =>
  pinnedPaths.value.map((path) => getToolByPath(path)).filter((tool) => isPinnableTool(tool))
)

const sections = computed(() => {
  const home = homeTool ? [homeTool] : []
  const fileTools = getToolsByMenuGroup('file').filter((tool) => tool.path !== '/')
  return [
    ...(pinnedTools.value.length ? [{ title: t('已置顶'), tools: pinnedTools.value }] : []),
    { title: t('概览'), tools: home },
    { title: t('核心'), tools: getToolsByMenuGroup('primary') },
    ...(fileTools.length ? [{ title: t('文件'), tools: fileTools }] : []),
    { title: t('开发工具'), tools: getToolsByMenuGroup('dev') },
    { title: t('文本与内容'), tools: getToolsByMenuGroup('content') },
    { title: t('系统与资源'), tools: getToolsByMenuGroup('system') }
  ].filter((section) => section.tools.length > 0)
})

function canPin(tool) {
  return !collapsed.value && !isNarrow.value && isPinnableTool(tool)
}

function isPinned(tool) {
  return pinnedPaths.value.includes(tool.path)
}

async function togglePin(tool) {
  const next = isPinned(tool)
    ? pinnedPaths.value.filter((path) => path !== tool.path)
    : [...pinnedPaths.value, tool.path].slice(0, PINNED_TOOLS_MAX)
  const previous = pinnedPaths.value
  pinnedPaths.value = next
  const saved = await patchConfig({ app: { pinned_tools: next } })
  if (!saved) pinnedPaths.value = previous
}

function isActive(tool) {
  return route.path === tool.path
}

const chatAttention = useChatAttention()

function navBadge(tool) {
  if (tool.path !== '/chat') return null
  if (chatAttention.approvals > 0) {
    return {
      count: chatAttention.approvals,
      tone: 'warning',
      label: t('{count} 个操作待授权', { count: chatAttention.approvals })
    }
  }
  if (chatAttention.running) return { count: 0, tone: 'running', label: t('AI 正在运行') }
  if (chatAttention.unread > 0) {
    return {
      count: chatAttention.unread,
      tone: 'unread',
      label: t('{count} 个会话未读', { count: chatAttention.unread })
    }
  }
  return null
}

const dropTargetPath = ref('')

function canDropOn(tool) {
  return Boolean(draggingKind.value && canSendResourceTo(tool.path, draggingKind.value))
}

function navItemClass(tool) {
  return {
    active: isActive(tool),
    'can-drop': canDropOn(tool),
    'drop-hover': dropTargetPath.value === tool.path
  }
}

function onToolDragOver(event, tool) {
  if (!canDropOn(tool)) return
  event.preventDefault()
  event.dataTransfer.dropEffect = 'copy'
  dropTargetPath.value = tool.path
}

function onToolDragLeave(tool) {
  if (dropTargetPath.value === tool.path) dropTargetPath.value = ''
}

function onToolDrop(event, tool) {
  if (!canDropOn(tool)) return
  event.preventDefault()
  const serialized = event.dataTransfer.getData(SEND_TRANSFER_TYPE) || event.dataTransfer.getData('text/plain')
  dropTargetPath.value = ''
  const resource = parseSendResource(serialized)
  if (resource && sendResourceTo(resource, tool.path)) addToRecent(tool)
}

function toolTitle(tool) {
  const name = t(tool.name)
  if (!tool.accelerator) return name
  const label = isMac
    ? tool.accelerator.replace('CmdOrCtrl+', '⌘').replace('Shift+', '⇧').replace('Alt+', '⌥').replaceAll('+', '')
    : tool.accelerator.replace('CmdOrCtrl+', 'Ctrl+')
  return `${name} · ${label}`
}

function navigate(tool) {
  addToRecent(tool)
  router.push(tool.path)
}

function openSettings() {
  openSettingsWindow()
}
</script>

<style scoped>
.app-shell {
  --sidebar-width: 232px;

  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: var(--app-bg);
}

.app-shell.collapsed {
  --sidebar-width: 84px;
}

.app-shell.is-resizing .app-sidebar {
  transition: none;
}

.app-body {
  flex: 1;
  display: flex;
  min-height: 0;
  overflow: hidden;
  /* 分隔线放在标题栏下沿之外，避免被右上角原生窗口控制按钮的覆盖层遮住 */
  border-top: 1px solid var(--shell-border);
}

.app-sidebar {
  width: var(--sidebar-width);
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  padding: 12px;
  background: var(--shell-sidebar-bg);
  border-right: 1px solid var(--shell-border);
  color: var(--shell-text);
  transition: width var(--motion-slow) var(--motion-ease);
  overflow: hidden;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-height: 24px;
  margin-bottom: 6px;
  padding: 0 4px 8px;
  border-bottom: 1px solid var(--shell-divider);
  color: var(--shell-text-strong);
  overflow: hidden;
}

.sidebar-brand-logo {
  width: var(--icon-size-sm);
  height: var(--icon-size-sm);
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  object-fit: contain;
}

.sidebar-brand-name {
  font-size: var(--font-size-dense);
  font-weight: 650;
  letter-spacing: 0.2px;
  white-space: nowrap;
}

.nav-item:focus-visible {
  outline: 2px solid var(--accent-color);
  outline-offset: 2px;
}

.nav-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 4px 0;
  scrollbar-width: thin;
  scrollbar-color: var(--shell-scrollbar) transparent;
}

.nav-scroll::-webkit-scrollbar {
  width: 6px;
}

.nav-scroll::-webkit-scrollbar-thumb {
  background: var(--shell-scrollbar);
  border-radius: var(--radius-xs);
}

.nav-section + .nav-section {
  margin-top: 14px;
}

.nav-section-title {
  max-height: 32px;
  overflow: hidden;
  padding: 0 10px 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
  letter-spacing: 0.6px;
  color: var(--shell-text-muted);
  white-space: nowrap;
  transition:
    opacity var(--motion-fast) var(--motion-ease),
    max-height var(--motion-fast) var(--motion-ease),
    padding var(--motion-fast) var(--motion-ease);
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: var(--font-size-base);
  text-align: left;
  cursor: pointer;
  transition: var(--transition-fast);
}

.nav-item:hover {
  background: var(--shell-hover-bg);
  color: var(--shell-text-strong);
}

.nav-item.active {
  background: var(--shell-active-bg);
  color: var(--shell-active-text);
}

.nav-item.can-drop {
  outline: 1px dashed var(--accent-color);
  outline-offset: -1px;
}

.nav-item.drop-hover {
  background: var(--shell-active-bg);
  color: var(--shell-active-text);
  outline-style: solid;
}

.nav-row {
  position: relative;
}

.nav-pin {
  position: absolute;
  top: 50%;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--shell-text-muted);
  cursor: pointer;
  opacity: 0;
  transform: translateY(-50%);
  transition:
    opacity var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease),
    background var(--motion-fast) var(--motion-ease);
}

.nav-row:hover .nav-pin,
.nav-pin:focus-visible,
.nav-pin.is-pinned {
  opacity: 1;
}

.nav-pin:hover {
  background: var(--shell-hover-bg);
  color: var(--shell-text-strong);
}

.nav-pin.is-pinned {
  color: var(--accent-color);
}

/* 选中项背景为强调色实底：置顶/悬停图钉改用反色文字，避免与背景同色不可见 */
.nav-row:has(.nav-item.active) .nav-pin {
  color: var(--shell-active-text);
}

.nav-row:has(.nav-item.active) .nav-pin:hover {
  background: rgba(255, 255, 255, 0.16);
  color: var(--shell-active-text);
}

.nav-pin:focus-visible {
  outline: 2px solid var(--accent-color);
  outline-offset: 1px;
}

.app-shell.collapsed .nav-pin {
  display: none;
}

.nav-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 17px;
  height: 17px;
  flex-shrink: 0;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--warning-color);
  color: var(--shell-active-text);
  font-size: calc(10px * var(--font-scale));
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.nav-badge.running {
  width: 10px;
  min-width: 10px;
  height: 10px;
  padding: 0;
  border: 2px solid rgba(var(--accent-rgb), 0.25);
  border-top-color: var(--accent-color);
  background: transparent;
  animation: nav-badge-spin 0.9s linear infinite;
}

@keyframes nav-badge-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .nav-badge.running {
    animation-duration: 3s;
  }
}

.app-shell.collapsed .nav-row .nav-badge {
  position: absolute;
  top: 5px;
  right: 5px;
  min-width: 14px;
  height: 14px;
  padding: 0 4px;
  font-size: calc(9px * var(--font-scale));
}

.app-shell.collapsed .nav-row .nav-badge.running {
  min-width: 8px;
  height: 8px;
  padding: 0;
}

.nav-icon {
  display: inline-flex;
  width: var(--icon-size-xs);
  height: var(--icon-size-xs);
  flex-shrink: 0;
}

.nav-icon :deep(svg) {
  width: 100%;
  height: 100%;
}

.nav-label {
  flex: 1;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition:
    opacity var(--motion-fast) var(--motion-ease),
    transform var(--motion-fast) var(--motion-ease),
    max-width var(--motion-fast) var(--motion-ease);
}

.sidebar-footer {
  flex-shrink: 0;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--shell-divider);
}

.sidebar-footer .nav-item + .nav-item {
  margin-top: 2px;
}

.shell-main {
  flex: 1;
  min-width: 0;
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--app-bg);
}

.app-shell.collapsed .app-sidebar {
  padding: 12px 4px;
}

.app-shell.collapsed .sidebar-brand {
  justify-content: center;
  padding-left: 0;
  padding-right: 0;
}

.app-shell.collapsed .sidebar-brand-name {
  display: none;
}

.app-shell.collapsed .nav-section-title {
  max-height: 0;
  padding-bottom: 0;
  opacity: 0;
}

.app-shell.collapsed .nav-item .nav-label {
  max-width: 0;
  opacity: 0;
  transform: translateX(-4px);
  pointer-events: none;
}

.app-shell.collapsed .nav-item {
  justify-content: center;
  gap: 0;
  padding: 9px 0;
}

@media (max-width: 1000px) {
  .app-shell {
    --sidebar-width: 84px;
  }

  .app-sidebar {
    padding: 12px 4px;
  }

  .sidebar-brand {
    justify-content: center;
    padding-left: 0;
    padding-right: 0;
  }

  .sidebar-brand-name {
    display: none;
  }

  .nav-section-title {
    max-height: 0;
    padding-bottom: 0;
    opacity: 0;
  }

  .nav-item .nav-label {
    max-width: 0;
    opacity: 0;
    transform: translateX(-4px);
    pointer-events: none;
  }

  .nav-item {
    justify-content: center;
    gap: 0;
    padding: 9px 0;
  }
}
</style>
