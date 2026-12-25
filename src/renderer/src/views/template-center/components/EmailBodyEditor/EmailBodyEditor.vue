<template>
  <div class="email-editor">
    <div class="email-editor-toolbar">
      <AppButton
        v-for="tool in inlineTools"
        :key="tool.id"
        variant="ghost"
        size="xs"
        icon
        :class="{ 'is-active': activeStates[tool.id] }"
        :title="t(tool.label)"
        @mousedown.prevent="rememberSelection"
        @click="runCommand(tool.command)"
      >
        <AppIcon :name="tool.icon" :size="14" />
      </AppButton>
      <span class="email-editor-divider" />
      <AppButton
        variant="ghost"
        size="xs"
        :class="{ 'is-active': blockTag === 'H2' }"
        :title="t('二级标题')"
        @mousedown.prevent="rememberSelection"
        @click="toggleBlock('H2')"
      >
        <span class="email-editor-text">H2</span>
      </AppButton>
      <AppButton
        v-for="tool in listTools"
        :key="tool.id"
        variant="ghost"
        size="xs"
        icon
        :class="{ 'is-active': activeStates[tool.id] }"
        :title="t(tool.label)"
        @mousedown.prevent="rememberSelection"
        @click="runCommand(tool.command)"
      >
        <AppIcon :name="tool.icon" :size="14" />
      </AppButton>
      <AppButton
        variant="ghost"
        size="xs"
        icon
        :class="{ 'is-active': blockTag === 'BLOCKQUOTE' }"
        :title="t('引用')"
        @mousedown.prevent="rememberSelection"
        @click="toggleBlock('BLOCKQUOTE')"
      >
        <AppIcon name="quote" :size="14" />
      </AppButton>
      <span class="email-editor-divider" />
      <div class="email-editor-table">
        <AppButton
          variant="ghost"
          size="xs"
          icon
          :class="{ 'is-active': tableMenuOpen }"
          :title="t('插入表格')"
          :aria-expanded="tableMenuOpen"
          @mousedown.prevent="rememberSelection"
          @click="tableMenuOpen = !tableMenuOpen"
        >
          <AppIcon name="table-insert" :size="14" />
        </AppButton>
        <div v-if="tableMenuOpen" class="email-editor-table-menu" role="group" :aria-label="t('插入表格')">
          <div class="email-editor-table-row">
            <span>{{ t('表格行数') }}</span>
            <AppButton
              variant="ghost"
              size="xs"
              icon
              :disabled="tableRows <= 1"
              :title="t('减少行数')"
              @mousedown.prevent
              @click="tableRows -= 1"
            >
              <AppIcon name="minus" :size="12" />
            </AppButton>
            <span class="email-editor-table-count">{{ tableRows }}</span>
            <AppButton
              variant="ghost"
              size="xs"
              icon
              :disabled="tableRows >= TABLE_LIMIT"
              :title="t('增加行数')"
              @mousedown.prevent
              @click="tableRows += 1"
            >
              <AppIcon name="plus" :size="12" />
            </AppButton>
          </div>
          <div class="email-editor-table-row">
            <span>{{ t('列数') }}</span>
            <AppButton
              variant="ghost"
              size="xs"
              icon
              :disabled="tableColumns <= 1"
              :title="t('减少列数')"
              @mousedown.prevent
              @click="tableColumns -= 1"
            >
              <AppIcon name="minus" :size="12" />
            </AppButton>
            <span class="email-editor-table-count">{{ tableColumns }}</span>
            <AppButton
              variant="ghost"
              size="xs"
              icon
              :disabled="tableColumns >= TABLE_LIMIT"
              :title="t('增加列数')"
              @mousedown.prevent
              @click="tableColumns += 1"
            >
              <AppIcon name="plus" :size="12" />
            </AppButton>
          </div>
          <AppButton variant="primary" size="xs" @mousedown.prevent @click="insertTable">
            {{ t('插入表格') }}
          </AppButton>
        </div>
      </div>
      <AppButton
        variant="ghost"
        size="xs"
        icon
        :disabled="uploading"
        :title="uploading ? t('图片正在上传，请稍候') : t('插入图片（需先配置图床）')"
        @mousedown.prevent="rememberSelection"
        @click="pickImage"
      >
        <AppIcon name="image" :size="14" />
      </AppButton>
      <AppButton
        variant="ghost"
        size="xs"
        icon
        :title="t('清除格式')"
        @mousedown.prevent="rememberSelection"
        @click="clearFormat"
      >
        <AppIcon name="eraser" :size="14" />
      </AppButton>
      <span class="email-editor-spacer" />
      <AppButton
        variant="ghost"
        size="xs"
        :title="sourceMode ? t('可视化编辑') : t('编辑 HTML 源码')"
        @click="toggleSource"
      >
        <AppIcon :name="sourceMode ? 'eye-off' : 'code-block'" :size="14" />
        <span class="email-editor-text">{{ sourceMode ? t('可视化') : t('源码') }}</span>
      </AppButton>
      <AppFilePicker ref="filePickerRef" accept="image/*" class="email-editor-file" @change="onFileChange" />
    </div>
    <div
      v-show="!sourceMode"
      ref="editorRef"
      class="email-editor-body"
      :class="{ 'is-empty': isEmpty }"
      contenteditable="true"
      spellcheck="false"
      :data-placeholder="placeholder"
      @input="syncFromDom"
      @paste="onPaste"
      @focus="rememberSelection"
      @mouseup="rememberSelection"
      @keyup="rememberSelection"
    />
    <AppTextarea
      v-if="sourceMode"
      :model-value="modelValue"
      size="sm"
      mono
      :rows="12"
      spellcheck="false"
      :placeholder="placeholder"
      @update:model-value="emitUpdate"
    />
  </div>
