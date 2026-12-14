<template>
  <header
    :class="[$style.appTitlebar, $style[styleKey('platform', platform)], 'app-drag']"
    @dblclick="onTitlebarDoubleClick"
  >
    <div :class="[$style.titlebarNav, $style.noDrag, 'app-no-drag']" role="group" :aria-label="t('导航')">
      <button
        type="button"
        :class="$style.titlebarTool"
        :title="collapsed ? t('展开侧边栏') : t('收起侧边栏')"
        :aria-label="collapsed ? t('展开侧边栏') : t('收起侧边栏')"
        @click="toggleSidebar"
      >
        <AppIcon
          name="panel-left"
          :class="[$style.titlebarCollapseIcon, { [$style.collapsed]: collapsed }]"
          :stroke-width="2.2"
        />
      </button>
      <button
        type="button"
        :class="$style.titlebarTool"
        :title="t('返回上一页')"
        :aria-label="t('返回上一页')"
        :disabled="!canGoBack"
        @click="goBack"
      >
        <AppIcon name="arrow-left" :stroke-width="2.2" />
      </button>
      <button
        type="button"
        :class="$style.titlebarTool"
        :title="t('前进下一页')"
        :aria-label="t('前进下一页')"
        :disabled="!canGoForward"
        @click="goForward"
      >
        <AppIcon name="arrow-right" :stroke-width="2.2" />
      </button>
    </div>

    <span :class="$style.titlebarDivider" aria-hidden="true" />

    <div ref="menuRootRef" :class="[$style.titlebarMenus, $style.noDrag, 'app-no-drag']" role="menubar">
      <div v-for="menu in menus" :key="menu.key" :class="$style.menuEntry" @mouseenter="onMenuHover(menu.key)">
        <button
          type="button"
          :class="[$style.menuTrigger, { [$style.open]: openMenu === menu.key }]"
          :aria-expanded="openMenu === menu.key"
          aria-haspopup="menu"
          @click="toggleMenu(menu.key)"
        >
          {{ menu.label }}
        </button>

        <Transition name="menu-pop">
          <div v-if="openMenu === menu.key" v-clamp-viewport :class="$style.menuPopup" role="menu">
            <template v-for="(item, index) in menu.items" :key="index">
              <div v-if="item.type === 'separator'" :class="$style.menuSeparator" role="separator" />
              <button
                v-else
                type="button"
                :class="[$style.menuOption, { [$style.active]: activeMenuIndex === index }]"
                role="menuitem"
                @mouseenter="activeMenuIndex = index"
                @click="selectItem(item)"
              >
                <span :class="$style.menuOptionLabel">{{ item.label }}</span>
                <span v-if="item.shortcut" :class="$style.menuOptionShortcut">{{ item.shortcut }}</span>
              </button>
            </template>
          </div>
        </Transition>
      </div>
    </div>

    <span :class="$style.titlebarSpacer" aria-hidden="true" />

    <button
      v-if="attention"
      type="button"
      :class="[$style.attentionPill, $style.noDrag, 'app-no-drag', $style[attention.tone]]"
      :title="attention.label"
      @click="gotoChat"
    >
      <span :class="[$style.attentionDot, { [$style.spin]: attention.tone === 'running' }]" aria-hidden="true" />
      {{ attention.text }}
    </button>

    <NotificationCenter />

    <WindowControls
      v-if="!isMac"
      :fullscreen="isFullscreen"
      @minimize="windowMinimize"
      @maximize="windowToggleMaximize"
      @exit-fullscreen="menuAction('toggle-fullscreen')"
      @close="windowClose"
    />
  </header>
</template>

<script setup lang="ts">
import { styleKey } from '@/utils/css'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useCssModule } from 'vue'
import { useRouter } from 'vue-router'
import {
  getConfig,
  menuAction,
  onConfigChanged,
  onWindowFullscreen,
  openSettings,
  platform,
  windowClose,
  windowIsFullscreen,
  windowMinimize,
  windowToggleMaximize
} from '@/ipc'
import { openUpdateCenter } from '@/composables'
import { useChatAttention, useSidebar } from '@/composables'
import { t } from '@/i18n'
import { SETTINGS_PATH, getToolAccelerator, getToolByPath } from '@shared/navTools'
import { PLUGIN_DEVELOPMENT_HELP_PATH } from '@shared/help'
import WindowControls from '@/components/electron/WindowControls/WindowControls.vue'
import NotificationCenter from '@/components/electron/NotificationCenter/NotificationCenter.vue'

