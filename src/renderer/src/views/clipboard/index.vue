<template>
  <PageLayout tool-path="/clipboard">
    <template #actions>
      <AppButton size="sm" @click="togglePause">
        <AppIcon :name="paused ? 'play' : 'pause'" />
        {{ paused ? t('恢复记录') : t('暂停记录') }}
      </AppButton>
      <AppButton v-if="entries.length > 0" size="sm" @click="toggleSelecting">
        <AppIcon name="check" />
        {{ selecting ? t('完成选择') : t('选择') }}
      </AppButton>
      <AppButton variant="danger" size="sm" :disabled="entries.length === 0" @click="clearVisible = true">
        <AppIcon name="trash" />
        {{ t('清空历史') }}
      </AppButton>
    </template>

    <div class="page-body clipboard-page">
      <div v-if="paused" class="clipboard-banner">
        <AppIcon name="info" />
        {{ t('剪贴板记录已暂停，恢复后才会记录新的复制内容。') }}
      </div>

      <div class="clipboard-toolbar">
        <AppInput
          v-model="query"
          class="clipboard-search"
          prefix-icon="search"
          clearable
          type="text"
          :placeholder="t('搜索剪贴板内容')"
          spellcheck="false"
        />

        <div class="segmented clipboard-filter">
          <button
            v-for="item in filters"
            :key="item.id"
            type="button"
            class="segmented-item"
            :class="{ active: filter === item.id }"
            @click="filter = item.id"
          >
            {{ t(item.label) }}
            <span class="filter-count">{{ countFor(item.id) }}</span>
          </button>
        </div>

        <span class="clipboard-summary">{{ t('共 {count} 条', { count: entries.length }) }}</span>
      </div>

      <div v-if="selecting" class="clipboard-bulk">
        <AppCheckbox
          :model-value="allVisibleSelected"
          :indeterminate="selectedIds.length > 0 && !allVisibleSelected"
          @update:model-value="toggleSelectAll"
        >
          {{ t('全选') }}
        </AppCheckbox>
        <span class="clipboard-bulk-scope">
          {{ t('作用于当前筛选结果的全部 {count} 条，包括未显示的记录', { count: visibleEntries.length }) }}
        </span>
        <span class="clipboard-bulk-count">{{ t('已选 {count} 项', { count: selectedIds.length }) }}</span>
        <span class="clipboard-bulk-spacer" />
        <AppButton size="sm" :disabled="!selectedUnpinnedIds.length" @click="bulkTogglePin(true)">
          <AppIcon name="pin" />
          {{ t('批量置顶') }}
        </AppButton>
        <AppButton size="sm" :disabled="!selectedPinnedIds.length" @click="bulkTogglePin(false)">
          {{ t('批量取消置顶') }}
        </AppButton>
        <AppButton variant="danger" size="sm" :disabled="!selectedIds.length" @click="bulkDeleteVisible = true">
          <AppIcon name="trash" />
          {{ t('批量删除') }}
        </AppButton>
      </div>

      <section class="clipboard-snippets">
        <div class="snippet-head">
          <span class="snippet-title">{{ t('片段') }}</span>
          <span class="snippet-count">{{ snippets.length }}/{{ SNIPPET_LIMITS.max }}</span>
          <span class="snippet-hint">{{ t('固定常用文本，点击复制，或发送到任意工具') }}</span>
          <span class="snippet-spacer" />
          <AppButton type="button" size="sm" @click="openSnippetEditor(null)">
            <AppIcon name="plus" />
            {{ t('新建片段') }}
          </AppButton>
        </div>

        <div v-if="editorVisible" class="snippet-editor">
          <div class="snippet-editor-row">
            <AppInput
              v-model="editorName"
              class="snippet-editor-name"
              :placeholder="t('片段名称（默认取首行）')"
              spellcheck="false"
            />
            <span class="snippet-spacer" />
            <AppButton type="button" size="sm" @click="closeSnippetEditor">{{ t('取消') }}</AppButton>
            <AppButton type="button" variant="primary" size="sm" :disabled="!editorText.trim()" @click="saveSnippet">
              {{ editingId ? t('保存修改') : t('保存片段') }}
            </AppButton>
          </div>
          <AppTextarea
            v-model="editorText"
            class="snippet-editor-text"
            :placeholder="t('片段内容')"
            spellcheck="false"
          />
        </div>

        <div v-if="visibleSnippets.length" class="snippet-list">
          <article
            v-for="snippet in visibleSnippets"
            :key="snippet.id"
            class="snippet-card"
            role="button"
            tabindex="0"
            :title="t('点击复制片段内容')"
            @click="copySnippet(snippet)"
            @keydown.enter.prevent="copySnippet(snippet)"
          >
            <div class="snippet-card-body">
              <span class="snippet-name">{{ snippet.name }}</span>
              <span class="snippet-text">{{ previewText(snippet.text) }}</span>
            </div>
            <div class="snippet-actions" @click.stop>
              <button type="button" :title="t('复制')" :aria-label="t('复制')" @click="copySnippet(snippet)">
                <AppIcon name="copy" />
              </button>
              <button
                type="button"
                :title="t('发送到…')"
                :aria-label="t('发送到…')"
                @click="openSendMenu($event, snippetResource(snippet))"
              >
                <AppIcon name="shuffle" />
              </button>
              <button type="button" :title="t('编辑')" :aria-label="t('编辑')" @click="openSnippetEditor(snippet)">
                <AppIcon name="edit" />
              </button>
              <button
                type="button"
                class="danger"
                :title="t('删除')"
                :aria-label="t('删除')"
                @click="removeSnippet(snippet)"
              >
                <AppIcon name="trash" />
              </button>
            </div>
          </article>
        </div>
        <p v-else-if="!editorVisible" class="snippet-empty">
          {{ query.trim() ? t('没有匹配的片段') : t('还没有片段，点「新建片段」保存常用文本') }}
        </p>
      </section>

      <div v-if="loading" class="clipboard-loading">
        <span class="clipboard-spinner" aria-hidden="true"></span>
        <span>{{ t('正在读取剪贴板...') }}</span>
      </div>

      <div v-else-if="visibleEntries.length" class="clipboard-list">
        <article
          v-for="entry in renderedEntries"
          :key="entry.id"
          class="clipboard-item"
          :class="{ pinned: entry.pinned, selected: selecting && selectedIdSet.has(entry.id) }"
          role="button"
          tabindex="0"
          :title="entry.type === 'text' ? t('点击复制此内容') : t('点击复制此图片')"
          @click="onEntryActivate(entry)"
          @keydown.enter.prevent="onEntryActivate(entry)"
          @keydown.space.self.prevent="onEntryActivate(entry)"
        >
          <div v-if="selecting" class="clipboard-select" @click.stop>
            <AppCheckbox :model-value="selectedIds" :value="entry.id" @update:model-value="selectedIds = $event" />
          </div>
          <div class="clipboard-item-body">
            <div v-if="entry.type === 'image'" class="clipboard-thumb">
              <img :src="entry.thumbnail || entry.image" :alt="t('剪贴板图片')" />
            </div>
            <p v-else class="clipboard-text">{{ previewText(entry.text) }}</p>
          </div>

          <div class="clipboard-meta">
            <span class="clipboard-badge">{{ entry.type === 'image' ? t('图片') : t('文本') }}</span>
            <span v-if="entry.pinned" class="clipboard-badge is-pinned">{{ t('已置顶') }}</span>
            <span class="clipboard-time">{{ relativeTime(entry.updatedAt) }}</span>
          </div>

          <div class="clipboard-actions" @click.stop>
            <button type="button" :title="t('复制')" :aria-label="t('复制')" @click="copyEntry(entry)">
              <AppIcon name="copy" />
            </button>
            <button
              v-if="entry.type === 'text' || entry.type === 'image'"
              type="button"
              :title="t('发送到…')"
              :aria-label="t('发送到…')"
              @click="openSendMenu($event, entryResource(entry))"
            >
              <AppIcon name="shuffle" />
            </button>
            <button
              v-if="entry.type === 'text'"
              type="button"
              :title="t('保存为片段')"
              :aria-label="t('保存为片段')"
              @click="openSnippetEditor(null, entry)"
            >
              <AppIcon name="bookmark" />
            </button>
            <button
              type="button"
              :title="entry.pinned ? t('取消置顶') : t('置顶')"
              :aria-label="entry.pinned ? t('取消置顶') : t('置顶')"
              :class="{ active: entry.pinned }"
              @click="togglePin(entry)"
            >
              <AppIcon name="pin" />
            </button>
            <button type="button" class="danger" :title="t('删除')" :aria-label="t('删除')" @click="removeEntry(entry)">
              <AppIcon name="trash" />
            </button>
          </div>
        </article>
        <AppButton v-if="hasMoreEntries" type="button" size="sm" class="clipboard-load-more" @click="showMoreEntries">
          {{ t('显示更多（剩余 {count} 条）', { count: remainingEntriesCount }) }}
        </AppButton>
      </div>

      <EmptyState v-else class="clipboard-empty" icon="copy" :title="emptyTitle" :description="emptyHint" />
    </div>

    <SendToMenu
      :visible="sendMenu.show"
      :x="sendMenu.x"
      :y="sendMenu.y"
      :resource="sendResource"
      exclude-path="/clipboard"
      @close="sendMenu.show = false"
      @sent="onSendDone"
    />

    <MessageDialog
      :visible="clearVisible"
      type="confirm"
      :title="t('清空剪贴板历史')"
      :message="t('将删除全部记录（包括已置顶内容），此操作无法撤销。')"
      @confirm="clearAll"
      @cancel="clearVisible = false"
      @close="clearVisible = false"
    />

    <MessageDialog
      :visible="bulkDeleteVisible"
      type="confirm"
      :title="t('删除所选记录')"
      :message="t('将删除所选 {count} 条记录，此操作无法撤销。', { count: selectedIds.length })"
      @confirm="bulkDelete"
      @cancel="bulkDeleteVisible = false"
      @close="bulkDeleteVisible = false"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'Clipboard' })