</template>

<script setup lang="ts">
import type { EmailBodyEditorProps, EmailBodyEditorEmits } from './types'
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppFilePicker from '@/components/base/AppFilePicker/AppFilePicker.vue'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppTextarea from '@/components/base/AppTextarea/AppTextarea.vue'
import { imageHostUploadData } from '@/ipc'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { buildMailTableHtml } from '@shared/emailTemplates'

const props = withDefaults(defineProps<EmailBodyEditorProps>(), {
  modelValue: '',
  placeholder: ''
})

const emit = defineEmits<EmailBodyEditorEmits>()

const { showError, showSuccess, showInfo } = useToast()

const inlineTools = [
  { id: 'bold', command: 'bold', icon: 'bold', label: '加粗' },
  { id: 'italic', command: 'italic', icon: 'italic', label: '斜体' },
  { id: 'underline', command: 'underline', icon: 'underline', label: '下划线' }
]

const listTools = [
  { id: 'list', command: 'insertUnorderedList', icon: 'list', label: '无序列表' },
  { id: 'ordered', command: 'insertOrderedList', icon: 'list-ordered', label: '有序列表' }
]

const TABLE_LIMIT = 10

const editorRef = ref(null)
const filePickerRef = ref(null)
const tableMenuOpen = ref(false)
const tableRows = ref(3)
const tableColumns = ref(3)
const sourceMode = ref(false)
const uploading = ref(false)
const isEmpty = ref(true)
const blockTag = ref('')
const activeStates = reactive({ bold: false, italic: false, underline: false, list: false, ordered: false })
let lastRange = null

function emitUpdate(value) {
  emit('update:modelValue', value)
}

function refreshEmpty() {
  const el = editorRef.value
  if (!el) return
  const hasBlock = Boolean(el.querySelector('img, table, hr'))
  isEmpty.value = !hasBlock && !(el.textContent || '').trim()
}

function syncFromDom() {
  const raw = editorRef.value?.innerHTML || ''
  const value = /^(<br\s*\/?>|<div><br\s*\/?><\/div>)$/i.test(raw.trim()) ? '' : raw
  emitUpdate(value)
  refreshEmpty()
}

function rememberSelection() {
  const editor = editorRef.value
  const selection = window.getSelection()
  if (!editor || !selection || !selection.rangeCount) return
  const range = selection.getRangeAt(0)
  if (editor.contains(range.commonAncestorContainer)) lastRange = range.cloneRange()
}

function restoreSelection() {
  const editor = editorRef.value
  if (!editor) return
  editor.focus()
  if (!lastRange) return
  const selection = window.getSelection()
  selection.removeAllRanges()
  selection.addRange(lastRange)
}

function refreshStates() {
  if (sourceMode.value) return
  try {
    activeStates.bold = document.queryCommandState('bold')
    activeStates.italic = document.queryCommandState('italic')
    activeStates.underline = document.queryCommandState('underline')
    activeStates.list = document.queryCommandState('insertUnorderedList')
    activeStates.ordered = document.queryCommandState('insertOrderedList')
  } catch {
    // 部分环境下 queryCommandState 不可用，保持当前状态即可
  }
  const selection = window.getSelection()
  const node = selection?.anchorNode
  const el = node ? ((node.nodeType === 1 ? node : node.parentElement) as Element | null) : null
  const block = el?.closest('h1,h2,h3,h4,h5,h6,blockquote,p,div')
  blockTag.value = block && editorRef.value?.contains(block) ? block.tagName : ''
}

function exec(command, value = null) {
  if (sourceMode.value) return
  restoreSelection()
  document.execCommand(command, false, value)
  syncFromDom()
  refreshStates()
}

function runCommand(command) {
  exec(command)
}

function toggleBlock(tag) {
  const selection = window.getSelection()
  const node = selection?.anchorNode
  const el = node ? ((node.nodeType === 1 ? node : node.parentElement) as Element | null) : null
  const block = el?.closest('h1,h2,h3,h4,h5,h6,blockquote')
  exec('formatBlock', block?.tagName === tag ? 'P' : tag)
}

function insertHtml(html) {
  restoreSelection()
  const ok = document.execCommand('insertHTML', false, html)
  if (!ok && editorRef.value) editorRef.value.insertAdjacentHTML('beforeend', html)
  syncFromDom()
  refreshStates()
}

