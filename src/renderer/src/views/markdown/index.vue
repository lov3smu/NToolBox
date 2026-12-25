<template>
  <PageLayout tool-path="/markdown-editor" page-class="markdown-page-layout">
    <template #actions>
      <div class="segmented md-view-switch">
        <button
          v-for="mode in viewModes"
          :key="mode.id"
          type="button"
          class="segmented-item"
          :class="{ active: viewMode === mode.id }"
          @click="viewMode = mode.id"
        >
          {{ mode.label }}
        </button>
      </div>

      <label class="md-toggle" :class="{ disabled: viewMode !== 'split' }">
        <AppCheckbox v-model="syncScroll" :disabled="viewMode !== 'split'" />
        <span>{{ t('同步滚动') }}</span>
      </label>

      <span class="toolbar-sep" />

      <div class="md-format-group">
        <AppButton
          icon
          size="sm"
          type="button"
          class="md-format-text"
          :title="t('一级标题')"
          @click="applyFormat('h1')"
        >
          H1
        </AppButton>
        <AppButton
          icon
          size="sm"
          type="button"
          class="md-format-text"
          :title="t('二级标题')"
          @click="applyFormat('h2')"
        >
          H2
        </AppButton>
        <AppButton
          icon
          size="sm"
          type="button"
          class="md-format-text"
          :title="t('三级标题')"
          @click="applyFormat('h3')"
        >
          H3
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('粗体 (Ctrl+B)')" @click="applyFormat('bold')">
          <AppIcon name="bold" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('斜体 (Ctrl+I)')" @click="applyFormat('italic')">
          <AppIcon name="italic" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('删除线')" @click="applyFormat('strike')">
          <AppIcon name="strike" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('行内代码 (Ctrl+E)')" @click="applyFormat('code')">
          <AppIcon name="code" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('引用')" @click="applyFormat('quote')">
          <AppIcon name="quote" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('无序列表')" @click="applyFormat('ul')">
          <AppIcon name="list" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('有序列表')" @click="applyFormat('ol')">
          <AppIcon name="list-ordered" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('任务列表')" @click="applyFormat('task')">
          <AppIcon name="task-list" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('插入链接 (Ctrl+K)')" @click="applyFormat('link')">
          <AppIcon name="link" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('插入图片')" @click="applyFormat('image')">
          <AppIcon name="image" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('代码块')" @click="applyFormat('codeblock')">
          <AppIcon name="code-block" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('插入表格')" @click="applyFormat('table')">
          <AppIcon name="table-insert" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('分割线')" @click="applyFormat('hr')">
          <AppIcon name="minus" />
        </AppButton>
        <AppButton icon size="sm" type="button" class="md-ai-btn" :title="t('AI 处理选中内容')" @click="openInlineAi">
          <AppIcon name="sparkles" />
        </AppButton>
      </div>

      <span class="toolbar-sep" />

      <div ref="openGroupRef" class="md-open-group">
        <AppButton type="button" size="sm" class="md-open-trigger" :title="t('打开 (Ctrl+O)')" @click="toggleOpenMenu">
          {{ t('打开') }}
          <AppIcon name="chevron-down" :size="12" />
        </AppButton>
        <div v-if="openMenuVisible" v-clamp-viewport class="md-open-menu">
          <button type="button" class="md-open-item md-open-action" @click="openDocument">
            <AppIcon name="folder-open" :size="14" />
            <span>{{ t('打开文件…') }}</span>
          </button>
          <button type="button" class="md-open-item md-open-action" @click="openFolder">
            <AppIcon name="folder" :size="14" />
            <span>{{ t('打开文件夹…') }}</span>
          </button>
          <p class="md-open-heading">{{ t('最近打开') }}</p>
          <p v-if="!recents.length" class="md-open-empty">{{ t('暂无最近文件') }}</p>
          <button
            v-for="item in recents"
            :key="item.path"
            type="button"
            class="md-open-item"
            :title="item.path"
            @click="openRecent(item)"
          >
            <span class="md-open-name">{{ item.name }}</span>
            <span class="md-open-path">{{ item.path }}</span>
          </button>
          <template v-if="recentFolders.length">
            <p class="md-open-heading">{{ t('最近文件夹') }}</p>
            <button
              v-for="item in recentFolders"
              :key="item.path"
              type="button"
              class="md-open-item"
              :title="item.path"
              @click="openRecentFolder(item)"
            >
              <span class="md-open-name">{{ item.name }}</span>
              <span class="md-open-path">{{ item.path }}</span>
            </button>
          </template>
          <button
            v-if="recents.length || recentFolders.length"
            type="button"
            class="md-open-item md-open-action md-open-clear"
            @click="clearRecents"
          >
            <AppIcon name="trash" :size="14" />
            <span>{{ t('清空最近记录') }}</span>
          </button>
        </div>
      </div>
      <AppButton size="sm" :title="t('保存 (Ctrl+S)')" @click="saveDocument()">
        {{ t('保存') }}
      </AppButton>
      <AppButton size="sm" :title="t('另存为 (Ctrl+Shift+S)')" @click="saveDocument({ as: true })">
        {{ t('另存为') }}
      </AppButton>
      <AppButton
        size="sm"
        :class="{ 'is-active': outlineVisible }"
        :title="t('切换大纲')"
        @click="outlineVisible = !outlineVisible"
      >
        {{ t('大纲') }}
      </AppButton>
      <AppButton
        v-if="folder"
        size="sm"
        :class="{ 'is-active': folderVisible }"
        :title="t('切换文件目录')"
        @click="folderVisible = !folderVisible"
      >
        {{ t('文件') }}
      </AppButton>
      <AppButton size="sm" @click="copyHtml">{{ t('复制 HTML') }}</AppButton>
      <AppButton size="sm" @click="loadExample">{{ t('示例') }}</AppButton>
      <AppButton size="sm" @click="clearVisible = true">{{ t('清空') }}</AppButton>
    </template>

    <div class="markdown-page">
      <div class="md-shell">
        <aside v-if="folder && folderVisible" class="md-files">
          <header class="md-files-header">
            <span class="md-files-title" :title="folder.path">{{ folder.name }}</span>
            <span class="md-files-actions">
              <button type="button" class="md-files-action" :title="t('刷新目录')" @click="refreshFolder">
                {{ t('刷新') }}
              </button>
              <button type="button" class="md-files-action" :title="t('关闭目录')" @click="closeFolder">
                {{ t('关闭') }}
              </button>
            </span>
          </header>
          <div class="md-files-scroll">
            <p v-if="!treeRows.length" class="md-files-empty">{{ t('目录为空') }}</p>
            <button
              v-for="row in treeRows"
              :key="row.path"
              type="button"
              class="md-files-item"
              :class="{ 'is-dir': row.type === 'directory', 'is-active': row.type === 'file' && row.path === docPath }"
              :style="{ paddingLeft: `${8 + row.depth * 12}px` }"
              :title="row.path"
              @click="onTreeClick(row)"
            >
              <AppIcon
                :name="
                  row.type === 'directory' ? (isCollapsed(row.path) ? 'chevron-right' : 'chevron-down') : 'file-text'
                "
                :size="12"
              />
              <span class="md-files-name">{{ row.name }}</span>
            </button>
            <p v-if="folder.truncated" class="md-files-empty">{{ t('目录内容过多，仅显示部分文件') }}</p>
          </div>
        </aside>

        <aside v-if="outlineVisible" class="md-outline">
          <header class="md-outline-header">
            <span>{{ t('大纲') }}</span>
            <button type="button" class="md-outline-close" :title="t('关闭大纲')" @click="outlineVisible = false">
              {{ t('关闭') }}
            </button>
          </header>
          <div class="md-outline-scroll">
            <div v-if="frontmatter.length" class="md-outline-meta">
              <p class="md-outline-heading">{{ t('文档属性') }}</p>
              <div v-for="item in frontmatter" :key="item.key" class="md-meta-row">
                <span class="md-meta-key">{{ item.key }}</span>
                <span class="md-meta-value" :title="item.value">{{ item.value }}</span>
              </div>
            </div>
            <p class="md-outline-heading">{{ t('标题导航') }}</p>
            <p v-if="!outline.length" class="md-outline-empty">{{ t('暂无标题') }}</p>
            <button
              v-for="(item, index) in outline"
              :key="`${item.line}-${index}`"
              type="button"
              class="md-outline-item"
              :style="{ paddingLeft: `${8 + (item.level - 1) * 10}px` }"
              :title="item.text"
              @click="jumpToHeading(item, index)"
            >
              {{ item.text }}
            </button>
          </div>
        </aside>

        <div
          ref="workbenchRef"
          class="md-workbench"
          :class="[`mode-${viewMode}`, `split-${splitDirection}`]"
          :style="{ '--split-ratio': `${splitRatio}%` }"
        >
          <section v-show="viewMode !== 'preview'" class="md-pane md-editor-pane">
            <header class="md-pane-header">
              <span class="md-pane-title md-doc-title" :title="docPath">
                {{ docName || 'Markdown' }}
                <span v-if="dirty" class="md-dirty-dot" />
              </span>
              <span class="md-pane-stats">{{
                t('{chars} 字符 · {lines} 行', { chars: stats.chars, lines: stats.lines })
              }}</span>
              <span v-if="saveStatusText" class="md-save-status">{{ saveStatusText }}</span>
            </header>
            <div class="md-editor-body">
              <MarkdownEditor ref="editorRef" v-model="content" @scroll="onEditorScroll" @image="onPastedImage" />
            </div>
          </section>

          <SplitHandle
            v-if="viewMode === 'split'"
            :orientation="splitDirection === 'horizontal' ? 'vertical' : 'horizontal'"
            :resizing="splitResizing"
            :label="t('拖动调整编辑与预览大小')"
            @pointerdown="startSplitResize"
            @keydown="onSplitKeydown"
          />

          <section v-show="viewMode !== 'editor'" class="md-pane md-preview-pane">
            <header class="md-pane-header">
              <span class="md-pane-title">{{ t('实时预览') }}</span>
              <span class="md-pane-stats">{{ t('约 {count} 分钟阅读', { count: stats.minutes }) }}</span>
              <span v-if="previewError" class="md-pane-stats">
                {{ previewError }}
                <button type="button" class="md-reset-accent" @click="retryPreview">{{ t('重试') }}</button>
              </span>
              <span v-else-if="previewLoading" class="md-pane-stats">{{ t('正在加载…') }}</span>
              <div class="md-preview-controls">
                <label class="md-control">
                  <span>{{ t('主题') }}</span>
                  <AppSelect v-model="prefs.theme" :options="themeOptions" size="sm" />
                </label>
                <label class="md-control">
                  <span>{{ t('字号') }}</span>
                  <AppSelect v-model="prefs.fontSize" :options="fontSizeOptions" size="sm" />
                </label>
                <label class="md-control md-accent-control" :title="t('自定义预览强调色')">
                  <span>{{ t('强调色') }}</span>
                  <AppColorPicker v-model="prefs.accent" />
                </label>
                <button
                  v-if="prefs.accent"
                  type="button"
                  class="md-reset-accent"
                  :title="t('恢复主题强调色')"
                  @click="prefs.accent = ''"
                >
                  {{ t('重置') }}
                </button>
              </div>
            </header>
            <div
              ref="previewScrollRef"
              class="md-preview-scroll"
              :data-md-theme="prefs.theme"
              :style="previewStyle"
              @click="onPreviewClick"
            >
              <article class="md-preview" v-html="previewHtml" />
            </div>
          </section>
        </div>
      </div>
    </div>

    <MessageDialog
      :visible="clearVisible"
      type="confirm"
      :title="t('清空编辑内容')"
      :message="t('当前 Markdown 内容将被清空，此操作无法撤销。')"
      @confirm="clearContent"
      @cancel="clearVisible = false"
      @close="clearVisible = false"
    />
    <MessageDialog
      :visible="exampleVisible"
      type="confirm"
      :title="t('加载示例内容')"
      :message="t('当前内容将被示例替换，并解除当前文件关联，此操作无法撤销。')"
      @confirm="confirmLoadExample"
      @cancel="exampleVisible = false"
      @close="exampleVisible = false"
    />

    <InlineAiDialog
      :visible="inlineAiVisible"
      :text="inlineAiText"
      context="text"
      @apply="applyInlineAi"
      @close="inlineAiVisible = false"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'MarkdownEditor' })