const css = useCssModule()
const isMac = platform === 'darwin'
const isDev = import.meta.env.DEV

const router = useRouter()
const { collapsed, toggleSidebar } = useSidebar()
const chatAttention = useChatAttention()

const attention = computed(() => {
  if (chatAttention.approvals > 0) {
    return {
      tone: 'warning',
      text: t('{count} 个操作待授权', { count: chatAttention.approvals }),
      label: t('点击前往 AI 助手处理授权')
    }
  }
  if (chatAttention.running) {
    return { tone: 'running', text: t('AI 运行中'), label: t('AI 正在执行任务，点击查看') }
  }
  if (chatAttention.unread > 0) {
    return {
      tone: 'unread',
      text: t('{count} 个会话未读', { count: chatAttention.unread }),
      label: t('点击查看新任务')
    }
  }
  return null
})

function gotoChat() {
  router.push('/chat')
}

const historyState = ref(router.options.history.state || {})
const removeHistoryListener = router.afterEach(() => {
  historyState.value = router.options.history.state || {}
})

const canGoBack = computed(() => Boolean(historyState.value.back))
const canGoForward = computed(() => Boolean(historyState.value.forward))

function goBack() {
  if (canGoBack.value) router.back()
}

function goForward() {
  if (canGoForward.value) router.forward()
}

const menuRootRef = ref(null)
const openMenu = ref(null)
const activeMenuIndex = ref(-1)
const shortcuts = ref({})
const isFullscreen = ref(false)
let removeConfigListener = null
let removeFullscreenListener = null

async function loadShortcuts() {
  try {
    const config = await getConfig()
    shortcuts.value = config?.app.shortcuts || {}
  } catch {
    shortcuts.value = {}
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeyDown)
  window.addEventListener('blur', closeMenu)
  removeConfigListener = onConfigChanged(loadShortcuts)
  removeFullscreenListener = onWindowFullscreen((value) => {
    isFullscreen.value = Boolean(value)
  })
  windowIsFullscreen().then((value) => {
    isFullscreen.value = Boolean(value)
  })
  loadShortcuts()
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeyDown)
  window.removeEventListener('blur', closeMenu)
  removeConfigListener?.()
  removeFullscreenListener?.()
  removeHistoryListener()
})

function onDocumentPointerDown(event) {
  if (!menuRootRef.value?.contains(event.target)) closeMenu()
}

function onTitlebarDoubleClick(event) {
  if (isFullscreen.value) return
  if (event.target.closest(`button, .${css.menuEntry}`)) return
  windowToggleMaximize()
}

function onDocumentKeyDown(event) {
  if (!openMenu.value) return

  if (event.key === 'Escape') {
    closeMenu()
    return
  }

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    moveActive(event.key === 'ArrowDown' ? 1 : -1)
    return
  }

  if (event.key === 'Enter' && activeMenuIndex.value >= 0 && !event.target.closest?.(`.${css.menuOption}`)) {
    const menu = menus.value.find((entry) => entry.key === openMenu.value)
    const item = menu?.items[activeMenuIndex.value]
    if (item && item.type !== 'separator') {
      event.preventDefault()
      selectItem(item)
    }
  }
}

function moveActive(delta) {
  const menu = menus.value.find((entry) => entry.key === openMenu.value)
  if (!menu) return

  const indexes = menu.items
    .map((item, index) => (item.type === 'separator' ? -1 : index))
    .filter((index) => index >= 0)
  if (!indexes.length) return

  const current = indexes.indexOf(activeMenuIndex.value)
  const next = current === -1 ? (delta > 0 ? 0 : indexes.length - 1) : current + delta
  activeMenuIndex.value = indexes[Math.min(indexes.length - 1, Math.max(0, next))]
  scrollActiveMenuIntoView()
}

