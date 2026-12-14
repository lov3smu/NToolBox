<template>
  <PageLayout tool-path="/wechat-formatter" page-class="wechat-page-layout">
    <template #actions>
      <div class="segmented wx-view-switch">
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

      <label class="wx-toggle" :class="{ disabled: viewMode !== 'split' }">
        <AppCheckbox v-model="syncScroll" :disabled="viewMode !== 'split'" />
        <span>{{ t('同步滚动') }}</span>
      </label>

      <span class="toolbar-sep" />

      <div class="wx-format-group">
        <AppButton
          icon
          size="sm"
          type="button"
          class="wx-format-text"
          :title="t('一级标题')"
          @click="applyFormat('h1')"
        >
          H1
        </AppButton>
        <AppButton
          icon
          size="sm"
          type="button"
          class="wx-format-text"
          :title="t('二级标题')"
          @click="applyFormat('h2')"
        >
          H2
        </AppButton>
        <AppButton
          icon
          size="sm"
          type="button"
          class="wx-format-text"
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
        <AppButton icon size="sm" type="button" :title="t('引用')" @click="applyFormat('quote')">
          <AppIcon name="quote" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('无序列表')" @click="applyFormat('ul')">
          <AppIcon name="list" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('有序列表')" @click="applyFormat('ol')">
          <AppIcon name="list-ordered" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('行内代码 (Ctrl+E)')" @click="applyFormat('code')">
          <AppIcon name="code" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('插入链接 (Ctrl+K)')" @click="applyFormat('link')">
          <AppIcon name="link" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('代码块')" @click="applyFormat('codeblock')">
          <AppIcon name="code-block" />
        </AppButton>
        <AppButton icon size="sm" type="button" :title="t('插入表格')" @click="applyFormat('table')">
          <AppIcon name="table-insert" />
        </AppButton>
      </div>

      <span class="toolbar-sep" />

      <AppButton size="sm" @click="styleVisible = true">{{ t('样式') }}</AppButton>
      <AppButton size="sm" :class="{ 'is-active': outlineVisible }" @click="outlineVisible = !outlineVisible">
        {{ t('大纲') }}
      </AppButton>
      <AppButton size="sm" @click="openDrafts">{{ t('草稿') }}</AppButton>
      <AppButton size="sm" @click="openAi">{{ t('AI 助手') }}</AppButton>
      <AppButton size="sm" @click="triggerImage">{{ t('图片') }}</AppButton>

      <span class="toolbar-sep" />

      <AppButton variant="primary" size="sm" @click="copyArticle">{{ t('复制到公众号') }}</AppButton>
      <OverflowMenu :items="moreActions" @select="onMoreAction">
        <template #trigger="{ open, toggle }">
          <AppButton size="sm" class="wx-more-trigger" aria-haspopup="menu" :aria-expanded="open" @click="toggle">
            {{ t('更多') }}
            <AppIcon name="chevron-down" />
          </AppButton>
        </template>
      </OverflowMenu>
    </template>

    <div class="wechat-page">
      <div class="wx-config-bar">
        <div class="wx-control">
          <span>{{ t('主题') }}</span>
          <AppSelect v-model="prefs.theme" :options="themeOptions" size="sm" />
        </div>
        <div class="wx-control">
          <span>{{ t('字号') }}</span>
          <AppSelect v-model="prefs.fontSize" :options="fontSizeOptions" size="sm" />
        </div>
        <div class="wx-control">
          <span>{{ t('行高') }}</span>
          <AppSelect v-model="prefs.lineHeight" :options="lineHeightOptions" size="sm" />
        </div>
        <div class="wx-control">
          <span>{{ t('字体') }}</span>
          <AppSelect v-model="prefs.font" :options="fontOptions" size="sm" />
        </div>
        <div class="wx-control">
          <span>{{ t('预览') }}</span>
          <AppSelect v-model="prefs.previewWidth" :options="previewWidthOptions" size="sm" />
        </div>
        <label class="wx-control wx-accent-control" :title="t('自定义强调色')">
          <span>{{ t('强调色') }}</span>
          <AppColorPicker
            mode="full"
            :model-value="prefs.accent || activeTheme.accent"
            @update:model-value="prefs.accent = $event"
          />
          <em>{{ prefs.accent || activeTheme.accent }}</em>
        </label>
        <button v-if="prefs.accent" type="button" class="wx-reset-accent" @click="prefs.accent = ''">
          {{ t('恢复主题色') }}
        </button>
        <button type="button" class="wx-style-entry" @click="styleVisible = true">{{ t('更多样式') }}</button>
        <span class="wx-config-hint">{{ t('样式全部内联，复制后可直接粘贴进公众号编辑器') }}</span>
      </div>

      <div
        ref="workbenchRef"
        class="wx-workbench"
        :class="[`mode-${viewMode}`, `split-${splitDirection}`]"
        :style="{ '--split-ratio': `${splitRatio}%` }"
      >
        <section v-show="viewMode !== 'preview'" class="wx-pane wx-editor-pane">
          <header class="wx-pane-header">
            <span class="wx-pane-title">Markdown</span>
            <span class="wx-pane-stats">{{
              t('{chars} 字 · {lines} 行', { chars: stats.chars, lines: stats.lines })
            }}</span>
            <span class="wx-pane-stats wx-cursor-stats">
              {{ t('第 {line} 行，第 {column} 列', { line: cursor.line, column: cursor.column }) }}
              <template v-if="cursor.selected"> · {{ t('选中 {count}', { count: cursor.selected }) }}</template>
            </span>
            <span v-if="savedTime" class="wx-save-status">{{ t('已自动保存 {time}', { time: savedTime }) }}</span>
          </header>
          <div class="wx-editor-body">
            <MarkdownEditor
              ref="editorRef"
              v-model="content"
              @scroll="onEditorScroll"
              @cursor="onCursor"
              @image="insertImageFile"
            />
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

        <section v-show="viewMode !== 'editor'" class="wx-pane wx-preview-pane">
          <header class="wx-pane-header">
            <span class="wx-pane-title">{{ t('公众号预览') }}</span>
            <span class="wx-pane-stats"
              >{{ t('约 {count} 分钟阅读', { count: stats.minutes }) }} · {{ t(activeTheme.name) }}</span
            >
            <span class="wx-pane-stats wx-width-badge">{{ widthLabel }}</span>
            <span class="wx-pane-spacer" />
            <span v-if="renderError" class="wx-render-status">{{ renderError }}</span>
            <AppButton v-if="renderError" size="sm" @click="retryRender">{{ t('重试') }}</AppButton>
            <span v-else-if="renderPending" class="wx-render-status">{{ t('正在加载…') }}</span>
            <span v-if="mermaidPending" class="wx-render-status">{{ t('图表渲染中…') }}</span>
          </header>

          <aside v-if="outlineVisible" class="wx-outline">
            <header class="wx-outline-header">
              <span>{{ t('文章大纲') }}</span>
              <button type="button" class="wx-close" @click="outlineVisible = false">×</button>
            </header>
            <div class="wx-outline-body">
              <button
                v-for="(heading, index) in headings"
                :key="`${heading.id}-${index}`"
                type="button"
                class="wx-outline-item"
                :class="{ 'level-1': heading.level === 1 }"
                :style="{ paddingLeft: `${(heading.level - 1) * 12 + 10}px` }"
                @click="scrollToHeading(heading.id)"
              >
                {{ heading.text || t('未命名标题') }}
              </button>
              <p v-if="headings.length === 0" class="wx-outline-empty">{{ t('暂无标题') }}</p>
            </div>
          </aside>

          <div ref="previewScrollRef" class="wx-preview-scroll" @click="onPreviewClick">
            <div class="wx-preview-card" :class="`width-${prefs.previewWidth}`">
              <div v-if="articleHtml" class="wx-article" v-html="articleHtml" />
              <div v-else class="wx-empty">{{ t('在左侧输入 Markdown，这里会实时生成公众号文章排版') }}</div>
            </div>
          </div>
        </section>
      </div>

      <AppFilePicker
        ref="fileInputRef"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        class="wx-hidden-input"
        @change="onImportFile"
      />
      <AppFilePicker ref="imageInputRef" accept="image/*" multiple class="wx-hidden-input" @change="onImageChange" />
    </div>

    <div v-if="styleVisible" class="wx-overlay wx-drawer-overlay">
      <aside class="wx-drawer">
        <header class="wx-drawer-header">
          <span>{{ t('样式设置') }}</span>
          <button type="button" class="wx-drawer-dismiss" @click="styleVisible = false">{{ t('关闭') }}</button>
        </header>
        <div class="wx-drawer-body">
          <section class="wx-field-group">
            <h3>{{ t('段落与标题') }}</h3>
            <div class="wx-field">
              <span>{{ t('段间距') }}</span>
              <AppSelect v-model="prefs.blockSpacing" :options="blockSpacingOptions" />
            </div>
            <label class="wx-check">
              <AppCheckbox v-model="prefs.justify" />
              <span>{{ t('正文两端对齐') }}</span>
            </label>
            <label class="wx-check">
              <AppCheckbox v-model="prefs.indent" />
              <span>{{ t('正文首行缩进') }}</span>
            </label>
            <div class="wx-field">
              <span>{{ t('标题样式') }}</span>
              <AppSelect v-model="prefs.headingStyle" :options="headingStyleOptions" />
            </div>
            <div class="wx-field">
              <span>{{ t('链接颜色') }}</span>
              <AppSelect v-model="prefs.linkColor" :options="linkColorOptions" />
            </div>
            <div class="wx-field">
              <span>{{ t('引用背景') }}</span>
              <AppSelect v-model="prefs.quoteBg" :options="quoteBgOptions" />
            </div>
          </section>

          <section class="wx-field-group">
            <h3>{{ t('代码块') }}</h3>
            <div class="wx-field">
              <span>{{ t('代码主题') }}</span>
              <AppSelect v-model="prefs.codeTheme" :options="codeThemeOptions" />
            </div>
            <label class="wx-check">
              <AppCheckbox v-model="prefs.macCode" />
              <span>{{ t('Mac 风格窗口栏') }}</span>
            </label>
            <label class="wx-check">
              <AppCheckbox v-model="prefs.lineNumbers" />
              <span>{{ t('显示代码行号') }}</span>
            </label>
          </section>

          <section class="wx-field-group">
            <h3>{{ t('图片与图表') }}</h3>
            <div class="wx-field">
              <span>{{ t('图片图注') }}</span>
              <AppSelect v-model="prefs.legend" :options="legendOptions" />
            </div>
            <label class="wx-field wx-field-stack">
              <span>{{ t('PlantUML 服务地址') }}</span>
              <AppInput
                v-model.lazy="prefs.plantUmlServer"
                type="url"
                placeholder="https://www.plantuml.com/plantuml/svg/"
              />
            </label>
            <p class="wx-field-hint">
              {{
                t(
                  'PlantUML 图表与网络图片需要联网加载；本地图片以 Base64 内嵌，复制到公众号后若未显示，请改用图片链接。'
                )
              }}
            </p>
          </section>

          <section class="wx-field-group">
            <h3>{{ t('高级') }}</h3>
            <div class="wx-field">
              <span>{{ t('预览宽度') }}</span>
              <AppSelect v-model="prefs.previewWidth" :options="previewWidthOptions" />
            </div>
            <label class="wx-field wx-field-stack">
              <span>{{ t('自定义 CSS') }}</span>
              <AppTextarea
                v-model="prefs.customCss"
                class="wx-css-input"
                rows="8"
                maxlength="20000"
                placeholder=".wx-article h2 { color: #3b6cf6; }"
              />
            </label>
            <p class="wx-field-hint">
              {{ t('自定义样式会在排版后内联到匹配元素，不支持伪类、媒体查询与 @ 规则。') }}
            </p>
          </section>
        </div>
        <footer class="wx-drawer-footer">
          <AppButton size="sm" @click="resetStyles">{{ t('恢复默认样式') }}</AppButton>
          <AppButton variant="primary" size="sm" @click="styleVisible = false">{{ t('完成') }}</AppButton>
        </footer>
      </aside>
    </div>

    <div v-if="draftsVisible" class="wx-overlay wx-center-overlay" @click.self="draftsVisible = false">
      <div class="wx-modal wx-drafts-modal">
        <header class="wx-modal-header">
          <h2>{{ t('草稿箱') }}</h2>
          <button type="button" class="wx-close" @click="draftsVisible = false">×</button>
        </header>
        <div class="wx-modal-body">
          <div class="wx-drafts-toolbar">
            <span class="wx-field-hint">{{
              t('共 {count} 篇草稿，保存在本机数据库中。', { count: drafts.length })
            }}</span>
            <AppButton variant="primary" size="sm" @click="saveDraft">{{ t('保存当前为新草稿') }}</AppButton>
          </div>
          <ul v-if="drafts.length" class="wx-draft-list">
            <li v-for="draft in drafts" :key="draft.id" class="wx-draft-item">
              <div class="wx-draft-main">
                <strong>{{ draft.title }}</strong>
                <span>{{
                  t('{chars} 字 · {time}', { chars: draftChars(draft), time: draftTime(draft.updatedAt) })
                }}</span>
              </div>
              <div class="wx-draft-actions">
                <AppButton size="xs" @click="loadDraft(draft)">{{ t('载入') }}</AppButton>
                <AppButton variant="danger" size="xs" @click="deleteDraft(draft.id)">{{ t('删除') }}</AppButton>
              </div>
            </li>
          </ul>
          <p v-else class="wx-empty-line">{{ t('还没有草稿，点击右上角保存当前内容。') }}</p>
        </div>
      </div>
    </div>

    <div v-if="aiVisible" class="wx-overlay wx-center-overlay">
      <div class="wx-modal wx-ai-modal">
        <header class="wx-modal-header">
          <h2>{{ t('AI 写作助手') }}</h2>
          <button type="button" class="wx-close" @click="closeAi">×</button>
        </header>
        <div class="wx-modal-body">
          <div class="wx-ai-row">
            <span class="wx-ai-label">{{ t('处理范围') }}</span>
            <div class="segmented wx-ai-seg">
              <button
                type="button"
                class="segmented-item"
                :class="{ active: aiScope === 'selection' }"
                @click="aiScope = 'selection'"
              >
                {{ t('选中内容') }}
              </button>
              <button
                type="button"
                class="segmented-item"
                :class="{ active: aiScope === 'full' }"
                @click="aiScope = 'full'"
              >
                {{ t('全文') }}
              </button>
            </div>
            <span class="wx-ai-model">{{ aiModelLabel }}</span>
          </div>

          <div class="wx-ai-actions">
            <button
              v-for="action in aiActions"
              :key="action.id"
              type="button"
              class="wx-chip"
              :class="{ active: aiAction === action.id }"
              @click="aiAction = action.id"
            >
              {{ t(action.label) }}
            </button>
          </div>

          <label v-if="aiAction === 'custom'" class="wx-field wx-field-stack">
            <span>{{ t('自定义指令') }}</span>
            <AppTextarea v-model="aiInstruction" rows="3" :placeholder="t('例如：把内容改写成更口语化的风格')" />
          </label>
          <p v-else class="wx-ai-hint">{{ currentAiAction.instructionPreview || currentAiAction.instruction }}</p>

          <div class="wx-ai-result">
            <div class="wx-ai-result-head">
              <span>{{ t('AI 结果') }}</span>
              <span v-if="aiLoading" class="wx-ai-loading">{{ t('生成中…') }}</span>
            </div>
            <AppTextarea v-model="aiResult" rows="10" :placeholder="t('生成结果会显示在这里，可直接编辑后应用')" />
          </div>
          <p v-if="aiError" class="wx-ai-error">{{ aiError }}</p>
        </div>
        <footer class="wx-modal-footer">
          <AppButton variant="primary" size="sm" class="wx-ai-run" :disabled="aiLoading" @click="runAi">
            {{ aiLoading ? t('生成中…') : t('开始生成') }}
          </AppButton>
          <AppButton size="sm" :disabled="!aiResult.trim()" @click="copyAiResult">
            {{ t('复制') }}
          </AppButton>
          <AppButton size="sm" :disabled="!aiResult.trim()" @click="insertAiResult">
            {{ t('插入') }}
          </AppButton>
          <AppButton variant="primary" size="sm" :disabled="!aiResult.trim()" @click="replaceWithAiResult">
            {{ t('替换{scope}', { scope: aiScope === 'selection' ? t('选中') : t('全文') }) }}
          </AppButton>
        </footer>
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
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'WechatFormatter' })
import {
  AppIcon,
  AppButton,
  AppTextarea,
  PageLayout,
  OverflowMenu,
  MessageDialog,
  AppSelect,
  AppInput,
  AppColorPicker,
  AppFilePicker,
  AppCheckbox,
  SplitHandle
} from '@/components'
import MarkdownEditor from '@/components/business/MarkdownEditor/MarkdownEditor.vue'
import { t } from '@/i18n'
import { useWechatFormatter } from './useWechatFormatter'