import {
  AppIcon,
  AppButton,
  PageLayout,
  AppCheckbox,
  AppColorPicker,
  AppSelect,
  MessageDialog,
  InlineAiDialog,
  SplitHandle
} from '@/components'
import MarkdownEditor from '@/components/business/MarkdownEditor/MarkdownEditor.vue'
import '@/styles/markdown.css'
import { t } from '@/i18n'
import { useMarkdownDocument } from './useMarkdownDocument'
import { useMarkdownWorkspace } from './useMarkdownWorkspace'

const documentApi = useMarkdownDocument()

const {
  docName,
  docPath,
  dirty,
  stats,
  saveStatusText,
  content,
  recents,
  editorRef,
  previewScrollRef,
  previewHtml,
  previewLoading,
  previewError,
  retryPreview,
  frontmatter,
  outline,
  clearVisible,
  exampleVisible,
  openMenuVisible,
  openGroupRef,
  openDocument,
  openRecent,
  saveDocument,
  toggleOpenMenu,
  clearContent,
  loadExample,
  confirmLoadExample
} = documentApi

const {
  workbenchRef,
  inlineAiVisible,
  inlineAiText,
  viewMode,
  viewModes,
  syncScroll,
  prefs,
  themeOptions,
  fontSizeOptions,
  previewStyle,
  folder,
  folderVisible,
  recentFolders,
  treeRows,
  outlineVisible,
  splitRatio,
  splitResizing,
  splitDirection,
  startSplitResize,
  onSplitKeydown,
  openFolder,
  openRecentFolder,
  clearRecents,
  refreshFolder,
  closeFolder,
  isCollapsed,
  onTreeClick,
  jumpToHeading,
  onPastedImage,
  openInlineAi,
  applyInlineAi,
  applyFormat,
  onEditorScroll,
  onPreviewClick,
  copyHtml
} = useMarkdownWorkspace(documentApi)
</script>

<style scoped lang="scss" src="./styles/markdown.scss"></style>
