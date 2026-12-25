<template>
  <PageLayout tool-path="/terminal" page-class="terminal-page">
    <template #actions>
      <div class="terminal-toolbar">
        <div class="shell-picker">
          <span class="shell-label">{{ t('Shell') }}</span>
          <AppSelect
            :model-value="settings.shell"
            :options="shellOptions"
            size="sm"
            class="shell-select"
            @update:model-value="updateSettings({ shell: $event })"
          />
        </div>
        <div class="toolbar-spacer" />
        <AppButton icon size="sm" :title="t('清屏')" :disabled="!activeTab" @click="clearActive()">
          <AppIcon name="eraser" />
        </AppButton>
        <AppButton icon size="sm" :title="t('终端设置')" @click="settingsOpen = !settingsOpen">
          <AppIcon name="settings" />
        </AppButton>
        <AppButton size="sm" variant="primary" @click="createTab()">
          <AppIcon name="plus" />
          <span>{{ t('新建终端') }}</span>
        </AppButton>
      </div>
    </template>

    <div class="terminal-layout">
      <div class="terminal-tabs" role="tablist">
        <div
          v-for="tab in tabs"
          :key="tab.id"
          class="terminal-tab"
          :class="{ active: tab.id === activeId, exited: tab.status === 'exited' || tab.status === 'error' }"
          role="tab"
          :data-tab-id="tab.id"
          :tabindex="tab.id === activeId ? 0 : -1"
          :aria-selected="tab.id === activeId"
          @click="activateTab(tab.id)"
          @keydown="onTabKeydown($event, tab)"
        >
          <AppIcon name="terminal" class="tab-icon" />
          <span class="tab-title" :title="tab.title">{{ tab.title }}</span>
          <span class="tab-status" :class="tab.status" />
          <button type="button" class="tab-close" :title="t('关闭终端')" @click.stop="closeTab(tab.id)">
            <AppIcon name="close" />
          </button>
        </div>
        <button type="button" class="tab-new" :title="t('新建终端')" @click="createTab()">
          <AppIcon name="plus" />
        </button>
      </div>

      <div class="terminal-stage">
        <div
          v-for="tab in tabs"
          :key="tab.id"
          :ref="(el) => attachContainer(tab.id, el)"
          class="terminal-pane"
          :class="{ active: tab.id === activeId }"
        >
          <div v-if="tab.status === 'exited' || tab.status === 'error'" class="pane-exit-overlay">
            <p>
              {{
                tab.status === 'error'
                  ? tab.error || t('终端创建失败')
                  : t('进程已退出（代码 {code}）', { code: tab.exitCode ?? '—' })
              }}
            </p>
            <div class="pane-exit-actions">
              <AppButton size="sm" variant="primary" @click="restartTab(tab.id)">{{ t('重新启动') }}</AppButton>
              <AppButton size="sm" variant="secondary" @click="closeTab(tab.id)">{{ t('关闭') }}</AppButton>
            </div>
          </div>
        </div>
        <div v-if="!tabs.length" class="terminal-empty">
          <AppIcon name="terminal" class="placeholder-icon" />
          <h4>{{ t('没有打开的终端') }}</h4>
          <AppButton size="sm" variant="primary" @click="createTab()">{{ t('新建终端') }}</AppButton>
        </div>
      </div>

      <div v-if="settingsOpen" class="terminal-settings">
        <header class="settings-header">
          <h4>{{ t('终端设置') }}</h4>
          <AppButton icon size="xs" :title="t('关闭')" @click="settingsOpen = false">
            <AppIcon name="close" />
          </AppButton>
        </header>
        <div class="settings-body">
          <div class="settings-field">
            <span class="settings-label">{{ t('字体大小') }}</span>
            <AppSelect
              :model-value="String(settings.font_size)"
              :options="fontSizeOptions"
              size="sm"
              @update:model-value="updateSettings({ font_size: Number($event) })"
            />
          </div>
          <div class="settings-field">
            <span class="settings-label">{{ t('滚动缓冲行数') }}</span>
            <AppSelect
              :model-value="String(settings.scrollback)"
              :options="scrollbackOptions"
              size="sm"
              @update:model-value="updateSettings({ scrollback: Number($event) })"
            />
          </div>
          <div class="settings-field">
            <span class="settings-label">{{ t('终端配色') }}</span>
            <AppSelect
              :model-value="settings.theme_mode"
              :options="themeModeOptions"
              size="sm"
              @update:model-value="updateSettings({ theme_mode: $event })"
            />
          </div>
          <template v-if="settings.theme_mode === 'custom'">
            <div class="settings-field">
              <span class="settings-label">{{ t('背景色') }}</span>
              <div class="settings-color">
                <em class="color-value">{{ settings.background || t('默认') }}</em>
                <AppColorPicker
                  :model-value="settings.background"
                  mode="full"
                  size="sm"
                  :title="t('背景色')"
                  @update:model-value="updateSettings({ background: $event })"
                />
              </div>
            </div>
            <div class="settings-presets">
              <button
                v-for="color in backgroundPresets"
                :key="color"
                type="button"
                class="settings-preset"
                :class="{ active: color === settings.background }"
                :style="{ '--preset-color': color }"
                :title="color"
                :aria-label="color"
                @click="updateSettings({ background: color })"
              />
            </div>
            <p class="settings-hint">{{ t('自定义背景会自动匹配可读的前景与调色板') }}</p>
          </template>
          <label class="settings-switch">
            <AppSwitch v-model="settings.cursor_blink" @update:model-value="updateSettings({ cursor_blink: $event })" />
            <span>{{ t('光标闪烁') }}</span>
          </label>
          <label class="settings-switch">
            <AppSwitch
              v-model="settings.copy_on_select"
              @update:model-value="updateSettings({ copy_on_select: $event })"
            />
            <span>{{ t('选中即复制') }}</span>
          </label>
          <p class="settings-hint">{{ t('设置将应用到所有终端并保存') }}</p>
          <p class="settings-hint">{{ t('快捷键：Ctrl+Shift+C 复制，Ctrl+Shift+V 粘贴，右键粘贴') }}</p>
        </div>
      </div>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'Terminal' })
import { t } from '@/i18n'
import { nextTick } from 'vue'
import { PageLayout, AppButton, AppColorPicker, AppIcon, AppSelect, AppSwitch } from '@/components'
import { useTerminal } from './useTerminal'
import '@xterm/xterm/css/xterm.css'
import './styles/terminal.css'

const {
  tabs,
  activeId,
  activeTab,
  settings,
  settingsOpen,
  shellOptions,
  fontSizeOptions,
  scrollbackOptions,
  themeModeOptions,
  backgroundPresets,
  attachContainer,
  createTab,
  activateTab,
  closeTab,
  restartTab,
  clearActive,
  updateSettings
} = useTerminal()

function onTabKeydown(event: KeyboardEvent, tab) {
  const current = event.currentTarget as HTMLElement | null
  if (!current || event.target !== current) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    activateTab(tab.id)
    return
  }
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const tabElements = Array.from(current.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') || [])
  const index = tabElements.indexOf(current)
  if (index < 0) return
  let nextIndex = index
  if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabElements.length) % tabElements.length
  else if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabElements.length
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = tabElements.length - 1
  const nextTab = tabElements[nextIndex]
  if (!nextTab) return
  const nextId = nextTab.getAttribute('data-tab-id')
  if (nextId) activateTab(nextId, { focusTerminal: false })
  nextTick(() => nextTab.focus())
}
</script>
