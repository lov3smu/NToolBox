<template>
  <AppShell v-if="!standalone">
    <div ref="workspaceRef" class="app-workspace" :class="{ 'is-split': splitVisible }">
      <div class="workspace-pane is-primary">
        <router-view v-slot="{ Component }">
          <Transition name="page" :css="false" @leave="onPageLeave" @enter="onPageEnter">
            <KeepAlive :include="['Chat', 'Terminal']">
              <component :is="Component" :key="route.path" @open-search="searchVisible = true" />
            </KeepAlive>
          </Transition>
        </router-view>
      </div>
      <template v-if="splitVisible">
        <SplitHandle
          orientation="vertical"
          :resizing="splitResizing"
          :label="t('拖动调整分屏宽度')"
          @pointerdown="startSplitResize"
          @keydown="onSplitKeydown"
        />
        <div class="workspace-pane is-secondary" :style="{ width: `${splitPercent}%` }">
          <SplitPane :path="secondaryPath" @close="closeSplit" @swap="swapSplit" />
        </div>
      </template>
    </div>
  </AppShell>
  <router-view v-else @open-search="searchVisible = true" />
  <SearchModal v-if="!standalone" :visible="searchVisible" @close="searchVisible = false" />
  <Toast :visible="toastVisible" :message="toastMessage" :type="toastType" />
  <UpdateDialog />
  <AboutDialog :visible="aboutVisible" @close="aboutVisible = false" />
  <WorkOverviewDialog :visible="workVisible" :output-id="workOutputId" @close="closeWorkOverview" />
  <PluginPanelDialog
    :visible="pluginPanelVisible"
    :panel="pluginPanel"
    :plugin-name="pluginPanelName"
    @close="closePluginPanel"
  />
  <OnboardingDialog
    v-if="!standalone"
    :visible="onboardingVisible"
    @close="onboardingVisible = false"
    @search="searchVisible = true"
  />
  <ImagePreviewDialog />
  <div v-if="fatalError" class="fatal-overlay" role="alertdialog" aria-modal="true">
    <div class="fatal-card">
      <div class="fatal-icon" aria-hidden="true"><AppIcon name="alert-triangle" :size="28" /></div>
      <h2 class="fatal-title">{{ t('界面资源已更新') }}</h2>
      <p class="fatal-text">{{ t('当前窗口仍在加载旧版本资源，重新加载页面即可继续使用。') }}</p>
      <p class="fatal-detail">{{ fatalError.message }}</p>
      <AppButton size="md" @click="reloadWindow">{{ t('重新加载') }}</AppButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AppShell,
  SearchModal,
  SplitHandle,
  SplitPane,
  UpdateDialog,
  AboutDialog,
  WorkOverviewDialog,
  PluginPanelDialog,
  OnboardingDialog,
  ImagePreviewDialog,
  Toast,
  AppIcon,
  AppButton
} from '@/components'
import { getConfig, onConfigChanged, onNavigateTo, onShowAbout } from '@/ipc'
import { openUpdateCenter, usePaneResize, useSplitView, useToast, useWorkOverview, usePluginPanel } from '@/composables'
import { UPDATE_NOTIFICATION_TARGET } from '@shared/notifications'
import { fatalError } from '@/utils/globalErrors'
import {
  syncThemeFromConfig,
  syncThemeStyleFromConfig,
  syncFontSizeFromConfig,
  syncFontFamilyFromConfig,
  syncContentWidthFromConfig,
  syncBackgroundSettingsFromConfig
} from '@/utils/theme'
import { syncBackgroundImage } from '@/utils/background'
import { setLocale, t } from '@/i18n'
import { SETTINGS_PATH, isSplitTool, setRecentToolsLimit } from '@shared/navTools'
import { disabledToolModules, isToolModulePathEnabled } from '@/composables/toolModuleState'
import { DEFAULT_SHORTCUT_ACTIONS } from '@shared/shortcutActions'
import { matchesAccelerator } from '@/utils/shortcut'

const route = useRoute()
const router = useRouter()
const { toastVisible, toastMessage, toastType } = useToast()
const { workVisible, workOutputId, closeWorkOverview } = useWorkOverview()
const { pluginPanelVisible, pluginPanel, pluginPanelName, closePluginPanel } = usePluginPanel()
const searchVisible = ref(false)
const aboutVisible = ref(false)
const onboardingVisible = ref(false)
let onboardingSettled = false
const searchAccelerator = ref(DEFAULT_SHORTCUT_ACTIONS.global_search)
const standalone = computed(() => route.path === SETTINGS_PATH)