function insertTable() {
  const columns = Math.min(TABLE_LIMIT, Math.max(1, tableColumns.value))
  const rows = Math.min(TABLE_LIMIT, Math.max(1, tableRows.value))
  const headers = Array.from({ length: columns }, (_entry, index) => t('列 {p0}', { p0: index + 1 }))
  tableMenuOpen.value = false
  insertHtml(buildMailTableHtml({ columns, rows, headers }))
}

function insertImage(url, alt) {
  const safeUrl = String(url || '').replace(/"/g, '%22')
  const safeAlt = String(alt || '').replace(/[<>"]/g, '')
  insertHtml(`<img src="${safeUrl}" alt="${safeAlt}" style="max-width:100%;height:auto" /><p><br></p>`)
}

function clearFormat() {
  exec('removeFormat')
}

function pickImage() {
  rememberSelection()
  filePickerRef.value?.click()
}

function onFileChange(event) {
  const file = event.target?.files?.[0]
  filePickerRef.value?.reset()
  if (file) uploadAndInsert(file)
}

function onPaste(event) {
  const items = event.clipboardData?.items || []
  for (const item of items) {
    if (item.kind === 'file' && String(item.type || '').startsWith('image/')) {
      event.preventDefault()
      rememberSelection()
      const file = item.getAsFile()
      if (file) uploadAndInsert(file)
      return
    }
  }
}

async function uploadAndInsert(file) {
  if (!String(file?.type || '').startsWith('image/')) {
    showError(t('请选择图片文件'))
    return
  }
  if (uploading.value) {
    showInfo(t('图片正在上传，请稍候'))
    return
  }
  uploading.value = true
  try {
    const buffer = await file.arrayBuffer()
    const result = await imageHostUploadData({
      name: file.name || `image-${Date.now()}.png`,
      mime: file.type || 'image/png',
      data: new Uint8Array(buffer)
    })
    const url = result?.results?.find((entry) => entry?.success)?.url
    if (!result?.success || !url) {
      showError(t('图片上传失败：{p0}', { p0: result?.error || '' }))
      return
    }
    insertImage(url, file.name)
    showSuccess(t('图片已上传并插入'))
  } catch (error) {
    showError(t('图片上传失败：{p0}', { p0: error?.message || '' }))
  } finally {
    uploading.value = false
  }
}

function toggleSource() {
  if (sourceMode.value) {
    sourceMode.value = false
    nextTick(() => {
      if (editorRef.value) editorRef.value.innerHTML = props.modelValue || ''
      refreshEmpty()
    })
    return
  }
  rememberSelection()
  sourceMode.value = true
}

function onSelectionChange() {
  if (document.activeElement === editorRef.value) refreshStates()
}

watch(
  () => props.modelValue,
  (value) => {
    if (sourceMode.value || !editorRef.value) return
    if (document.activeElement === editorRef.value) return
    const next = value || ''
    if (editorRef.value.innerHTML !== next) {
      editorRef.value.innerHTML = next
      refreshEmpty()
    }
  }
)

function onDocumentPointerDown(event) {
  if (tableMenuOpen.value && !event.target.closest?.('.email-editor-table')) tableMenuOpen.value = false
}

onMounted(() => {
  if (editorRef.value) editorRef.value.innerHTML = props.modelValue || ''
  refreshEmpty()
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', onSelectionChange)
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
})
</script>

<style scoped lang="scss">
.email-editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.email-editor-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px 4px;
  background: var(--surface-muted);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
}

.email-editor-toolbar .is-active {
  color: var(--accent-color);
  background: color-mix(in srgb, var(--accent-color) 12%, transparent);
}

.email-editor-divider {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--border-color);
}

.email-editor-table {
  position: relative;
  display: inline-flex;
}

.email-editor-table-menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 1200;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  background: var(--surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-lg);
}

.email-editor-table-row {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.email-editor-table-row > span:first-child {
  min-width: 32px;
}

.email-editor-table-count {
  min-width: 20px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.email-editor-spacer {
  flex: 1;
}

.email-editor-file {
  display: none;
}

.email-editor-text {
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.email-editor-body {
  min-height: 220px;
  max-height: 420px;
  padding: 10px 12px;
  overflow: auto;
  font-size: var(--font-size-sm);
  line-height: 1.6;
  color: var(--text-primary);
  background: var(--surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  outline: none;
  word-break: break-word;
}

.email-editor-body:focus {
  border-color: var(--accent-color);
}

.email-editor-body.is-empty::before {
  content: attr(data-placeholder);
  color: var(--text-tertiary);
  pointer-events: none;
}

.email-editor-body :deep(table) {
  border-collapse: collapse;
}

.email-editor-body :deep(blockquote) {
  margin: 8px 0;
  padding-left: 10px;
  color: var(--text-secondary);
  border-left: 3px solid var(--border-color);
}

.email-editor-body :deep(img) {
  max-width: 100%;
  height: auto;
}
</style>