function scrollActiveMenuIntoView() {
  nextTick(() => {
    const container = menuRootRef.value?.querySelector(`.${css.menuPopup}`)
    const active = container?.querySelector(`.${css.menuOption}.${css.active}`)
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

function formatAccelerator(accelerator) {
  if (!accelerator) return ''
  const modifiers = []
  let key = ''

  for (const part of accelerator.split('+')) {
    if (part === 'CmdOrCtrl' || part === 'Command' || part === 'Cmd') {
      modifiers.push(isMac ? '⌘' : 'Ctrl')
    } else if (part === 'Ctrl' || part === 'Control') {
      modifiers.push(isMac ? '⌃' : 'Ctrl')
    } else if (part === 'Alt' || part === 'Option') {
      modifiers.push(isMac ? '⌥' : 'Alt')
    } else if (part === 'Shift') {
      modifiers.push(isMac ? '⇧' : 'Shift')
    } else {
      key = part
    }
  }

  if (isMac) {
    const order = ['⌃', '⌥', '⇧', '⌘']
    return order.filter((modifier) => modifiers.includes(modifier)).join('') + key
  }

  const order = ['Ctrl', 'Alt', 'Shift']
  return [...order.filter((modifier) => modifiers.includes(modifier)), key].join('+')
}

const menus = computed(() => {
  const settingsTool = getToolByPath(SETTINGS_PATH)

  const fileItems = [
    ...(settingsTool
      ? [
          {
            label: t(settingsTool.name),
            action: 'open-settings',
            shortcut: formatAccelerator(getToolAccelerator(settingsTool, shortcuts.value))
          },
          { type: 'separator' }
        ]
      : []),
    { label: t('隐藏窗口'), action: 'hide-window', shortcut: isMac ? '⌘H' : '' },
    { label: t('关闭窗口'), action: 'close-window', shortcut: isMac ? '⌘W' : 'Alt+F4' }
  ]

  const editItems = [
    { label: t('撤销'), action: 'edit-undo', shortcut: formatAccelerator('CmdOrCtrl+Z') },
    { label: t('重做'), action: 'edit-redo', shortcut: formatAccelerator('Shift+CmdOrCtrl+Z') },
    { type: 'separator' },
    { label: t('剪切'), action: 'edit-cut', shortcut: formatAccelerator('CmdOrCtrl+X') },
    { label: t('复制'), action: 'edit-copy', shortcut: formatAccelerator('CmdOrCtrl+C') },
    { label: t('粘贴'), action: 'edit-paste', shortcut: formatAccelerator('CmdOrCtrl+V') },
    { label: t('全选'), action: 'select-all', shortcut: formatAccelerator('CmdOrCtrl+A') }
  ]

  const viewItems = [
    { label: t('重新载入'), action: 'reload', shortcut: formatAccelerator('CmdOrCtrl+R') },
    { label: t('强制重新载入'), action: 'force-reload', shortcut: formatAccelerator('Shift+CmdOrCtrl+R') },
    { type: 'separator' },
    { label: t('实际大小'), action: 'reset-zoom', shortcut: formatAccelerator('CmdOrCtrl+0') },
    { label: t('放大'), action: 'zoom-in', shortcut: formatAccelerator('CmdOrCtrl+=') },
    { label: t('缩小'), action: 'zoom-out', shortcut: formatAccelerator('CmdOrCtrl+-') },
    { type: 'separator' },
    { label: t('切换全屏'), action: 'toggle-fullscreen', shortcut: isMac ? '⌃⌘F' : 'F11' }
  ]

  const helpItems = [
    { label: t('插件开发说明'), action: 'plugin-development' },
    { type: 'separator' },
    { label: t('检查更新'), action: 'check-updates' },
    { label: t('关于软件'), action: 'about' },
    ...(isDev
      ? [
          { type: 'separator' },
          {
            label: t('开发者工具'),
            action: 'toggle-devtools',
            shortcut: isMac ? '⌥⌘I' : 'F12'
          }
        ]
      : [])
  ]

  return [
    { key: 'file', label: t('文件'), items: fileItems },
    { key: 'edit', label: t('编辑'), items: editItems },
    { key: 'view', label: t('视图'), items: viewItems },
    { key: 'help', label: t('帮助'), items: helpItems }
  ]
})

function onMenuHover(key) {
  if (openMenu.value && openMenu.value !== key) {
    openMenu.value = key
    activeMenuIndex.value = -1
  }
}

function toggleMenu(key) {
  if (openMenu.value === key) {
    closeMenu()
    return
  }
  openMenu.value = key
  activeMenuIndex.value = -1
}

function closeMenu() {
  openMenu.value = null
  activeMenuIndex.value = -1
}

async function selectItem(item) {
  closeMenu()

  if (item.action === 'open-settings') {
    await openSettings()
    return
  }

  if (item.action === 'check-updates') {
    await openUpdateCenter()
    return
  }

  if (item.action === 'plugin-development') {
    router.push(PLUGIN_DEVELOPMENT_HELP_PATH)
    return
  }

  if (item.action) await menuAction(item.action)
}
</script>

<style module lang="scss" src="./style.module.scss"></style>