const {
  viewModes,
  viewMode,
  syncScroll,
  applyFormat,
  styleVisible,
  outlineVisible,
  openDrafts,
  openAi,
  triggerImage,
  copyArticle,
  moreActions,
  onMoreAction,
  prefs,
  themeOptions,
  fontSizeOptions,
  lineHeightOptions,
  fontOptions,
  previewWidthOptions,
  activeTheme,
  workbenchRef,
  splitDirection,
  splitRatio,
  cursor,
  stats,
  content,
  onEditorScroll,
  onCursor,
  insertImageFile,
  editorRef,
  savedTime,
  splitResizing,
  startSplitResize,
  onSplitKeydown,
  headings,
  scrollToHeading,
  previewScrollRef,
  onPreviewClick,
  articleHtml,
  mermaidPending,
  renderPending,
  renderError,
  retryRender,
  fileInputRef,
  onImportFile,
  imageInputRef,
  onImageChange,
  resetStyles,
  draftsVisible,
  drafts,
  draftChars,
  draftTime,
  loadDraft,
  deleteDraft,
  saveDraft,
  aiVisible,
  closeAi,
  aiScope,
  aiModelLabel,
  aiActions,
  aiAction,
  aiInstruction,
  currentAiAction,
  aiLoading,
  aiResult,
  aiError,
  runAi,
  copyAiResult,
  insertAiResult,
  replaceWithAiResult,
  clearVisible,
  clearContent,
  blockSpacingOptions,
  headingStyleOptions,
  linkColorOptions,
  quoteBgOptions,
  codeThemeOptions,
  legendOptions,
  widthLabel
} = useWechatFormatter()
</script>

<style scoped lang="scss" src="./styles/wechat-formatter.scss"></style>
