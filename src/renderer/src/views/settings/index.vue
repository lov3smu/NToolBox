<template>
  <div
    ref="settingsRootRef"
    class="settings-layout"
    :class="{ 'menu-collapsed': menuCollapsed, 'is-resizing': settingsSidebarResizing }"
    :style="menuCollapsed ? null : { '--settings-sidebar-width': `${settingsSidebarWidth}px` }"
  >
    <header class="settings-topbar" :class="{ 'platform-darwin': isMac }">
      <div class="settings-nav">
        <button
          type="button"
          class="settings-nav-tool"
          :title="menuCollapsed ? t('展开菜单') : t('收起菜单')"
          :aria-label="menuCollapsed ? t('展开菜单') : t('收起菜单')"
          @click="menuCollapsed = !menuCollapsed"
        >
          <AppIcon name="panel-left" class="settings-nav-collapse-icon" :class="{ collapsed: menuCollapsed }" />
        </button>
        <button
          type="button"
          class="settings-nav-tool"
          :title="t('返回上一页')"
          :aria-label="t('返回上一页')"
          :disabled="!canGoBackTab"
          @click="goBackTab"
        >
          <AppIcon name="arrow-left" />
        </button>
        <button
          type="button"
          class="settings-nav-tool"
          :title="t('前进下一页')"
          :aria-label="t('前进下一页')"
          :disabled="!canGoForwardTab"
          @click="goForwardTab"
        >
          <AppIcon name="arrow-right" />
        </button>
      </div>
      <WindowControls v-if="!isMac" @minimize="minimizeWindow" @maximize="toggleMaximizeWindow" @close="closeWindow" />
    </header>

    <div class="settings-body">
      <aside class="settings-sidebar">
        <button
          type="button"
          class="settings-menu-item settings-return"
          :title="t('返回应用')"
          :aria-label="t('返回应用')"
          @click="leaveSettings"
        >
          <span class="menu-icon">
            <AppIcon name="home" />
          </span>
          <span class="menu-text">{{ t('返回应用') }}</span>
        </button>
        <div class="settings-menu-divider" />
        <div v-if="!menuCollapsed" class="settings-menu-search">
          <AppIcon name="search" class="settings-menu-search-icon" />
          <AppInput
            v-model="tabQuery"
            plain
            type="text"
            class="settings-menu-search-input"
            :placeholder="t('搜索设置项')"
            :aria-label="t('搜索设置项')"
            spellcheck="false"
          />
        </div>
        <button
          v-for="item in filteredMenuItems"
          :key="item.id"
          type="button"
          :class="['settings-menu-item', { active: activeTab === item.id }]"
          :title="t(item.text)"
          :aria-label="t(item.text)"
          :aria-current="activeTab === item.id ? 'page' : undefined"
          @click="selectTab(item.id)"
        >
          <span class="menu-icon">
            <AppIcon v-if="item.id === 'general'" name="sliders" />
            <AppIcon v-else-if="item.id === 'api'" name="key" />
            <AppIcon v-else-if="item.id === 'database-client'" name="database" />
            <AppIcon v-else-if="item.id === 'sql-generator'" name="file-text" />
            <AppIcon v-else-if="item.id === 'image-hosting'" name="image" />
            <AppIcon v-else-if="item.id === 'shortcuts'" name="keyboard" />
            <AppIcon v-else-if="item.id === 'assistant'" name="bot" />
            <AppIcon v-else-if="item.id === 'network'" name="globe" />
            <AppIcon v-else-if="item.id === 'extensions'" name="puzzle" />
            <AppIcon v-else-if="item.id === 'modules'" name="layers" />
            <AppIcon v-else-if="item.id === 'storage'" name="archive" />
            <AppIcon v-else-if="item.id === 'appearance'" name="sun" />
            <AppIcon v-else name="info" />
          </span>
          <span class="menu-text">{{ t(item.text) }}</span>
        </button>
        <p v-if="!filteredMenuItems.length" class="settings-menu-empty">{{ t('没有匹配的设置项') }}</p>
      </aside>
      <SplitHandle
        v-if="!menuCollapsed"
        orientation="vertical"
        :resizing="settingsSidebarResizing"
        :label="t('拖动调整设置菜单宽度')"
        @pointerdown="startSettingsSidebarResize"
        @keydown="onSettingsSidebarKeydown"
      />

      <div class="settings-main">
        <div ref="settingsContentRef" class="settings-content" @focusout="onSettingsFocusOut">
          <div v-if="activeTab !== 'extensions'" class="settings-page-head">
            <div class="settings-page-title">
              <h2>{{ activeMeta.title }}</h2>
              <p>{{ t(activeMeta.description) }}</p>
            </div>
          </div>

          <div v-show="activeTab === 'general'" class="settings-tab" data-settings-tab="general">
            <GeneralPanel />
          </div>

          <div v-show="activeTab === 'appearance'" class="settings-tab" data-settings-tab="appearance">
            <AppearancePanel />
          </div>

          <div v-show="activeTab === 'api'" class="settings-tab api-settings" data-settings-tab="api">
            <ModelsPanel />
          </div>

          <div v-show="activeTab === 'assistant'" class="settings-tab" data-settings-tab="assistant">
            <AssistantPanel />
          </div>

          <div v-show="activeTab === 'database-client'" class="settings-tab" data-settings-tab="database-client">
            <DatabasePanel />
          </div>

          <div v-show="activeTab === 'sql-generator'" class="settings-tab" data-settings-tab="sql-generator">
            <SqlGeneratorPanel />
          </div>

          <div v-show="activeTab === 'image-hosting'" class="settings-tab" data-settings-tab="image-hosting">
            <ImageHostSettingsPanel />
          </div>

          <div v-show="activeTab === 'network'" class="settings-tab" data-settings-tab="network">
            <NetworkPanel />
          </div>

          <div v-show="activeTab === 'shortcuts'" class="settings-tab" data-settings-tab="shortcuts">
            <ShortcutsPanel />
          </div>

          <div v-if="activeTab === 'extensions'" class="settings-tab extensions-tab" data-settings-tab="extensions">
            <ExtensionsManager />
          </div>

          <div v-show="activeTab === 'modules'" class="settings-tab" data-settings-tab="modules">
            <ModulesPanel />
          </div>

          <div v-show="activeTab === 'storage'" class="settings-tab" data-settings-tab="storage">
            <StoragePanel />
          </div>

          <div v-show="activeTab === 'about'" class="settings-tab" data-settings-tab="about">
            <AboutPanel />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'Settings' })
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { WindowControls, SplitHandle, AppIcon, AppInput } from '@/components'
import ExtensionsManager from './components/ExtensionsManager/ExtensionsManager.vue'
import { t } from '@/i18n'
import { createSettingsState } from './settingsState'
import { SETTINGS_CONTEXT } from './settingsContext'
import GeneralPanel from './panels/GeneralPanel.vue'
import AppearancePanel from './panels/AppearancePanel.vue'
import ModelsPanel from './panels/ModelsPanel.vue'
import AssistantPanel from './panels/AssistantPanel.vue'
import DatabasePanel from './panels/DatabasePanel.vue'
import SqlGeneratorPanel from './panels/SqlGeneratorPanel.vue'
import ImageHostSettingsPanel from './components/ImageHostSettingsPanel/ImageHostSettingsPanel.vue'
import NetworkPanel from './panels/NetworkPanel.vue'
import ShortcutsPanel from './panels/ShortcutsPanel.vue'
import StoragePanel from './panels/StoragePanel.vue'
import ModulesPanel from './panels/ModulesPanel.vue'
import AboutPanel from './panels/AboutPanel.vue'

