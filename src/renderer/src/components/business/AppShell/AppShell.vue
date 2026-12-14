<template>
  <div
    ref="shellRef"
    :class="[$style.appShell, 'app-shell', { [$style.collapsed]: collapsed, [$style.isResizing]: sidebarResizing }]"
    :style="sidebarStyle"
  >
    <AppTitleBar />

    <div :class="$style.appBody">
      <aside :class="$style.appSidebar">
        <div :class="$style.sidebarBrand">
          <img :src="iconUrl" alt="NToolBox" :class="$style.sidebarBrandLogo" />
          <span :class="$style.sidebarBrandName">NToolBox</span>
        </div>

        <nav :class="$style.navScroll">
          <div v-for="section in sections" :key="section.title" :class="$style.navSection">
            <div :class="$style.navSectionTitle">
              {{ section.title }}
            </div>
            <div v-for="tool in section.tools" :key="tool.path" :class="$style.navRow">
              <button
                type="button"
                :class="[$style.navItem, navItemClass(tool)]"
                :title="toolTitle(tool)"
                @click="navigate(tool)"
                @dragover="onToolDragOver($event, tool)"
                @dragleave="onToolDragLeave(tool)"
                @drop="onToolDrop($event, tool)"
              >
                <span :class="$style.navIcon" v-html="tool.icon" />
                <span :class="$style.navLabel">{{ t(tool.name) }}</span>
                <span
                  v-if="navBadge(tool)"
                  :class="[$style.navBadge, $style[navBadge(tool).tone]]"
                  :title="navBadge(tool).label"
                  :aria-label="navBadge(tool).label"
                >
                  {{ navBadge(tool).count || '' }}
                </span>
              </button>
              <button
                v-if="canPin(tool)"
                type="button"
                :class="[$style.navPin, { [$style.isPinned]: isPinned(tool) }]"
                :title="isPinned(tool) ? t('取消侧栏置顶') : t('侧栏置顶')"
                :aria-label="isPinned(tool) ? t('取消侧栏置顶') : t('侧栏置顶')"
                :aria-pressed="isPinned(tool)"
                @click.stop="togglePin(tool)"
              >
                <AppIcon name="pin" :size="13" />
              </button>
            </div>
          </div>
        </nav>

        <div :class="$style.sidebarFooter">
          <button
            v-for="tool in footerTools"
            :key="tool.path"
            type="button"
            :class="[$style.navItem, navItemClass(tool)]"
            :title="t(tool.name)"
            @click="navigate(tool)"
            @dragover="onToolDragOver($event, tool)"
            @dragleave="onToolDragLeave(tool)"
            @drop="onToolDrop($event, tool)"
          >
            <span :class="$style.navIcon" v-html="tool.icon" />
            <span :class="$style.navLabel">{{ t(tool.name) }}</span>
          </button>
          <button type="button" :class="$style.navItem" :title="t('设置')" @click="openSettings">
            <span :class="$style.navIcon" v-html="settingsTool?.icon" />
            <span :class="$style.navLabel">{{ t('设置') }}</span>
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

      <div :class="[$style.shellMain, 'shell-main']">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useCssModule, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { openSettings as openSettingsWindow, patchConfig, platform } from '@/ipc'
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
import { disabledToolModules } from '@/composables/toolModuleState'
import {
  draggingKind,
  sendResourceTo,
  useChatAttention,
  useConfig,
  usePaneResize,
  useSidebar,
  useToast
} from '@/composables'
import { t } from '@/i18n'
import SplitHandle from '@/components/layout/SplitHandle/SplitHandle.vue'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppTitleBar from '@/components/business/AppTitleBar/AppTitleBar.vue'
import iconUrl from '@resources/icon.png'

const isMac = platform === 'darwin'

const css = useCssModule()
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
const footerTools = computed(() => getToolsByMenuGroup('extensions', disabledToolModules.value))

const { config } = useConfig()
const { showWarning } = useToast()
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
  pinnedPaths.value
    .map((path) => getToolByPath(path))
    .filter((tool) => isPinnableTool(tool) && !disabledToolModules.value.includes(tool.id))
)

const sections = computed(() => {
  const home = homeTool ? [homeTool] : []
  const disabled = disabledToolModules.value
  const fileTools = getToolsByMenuGroup('file', disabled).filter((tool) => tool.path !== '/')
  return [
    ...(pinnedTools.value.length ? [{ title: t('已置顶'), tools: pinnedTools.value }] : []),
    { title: t('概览'), tools: home },
    { title: t('核心'), tools: getToolsByMenuGroup('primary', disabled) },
    ...(fileTools.length ? [{ title: t('文件'), tools: fileTools }] : []),
    { title: t('开发工具'), tools: getToolsByMenuGroup('dev', disabled) },
    { title: t('文本与内容'), tools: getToolsByMenuGroup('content', disabled) },
    { title: t('系统与资源'), tools: getToolsByMenuGroup('system', disabled) }
  ].filter((section) => section.tools.length > 0)
})

function canPin(tool) {
  return !collapsed.value && !isNarrow.value && isPinnableTool(tool)
}

function isPinned(tool) {
  return pinnedPaths.value.includes(tool.path)
}

async function togglePin(tool) {
  if (!isPinned(tool) && pinnedPaths.value.length >= PINNED_TOOLS_MAX) {
    showWarning(t('最多置顶 {p0} 个工具', { p0: PINNED_TOOLS_MAX }))
    return
  }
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
    [css.active]: isActive(tool),
    [css.canDrop]: canDropOn(tool),
    [css.dropHover]: dropTargetPath.value === tool.path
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

<style module lang="scss" src="./style.module.scss"></style>
