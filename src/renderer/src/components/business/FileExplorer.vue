<template>
  <section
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

      <div class="fx-scroll">
        <EmptyState
          v-if="!root || isDirectoryNotExist"
          icon="folder-minus"
          :title="t('文件目录未设置')"
          :description="unsetDescriptionText"
        >
          <template #actions>
            <AppButton v-if="!root" size="sm" @click="goToSettings">{{ t('前往设置') }}</AppButton>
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

        <div v-else :class="['file-list', viewMode, { compact: compactMode }]">
          <div
            v-for="item in displayedItems"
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
              <span class="item-name">{{ item.name }}</span>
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
import { endResourceDrag } from '@/composables'
import { t } from '@/i18n'
import { formatDateTime } from '@shared/format'
import { isImagePath } from '@shared/sendTo'
import FilePropertiesDialog from '@/components/business/FilePropertiesDialog.vue'
import SendToMenu from '@/components/business/SendToMenu.vue'

import AppIcon from '@/components/base/AppIcon.vue'
import AppButton from '@/components/base/AppButton.vue'
import AppInput from '@/components/base/AppInput.vue'
import EmptyState from '@/components/base/EmptyState.vue'

import { useFileExplorer } from './file-explorer/useFileExplorer'

const props = defineProps({
  rootPath: { type: String, default: '' },
  variant: { type: String, default: 'panel' },
  size: { type: String, default: 'md' },
  imageDrag: { type: Boolean, default: false },
  openFileOnClick: { type: Boolean, default: true },
  emptyTitle: { type: String, default: '' },
  emptyDescription: { type: String, default: '' },
  unsetDescription: { type: String, default: '' }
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

defineExpose({ refresh })
</script>

<style scoped lang="scss" src="./file-explorer/styles/file-explorer.scss"></style>