const route = useRoute()
const router = useRouter()
const state = createSettingsState({ route, router })
provide(SETTINGS_CONTEXT, state)
const {
  activeMeta,
  activeTab,
  canGoBackTab,
  canGoForwardTab,
  closeWindow,
  goBackTab,
  goForwardTab,
  isMac,
  leaveSettings,
  menuCollapsed,
  menuItems,
  minimizeWindow,
  onSettingsFocusOut,
  onSettingsSidebarKeydown,
  selectTab,
  settingsContentRef,
  settingsSidebarResizing,
  settingsSidebarWidth,
  startSettingsSidebarResize,
  toggleMaximizeWindow
} = state

const tabQuery = ref(typeof route.query.q === 'string' ? route.query.q : '')
const filteredMenuItems = computed(() => {
  const query = tabQuery.value.trim().toLowerCase()
  if (!query) return menuItems
  return menuItems.filter((item) => {
    const haystack = [item.text, item.keywords, item.id].join(' ').toLowerCase()
    return haystack.includes(query)
  })
})

const settingsRootRef = ref(null)
const SEARCH_HIT_CLASS = 'is-search-hit'
const SEARCH_HIT_DURATION = 1800
let searchHitRow = null
let searchHitTimer = null
let locateToken = 0

function normalizeSearchText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function findSettingRow(root, needle) {
  if (!root || !needle) return null
  for (const tab of root.querySelectorAll('.settings-tab[data-settings-tab]')) {
    for (const row of tab.querySelectorAll('.setting-row')) {
      if (row.closest('.settings-tab') !== tab) continue
      if (normalizeSearchText(row.textContent).includes(needle)) return { tab: tab.dataset.settingsTab, row }
    }
  }
  return null
}