import {
  PageLayout,
  SendToMenu,
  MessageDialog,
  AppIcon,
  AppButton,
  AppCheckbox,
  AppInput,
  AppTextarea,
  EmptyState
} from '@/components'
import { t } from '@/i18n'
import { useClipboardSnippets } from './useClipboardSnippets'
import { useClipboardHistory } from './useClipboardHistory'
import { useClipboardEntryActions } from './useClipboardEntryActions'
import { useClipboardSettings } from './useClipboardSettings'
import { useClipboardSend } from './useClipboardSend'

const {
  snippets,
  SNIPPET_LIMITS,
  editorVisible,
  editingId,
  editorName,
  editorText,
  initSnippets,
  openSnippetEditor,
  closeSnippetEditor,
  saveSnippet,
  removeSnippet,
  copySnippet
} = useClipboardSnippets()

const {
  entries,
  paused,
  loading,
  query,
  filter,
  filters,
  visibleEntries,
  renderedEntries,
  hasMoreEntries,
  remainingEntriesCount,
  showMoreEntries,
  visibleSnippets,
  selecting,
  selectedIds,
  selectedIdSet,
  selectedPinnedIds,
  selectedUnpinnedIds,
  allVisibleSelected,
  emptyTitle,
  emptyHint,
  countFor,
  previewText,
  relativeTime,
  refreshHistory,
  toggleSelecting,
  toggleEntrySelection,
  toggleSelectAll
} = useClipboardHistory({ snippets, initSnippets })

const {
  clearVisible,
  bulkDeleteVisible,
  onEntryActivate,
  bulkTogglePin,
  bulkDelete,
  copyEntry,
  togglePin,
  removeEntry,
  clearAll
} = useClipboardEntryActions({
  selecting,
  selectedIds,
  selectedPinnedIds,
  selectedUnpinnedIds,
  toggleEntrySelection,
  refreshHistory
})

const { togglePause } = useClipboardSettings({ paused })
const { sendMenu, sendResource, entryResource, snippetResource, openSendMenu, onSendDone } = useClipboardSend()
</script>

<style scoped lang="scss" src="./styles/clipboard.scss"></style>