const workspaceRef = ref(null)
const { secondaryPath, splitActive, setSecondaryPath, closeSplit } = useSplitView()
const splitVisible = computed(() => splitActive.value && !standalone.value)
const {
  size: splitPercent,
  resizing: splitResizing,
  startResize: startSplitResize,
  onKeydown: onSplitKeydown
} = usePaneResize({
  key: 'appSplitRatio',
  initial: 50,
  min: 30,
  max: 70,
  unit: 'percent',
  direction: 'horizontal',
  container: () => workspaceRef.value
})

watch(
  () => route.path,
  (to, from) => {
    if (!splitActive.value || to !== secondaryPath.value) return
    if (from && from !== to && isSplitTool(from)) setSecondaryPath(from)
    else closeSplit()
  }
)

watch(disabledToolModules, () => {
  if (!isToolModulePathEnabled(route.path)) router.replace('/')
  if (secondaryPath.value && !isToolModulePathEnabled(secondaryPath.value)) closeSplit()
})

function onPageLeave(_el, done) {
  done()
}

function onPageEnter(el, done) {
  if (!el?.classList) {
    done()
    return
  }
  el.classList.add('page-enter-active')
  let finished = false
  const finish = (event) => {
    if (event && event.target !== el) return
    if (finished) return
    finished = true
    clearTimeout(timer)
    el.removeEventListener('animationend', finish)
    el.classList.remove('page-enter-active')
    done()
  }
  const timer = setTimeout(finish, 400)
  el.addEventListener('animationend', finish)
}

function swapSplit() {
  if (!secondaryPath.value) return
  router.push(secondaryPath.value)
}

function reloadWindow() {
  window.location.reload()
}
let removeNavigateListener = null
let removeConfigListener = null
let removeAboutListener = null

async function loadThemeFromConfig() {
  const config = await getConfig()
  syncThemeFromConfig(config?.appearance.theme)
  syncThemeStyleFromConfig(config?.appearance.theme_style)
  syncFontSizeFromConfig(config?.appearance.font_size)
  syncFontFamilyFromConfig(config?.appearance.font_family)
  syncContentWidthFromConfig(config?.appearance.content_width)
  syncBackgroundSettingsFromConfig({
    size: config?.appearance.background_size,
    opacity: config?.appearance.background_opacity,
    blur: config?.appearance.background_blur
  })
  void syncBackgroundImage(config?.appearance.background_image)
  setLocale(config?.appearance.language)
  setRecentToolsLimit(config?.app.recent_tools_limit)
  searchAccelerator.value = config?.app?.shortcuts?.global_search || DEFAULT_SHORTCUT_ACTIONS.global_search
  if (!onboardingSettled) {
    onboardingSettled = true
    onboardingVisible.value = !standalone.value && config?.app?.onboarding_done === false
  }
}

onMounted(async () => {
  removeNavigateListener = onNavigateTo((target) => {
    if (target === UPDATE_NOTIFICATION_TARGET) {
      openUpdateCenter()
      return
    }
    if (typeof target === 'string') {
      router.push(target)
      return
    }
    if (!target?.path) return
    router.push(target.prompt ? { path: target.path, query: { prompt: target.prompt } } : target.path)
  })
  removeConfigListener = onConfigChanged(loadThemeFromConfig)
  removeAboutListener = onShowAbout(() => {
    aboutVisible.value = true
  })
  window.addEventListener('keydown', handleKeydown)
  await loadThemeFromConfig()
})

onUnmounted(() => {
  removeNavigateListener?.()
  removeConfigListener?.()
  removeAboutListener?.()
  window.removeEventListener('keydown', handleKeydown)
})

function handleKeydown(e) {
  if (standalone.value) return
  const target = e.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  ) {
    return
  }
  if (matchesAccelerator(e, searchAccelerator.value)) {
    e.preventDefault()
    searchVisible.value = !searchVisible.value
  }
}
</script>

<style>
.app-workspace {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
  background: var(--app-bg);
}

.workspace-pane {
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.workspace-pane.is-primary {
  flex: 1;
}

.workspace-pane.is-secondary {
  flex: 0 0 auto;
  min-width: 340px;
}

@media (max-width: 1024px) {
  .app-workspace.is-split .workspace-pane.is-secondary,
  .app-workspace.is-split > .split-handle {
    display: none;
  }
}

.page-enter-active {
  animation: page-in var(--motion-base) var(--motion-ease);
}

/* 覆盖 global/elements.css 的 #app > * { position: relative; z-index: 1 } */
#app > .fatal-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--scrim-bg);
}

.fatal-card {
  width: min(420px, 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 24px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  text-align: center;
}

.fatal-icon {
  display: inline-flex;
  color: var(--warning-color);
}

.fatal-title {
  margin: 0;
  font-size: var(--font-size-lg);
  color: var(--text-primary);
}

.fatal-text {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.fatal-detail {
  margin: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  color: var(--text-tertiary);
}

@keyframes page-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}
</style>
