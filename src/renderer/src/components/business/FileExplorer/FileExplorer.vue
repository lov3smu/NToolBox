<template>
  <section
    ref="rootRef"
    class="file-explorer"
    :class="[variant, `size-${size}`, { compact: compactMode, panel: variant === 'panel' }]"
  >
    <div class="fx-header" :class="{ 'panel-header': variant === 'panel' }">
      <div v-if="$slots.title" class="fx-title">
        <slot name="title" />
      </div>
      <div class="fx-toolbar">
        <AppButton
          icon
          size="sm"
          :title="t('返回上一级')"
          :aria-label="t('返回上一级')"
          :disabled="isAtRoot"
          @click="goToParent"
        >
          <AppIcon name="corner-up-left" />
        </AppButton>
        <AppButton
          icon
          size="sm"
          :class="{ active: loading }"
          :title="t('刷新')"
          :aria-label="t('刷新')"
          @click="refresh"
        >
          <AppIcon name="refresh" />
        </AppButton>
        <AppButton
          v-if="operations && root"
          icon
          size="sm"
          :title="t('新建文件夹')"
          :aria-label="t('新建文件夹')"
          @click="openNewFolder"
        >
          <AppIcon name="folder-plus" />
        </AppButton>
        <div v-if="currentPath" class="breadcrumb">
          <span class="breadcrumb-item" @click="navigateToRoot">{{ t('根目录') }}</span>
          <span v-for="(part, index) in pathParts" :key="index" class="breadcrumb-path">
            <span class="breadcrumb-separator">/</span>
            <span class="breadcrumb-item" @click="navigateToPath(index)">{{ part }}</span>
          </span>
        </div>
        <span class="toolbar-sep" />
        <div class="segmented">
          <button
            class="segmented-item"
            :class="{ active: viewMode === 'list' }"
            :title="t('列表视图')"
            :aria-label="t('列表视图')"
            @click="viewMode = 'list'"
          >
            <AppIcon name="align-justify" />
          </button>
          <button
            class="segmented-item"
            :class="{ active: viewMode === 'grid' }"
            :title="t('平铺视图')"
            :aria-label="t('平铺视图')"
            @click="viewMode = 'grid'"
          >
            <AppIcon name="layout-grid" />
          </button>
        </div>
        <AppButton
          icon
          size="sm"
          :class="{ active: compactMode }"
          :title="t('紧凑风格')"
          :aria-label="t('紧凑风格')"
          @click="compactMode = !compactMode"
        >
          <AppIcon name="align-left" />
        </AppButton>
        <span class="toolbar-sep" />
        <AppButton
          icon
          size="sm"
          :class="{ active: sortMenu.show }"
          :title="t('排序：{label}', { label: activeSortLabel })"
          :aria-label="t('排序方式')"
          @click.stop="toggleSortMenu"
        >
          <AppIcon name="sort-descending" />
        </AppButton>
        <div class="file-search">
          <AppIcon name="search" class="search-icon" />
          <AppInput
            v-model="searchQuery"
            class="search-input"
            plain
            type="text"
            :placeholder="t('搜索当前目录')"
            spellcheck="false"
            @input="onSearchInput"
            @keydown.esc="clearSearch"
          />
          <button
            class="search-clear"
            :class="{ 'is-hidden': !searchQuery }"
            :title="t('清除搜索')"
            :tabindex="searchQuery ? 0 : -1"
            @click="clearSearch"
          >
            <AppIcon name="close" />
          </button>
        </div>
      </div>
    </div>

    <div class="fx-body" :class="{ 'panel-body': variant === 'panel' }">
      <div v-if="isSearchMode" class="search-summary">
        {{ t('找到 {count} 个匹配项', { count: searchResults.length })
        }}{{ searchTruncated ? t('（结果过多，仅显示前 500 项）') : '' }}
      </div>

      <div ref="scrollRef" class="fx-scroll" @scroll.passive="onScroll">
        <EmptyState
          v-if="!root || isDirectoryNotExist"
          icon="folder-minus"
          :title="root ? t('目录不存在') : t('文件目录未设置')"
          :description="
            root
              ? rootScope === 'file-manager'
                ? t('当前文件管理目录不存在，请重新选择或恢复该目录。')
                : t('当前脚本根目录不存在，请重新选择或恢复该目录。')
              : unsetDescriptionText
          "
        >
          <template #actions>
            <AppButton
              v-if="(!root || isDirectoryNotExist) && rootScope !== 'file-manager'"
              size="sm"
              @click="goToSettings"
            >
              {{ t('前往设置') }}
            </AppButton>
          </template>
        </EmptyState>

        <div v-else-if="loading" class="fx-message">{{ t('加载中...') }}</div>

        <div v-else-if="error" class="fx-message is-error">{{ error }}</div>

        <div v-else-if="isSearchMode && searching" class="fx-message">{{ t('搜索中...') }}</div>

        <div v-else-if="isSearchMode && searchError" class="fx-message is-error">{{ searchError }}</div>

        <EmptyState
          v-else-if="isSearchMode && searchResults.length === 0"
          icon="search"
          :title="t('没有匹配的文件或文件夹')"
          :description="t('试试更换关键词，或切换到其他目录搜索。')"
        />

        <EmptyState
          v-else-if="!isSearchMode && directories.length === 0 && files.length === 0"
          icon="folder"
          :title="emptyTitleText"
          :description="emptyDescriptionText"
        />

        <div
          v-else
          :class="['file-list', viewMode, { compact: compactMode, virtualized: isVirtualized }]"
          :data-total-items="displayedItems.length"
        >
          <div class="virtual-space" :style="virtualSpaceStyle">
            <div class="virtual-window" :class="viewMode" :style="virtualWindowStyle">
              <div
                v-for="item in visibleItems"
                :key="item.path"
                :class="['file-item', item.isDirectory ? 'directory' : 'file']"
                role="button"
                tabindex="0"
                :draggable="imageDrag && isImagePath(item.path)"
                @click="handleItemClick(item)"
                @keydown.enter.prevent="handleItemClick(item)"
                @keydown.space.prevent="handleItemClick(item)"
                @contextmenu.prevent="showContextMenu($event, item)"
                @dragstart="onItemDragStart($event, item)"
                @dragend="endResourceDrag"
              >
                <AppIcon v-if="item.isDirectory" name="folder" :stroke-width="1.8" class="item-icon" />
                <AppIcon v-else name="file" :stroke-width="1.8" class="item-icon" />
                <div class="item-main">
                  <span class="item-name" :title="item.name">{{ item.name }}</span>
                  <span v-if="isSearchMode && parentPathOf(item.relativePath)" class="item-sub">{{
                    parentPathOf(item.relativePath)
                  }}</span>
                </div>
                <div v-if="viewMode === 'list'" class="item-meta">
                  <span class="item-size">{{ formatItemSize(item.size) }}</span>
                  <span class="item-time">{{ formatDateTime(item.created) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="sortMenu.show"
      v-clamp-viewport
      class="context-menu sort-menu"
      :style="{ top: sortMenu.y + 'px', left: sortMenu.x + 'px' }"
      @click.stop
    >
      <div
        v-for="option in SORT_OPTIONS"
        :key="option.label"
        class="context-menu-item sort-menu-item"
        :class="{ active: isActiveSort(option) }"
        @click="selectSort(option)"
      >
        <span>{{ t(option.label) }}</span>
        <AppIcon v-if="isActiveSort(option)" name="check" class="sort-check" />
      </div>
    </div>

    <div
      v-if="contextMenu.show"
      v-clamp-viewport
      class="context-menu"
      :style="{ top: contextMenu.y + 'px', left: contextMenu.x + 'px' }"
    >
      <div class="context-menu-item" @click="openItem">{{ t('打开') }}</div>
      <div v-if="!contextMenu.item?.isDirectory" class="context-menu-item" @click="openContainingDirectory">
        {{ t('打开当前文件目录') }}
      </div>
      <div class="context-menu-separator" />
      <div v-if="contextMenu.item?.isDirectory" class="context-menu-item" @click="copyDirectoryName">
        {{ t('复制目录名称') }}
      </div>
      <div v-if="contextMenu.item?.isDirectory" class="context-menu-item" @click="copyDirectoryFiles">
        {{ t('复制所有文件路径') }}
      </div>
      <div v-if="contextMenu.item?.isDirectory" class="context-menu-item" @click="copyAllFilesPath">
        {{ t('复制所有文件路径（含子目录）') }}
      </div>
      <div v-if="!contextMenu.item?.isDirectory" class="context-menu-item" @click="copyFilePath">
        {{ t('复制文件路径') }}
      </div>
      <template v-if="operations">
        <div class="context-menu-separator" />
        <div class="context-menu-item" @click="openRename(contextMenu.item)">{{ t('重命名') }}</div>
        <div class="context-menu-item" @click="moveContextItem">{{ t('移动到…') }}</div>
        <div class="context-menu-item" @click="askDeleteContextItem">{{ t('删除') }}</div>
      </template>
      <div v-if="canSendContextItem" class="context-menu-item" @click="sendContextItem">{{ t('发送到…') }}</div>
      <div class="context-menu-separator" />
      <div class="context-menu-item" @click="showProperties">{{ t('属性') }}</div>
    </div>

    <FilePropertiesDialog
      :visible="properties.show"
      :info="properties.info"
      :x="properties.x"
      :y="properties.y"
      @close="closeProperties"
    />
    <MessageDialog
      :visible="promptState.visible"
      type="info"
      prompt
      :title="promptState.title"
      :message="promptState.message"
      :input-value="promptState.value"
      :placeholder="promptState.placeholder"
      @update:input-value="promptState.value = $event"
      @confirm="confirmPrompt"
      @cancel="promptState.visible = false"
      @close="promptState.visible = false"
    />
    <MessageDialog
      :visible="deleteState.visible"
      type="confirm"
      :title="t('删除文件或文件夹')"
      :message="
        t('确定删除「{p0}」吗？文件夹会连同内部内容一起删除，此操作无法撤销。', { p0: deleteState.target?.name || '' })
      "
      @confirm="confirmDelete"
      @cancel="deleteState = { visible: false, target: null }"
      @close="deleteState = { visible: false, target: null }"
    />
    <SendToMenu
      :visible="sendMenu.show"
      :x="sendMenu.x"
      :y="sendMenu.y"
      :resource="sendResource"
      @close="sendMenu.show = false"
      @sent="onSendDone"
    />
  </section>
</template>

<script setup lang="ts">
import type { FileExplorerProps } from './types'
import { endResourceDrag } from '@/composables'
import { t } from '@/i18n'
import { formatDateTime } from '@shared/format'
import { isImagePath } from '@shared/sendTo'
import FilePropertiesDialog from './components/FilePropertiesDialog/FilePropertiesDialog.vue'
import SendToMenu from '@/components/business/SendToMenu/SendToMenu.vue'
import MessageDialog from '@/components/base/MessageDialog/MessageDialog.vue'
import { ref } from 'vue'
import { useToast } from '@/composables'
import { createDirectory, deleteEntry, moveEntry, renameEntry, selectDirectory } from '@/ipc'

import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'
import EmptyState from '@/components/base/EmptyState/EmptyState.vue'

import { useFileExplorer } from './useFileExplorer'
import { useExplorerVirtual } from './useExplorerVirtual'

const props = withDefaults(defineProps<FileExplorerProps>(), {
  rootPath: '',
  variant: 'panel',
  size: 'md',
  imageDrag: false,
  openFileOnClick: true,
  emptyTitle: '',
  emptyDescription: '',
  unsetDescription: '',
  operations: false,
  rootScope: 'sql'
})

const {
  root,
  emptyTitleText,
  emptyDescriptionText,
  unsetDescriptionText,
  currentPath,
  directories,
  files,
  loading,
  error,
  viewMode,
  searchQuery,
  searchResults,
  searching,
  searchError,
  searchTruncated,
  isSearchMode,
  SORT_OPTIONS,
  activeSortLabel,
  pathParts,
  displayedItems,
  isAtRoot,
  isDirectoryNotExist,
  isActiveSort,
  navigateToRoot,
  navigateToPath,
  goToSettings,
  handleItemClick,
  goToParent,
  refresh,
  formatItemSize,
  parentPathOf,
  clearSearch,
  onSearchInput,
  contextMenu,
  properties,
  sendMenu,
  sendResource,
  canSendContextItem,
  showContextMenu,
  hideContextMenu,
  sendContextItem,
  onSendDone,
  openItem,
  openContainingDirectory,
  copyFilePath,
  copyDirectoryName,
  copyDirectoryFiles,
  copyAllFilesPath,
  showProperties,
  closeProperties,
  sortMenu,
  compactMode,
  toggleSortMenu,
  selectSort,
  onItemDragStart
} = useFileExplorer(props)

const rootRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
const { isVirtualized, visibleItems, virtualSpaceStyle, virtualWindowStyle, onScroll } = useExplorerVirtual({
  scrollRef,
  rootRef,
  items: () => displayedItems.value,
  viewMode: () => viewMode.value,
  compactMode: () => compactMode.value,
  isSearchMode: () => isSearchMode.value,
  size: () => props.size
})

const { showSuccess, showError } = useToast()
const promptState = ref({
  visible: false,
  mode: '',
  target: null,
  title: '',
  message: '',
  value: '',
  placeholder: ''
})
const deleteState = ref({ visible: false, target: null })

function openNewFolder() {
  if (!props.operations || !root.value) return
  promptState.value = {
    visible: true,
    mode: 'create',
    target: null,
    title: t('新建文件夹'),
    message: t('在当前目录创建文件夹'),
    value: '',
    placeholder: t('文件夹名称')
  }
}

function openRename(item) {
  if (!item || !props.operations) return
  hideContextMenu()
  promptState.value = {
    visible: true,
    mode: 'rename',
    target: item,
    title: t('重命名'),
    message: t('修改「{p0}」的名称', { p0: item.name }),
    value: item.name,
    placeholder: t('新名称')
  }
}

async function confirmPrompt() {
  const state = promptState.value
  const value = state.value.trim()
  if (!value) return
  promptState.value = { ...state, visible: false }
  const result =
    state.mode === 'create'
      ? await createDirectory(currentPath.value, value)
      : await renameEntry(state.target?.path || '', value)
  if (result?.success) {
    showSuccess(state.mode === 'create' ? t('已创建文件夹') : t('已重命名'))
    refresh()
  } else {
    showError(result?.error || t('操作失败'))
  }
}

function askDeleteContextItem() {
  const item = contextMenu.value.item
  if (!item) return
  hideContextMenu()
  deleteState.value = { visible: true, target: item }
}

async function confirmDelete() {
  const target = deleteState.value.target
  deleteState.value = { visible: false, target: null }
  if (!target) return
  const result = await deleteEntry(target.path)
  if (result?.success) {
    showSuccess(t('已删除「{p0}」', { p0: target.name }))
    refresh()
  } else {
    showError(result?.error || t('操作失败'))
  }
}

async function moveContextItem() {
  const item = contextMenu.value.item
  if (!item) return
  hideContextMenu()
  const targetDirectory = await selectDirectory()
  if (!targetDirectory) return
  const result = await moveEntry(item.path, targetDirectory)
  if (result?.success) {
    showSuccess(t('已移动到 {path}', { path: targetDirectory }))
    refresh()
  } else {
    showError(result?.error || t('操作失败'))
  }
}

defineExpose({ refresh })
</script>

<style scoped lang="scss" src="./styles/file-explorer.scss"></style>