function clearSearchHit() {
  if (searchHitTimer) {
    clearTimeout(searchHitTimer)
    searchHitTimer = null
  }
  if (searchHitRow?.isConnected) searchHitRow.classList.remove(SEARCH_HIT_CLASS)
  searchHitRow = null
}

async function locateSettingsRow(rawQuery, { clearQuery = true } = {}) {
  const needle = normalizeSearchText(rawQuery)
  if (!needle) return
  const token = ++locateToken
  clearSearchHit()
  const reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await nextTick()
    if (token !== locateToken) return
    const hit = findSettingRow(settingsRootRef.value, needle)
    if (hit) {
      if (hit.tab !== activeTab.value) selectTab(hit.tab)
      if (clearQuery && !filteredMenuItems.value.length) tabQuery.value = ''
      await nextTick()
      if (token !== locateToken) return
      window.requestAnimationFrame(() => {
        if (token !== locateToken || !hit.row.isConnected) return
        hit.row.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' })
        hit.row.classList.add(SEARCH_HIT_CLASS)
        searchHitRow = hit.row
        searchHitTimer = setTimeout(clearSearchHit, SEARCH_HIT_DURATION)
      })
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 120))
  }
}

let tabSearchTimer = null
let tabQueryFromRoute = false
watch(tabQuery, (value) => {
  if (tabQueryFromRoute) return
  clearTimeout(tabSearchTimer)
  const query = value.trim()
  if (!query) {
    clearSearchHit()
    return
  }
  tabSearchTimer = setTimeout(() => {
    tabSearchTimer = null
    void locateSettingsRow(query, { clearQuery: false })
  }, 220)
})

watch(
  () => route.query.q,
  (value) => {
    const query = typeof value === 'string' ? value : ''
    if (query) {
      tabQueryFromRoute = true
      tabQuery.value = query
      nextTick(() => {
        tabQueryFromRoute = false
      })
    }
    void locateSettingsRow(query)
  }
)

onMounted(() => {
  void locateSettingsRow(typeof route.query.q === 'string' ? route.query.q : '')
})

onBeforeUnmount(() => {
  locateToken += 1
  clearTimeout(tabSearchTimer)
  clearSearchHit()
})
</script>

<style src="./styles/settings.css"></style>
