<template>
  <PageLayout tool-path="/json-parser">
    <template #actions>
      <AppButton icon size="sm" :title="t('格式化')" @click="formatJson">
        <AppIcon name="unfold-vertical" />
      </AppButton>
      <AppButton icon size="sm" :title="t('折叠全部')" @click="collapseAll">
        <AppIcon name="chevrons-down-up" />
      </AppButton>
      <AppButton icon size="sm" :title="t('展开全部')" @click="expandAll">
        <AppIcon name="chevrons-up-down" />
      </AppButton>
      <span class="toolbar-sep" />
      <AppButton icon size="sm" :title="t('压缩 JSON 并复制')" @click="copyMinified">
        <AppIcon name="fold-vertical" />
      </AppButton>
      <AppButton icon size="sm" :title="t('压缩转义 JSON 并复制')" @click="copyEscaped">
        <AppIcon name="quote" />
      </AppButton>
      <AppButton icon size="sm" :title="t('JSON 转 XML')" @click="convertToXml">
        <AppIcon name="code" />
      </AppButton>
      <span class="toolbar-sep" />
      <AppButton icon size="sm" :title="t('清空')" @click="clearInput">
        <AppIcon name="close" />
      </AppButton>
    </template>

    <div ref="pageBodyRef" class="page-body">
      <div class="panel editor-panel" :style="{ height: `${editorHeight}px` }">
        <div class="panel-header">
          <span class="panel-title">JSON</span>
          <div class="status-area">
            <span :class="['status', validationStatus]">{{ validationMessage }}</span>
            <span class="size-info">
              {{ t('{chars} 字符 · {lines} 行', { chars: inputSize, lines: lineCount }) }}
              <template v-if="draftSavedTime"> · {{ t('已自动保存 {time}', { time: draftSavedTime }) }}</template>
            </span>
          </div>
        </div>
        <div class="editor-wrapper">
          <div ref="lineNumbersRef" class="line-numbers">
            <div v-for="n in displayLineCount" :key="n" class="line-number">
              {{ n }}
            </div>
          </div>
          <div
            ref="editorRef"
            class="json-editor"
            contenteditable="true"
            spellcheck="false"
            @input="onEditorInput"
            @keydown="onKeyDown"
            @paste="onPaste"
            @contextmenu.prevent="showContextMenu"
            @scroll="syncScroll"
          />
        </div>
      </div>

      <SplitHandle
        orientation="horizontal"
        :resizing="splitResizing"
        :label="t('拖动调整 JSON 编辑区高度')"
        @pointerdown="startSplitResize"
        @keydown="onSplitKeydown"
      />

      <div class="panel jsonpath-panel">
        <div class="panel-header">
          <span class="panel-title">{{ t('JSONPath 查询') }}</span>
          <div class="panel-actions">
            <AppButton v-if="jsonPathResult !== null" size="sm" @click="copyJsonPathResult">
              {{ t('复制结果') }}
            </AppButton>
          </div>
        </div>
        <div class="panel-body">
          <div class="jsonpath-input-row">
            <AppInput
              v-model="jsonPathInput"
              type="text"
              class="jsonpath-input"
              :placeholder="t('输入 JSONPath 表达式，如：$.data.items[0].name')"
              @keydown.enter="executeJsonPath"
            />
            <AppButton variant="primary" @click="executeJsonPath">{{ t('查询') }}</AppButton>
          </div>
          <div class="jsonpath-hint">
            <span>{{ t('示例：') }}</span>
            <code @click="setJsonPath('$.')">$. {{ t('(根对象)') }}</code>
            <code @click="setJsonPath('$.*')">$.* {{ t('(所有子元素)') }}</code>
            <code @click="setJsonPath('$.data')">$.data {{ t('(指定属性)') }}</code>
            <code @click="setJsonPath('$.items[*]')">$.items[*] {{ t('(数组所有元素)') }}</code>
          </div>
          <div v-if="jsonPathResult !== null" class="jsonpath-result">
            <div class="result-label">{{ t('查询结果') }}</div>
            <pre class="result-content">{{ jsonPathResultDisplay }}</pre>
          </div>
        </div>
      </div>

      <div class="panel help-panel">
        <button type="button" class="panel-header help-toggle" :aria-expanded="helpOpen" @click="helpOpen = !helpOpen">
          <span class="panel-title">{{ t('JSONPath 语法说明') }}</span>
          <AppIcon name="chevron-down" class="help-caret" :class="{ open: helpOpen }" />
        </button>
        <div v-show="helpOpen" class="panel-body">
          <table class="syntax-table">
            <thead>
              <tr>
                <th>{{ t('语法') }}</th>
                <th>{{ t('说明') }}</th>
                <th>{{ t('示例') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>$</code></td>
                <td>{{ t('根对象') }}</td>
                <td>$.name</td>
              </tr>
              <tr>
                <td><code>.</code></td>
                <td>{{ t('子属性访问') }}</td>
                <td>$.data.name</td>
              </tr>
              <tr>
                <td><code>[]</code></td>
                <td>{{ t('数组索引或属性访问') }}</td>
                <td>$[0]、$['name']</td>
              </tr>
              <tr>
                <td><code>*</code></td>
                <td>{{ t('通配符，所有元素') }}</td>
                <td>$.*、$.items[*]</td>
              </tr>
              <tr>
                <td><code>..</code></td>
                <td>{{ t('递归下降') }}</td>
                <td>$..name</td>
              </tr>
              <tr>
                <td><code>[start:end]</code></td>
                <td>{{ t('数组切片') }}</td>
                <td>$[0:2]</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div
      v-if="contextMenu.show"
      v-clamp-viewport
      class="context-menu"
      role="menu"
      :style="{ top: contextMenu.y + 'px', left: contextMenu.x + 'px' }"
    >
      <div v-if="contextMenu.path" role="menuitem" class="context-menu-item" @click="copySelectedPath">
        {{ t('复制 JSONPath: {path}', { path: contextMenu.path }) }}
      </div>
      <div role="menuitem" class="context-menu-item" @click="copySelectedText">{{ t('复制选中内容') }}</div>
      <div class="context-menu-separator" role="separator" />
      <div role="menuitem" class="context-menu-item" @click="openInlineAi">{{ t('AI 处理选中内容') }}</div>
      <div role="menuitem" class="context-menu-item" @click="openSendMenu">{{ t('发送到…') }}</div>
      <div class="context-menu-separator" role="separator" />
      <div role="menuitem" class="context-menu-item" @click="formatJson">{{ t('格式化 JSON') }}</div>
      <div role="menuitem" class="context-menu-item" @click="compressJson">{{ t('压缩 JSON') }}</div>
    </div>

    <SendToMenu
      :visible="sendMenu.show"
      :x="sendMenu.x"
      :y="sendMenu.y"
      :resource="sendResource"
      exclude-path="/json-parser"
      @close="sendMenu.show = false"
      @sent="onSendDone"
    />

    <InlineAiDialog
      :visible="inlineAiVisible"
      :text="inlineAiText"
      context="code"
      :apply-label="t('替换选中内容')"
      @apply="applyInlineAi"
      @close="inlineAiVisible = false"
    />
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useAutoDraft, usePaneResize, useSendReceiver, useToast } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'
import SplitHandle from '@/components/SplitHandle.vue'
import PageLayout from '@/layouts/PageLayout.vue'
import { t } from '@/i18n'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
import InlineAiDialog from '@/components/InlineAiDialog.vue'
import SendToMenu from '@/components/SendToMenu.vue'
const { showSuccess, showError, showWarning } = useToast()

const jsonInput = ref('')
const { savedTime: draftSavedTime, ready: draftReady } = useAutoDraft('json', jsonInput, {
  onRestore: (text) => {
    renderHighlight(text)
    autoFormat()
  }
})
const pageBodyRef = ref(null)
const {
  size: editorHeight,
  resizing: splitResizing,
  startResize: startSplitResize,
  onKeydown: onSplitKeydown
} = usePaneResize({
  key: 'jsonParserEditorHeight',
  initial: Math.round(Math.min(460, Math.max(300, window.innerHeight * 0.48))),
  min: 220,
  max: () => Math.max(360, Math.min(900, window.innerHeight - 180)),
  unit: 'px',
  direction: 'vertical',
  container: () => pageBodyRef.value
})
const validationStatus = ref('')
const validationMessage = ref(t('等待输入'))
const jsonPathInput = ref('')
const jsonPathResult = ref(null)
const parsedJson = ref(null)
const collapsedPaths = ref(new Set())
const helpOpen = ref(false)
const displayLineCount = ref(1)
const foldMarkers = ref([])

const editorRef = ref(null)
const lineNumbersRef = ref(null)

const contextMenu = ref({
  show: false,
  x: 0,
  y: 0,
  path: '',
  selectedText: ''
})
const sendMenu = ref({ show: false, x: 0, y: 0 })
const sendResource = ref(null)
const inlineAiVisible = ref(false)
const inlineAiText = ref('')

let selectionRange = null
let inlineAiRange = null

const inputSize = computed(() => jsonInput.value.length)
const lineCount = computed(() => {
  if (!jsonInput.value) return 1
  return jsonInput.value.split('\n').length
})

const jsonPathResultDisplay = computed(() => {
  if (jsonPathResult.value === null) return ''
  if (typeof jsonPathResult.value === 'object') {
    return JSON.stringify(jsonPathResult.value, null, 2)
  }
  return String(jsonPathResult.value)
})

let formatTimeout = null
let isRendering = false
let lastRenderedText = ''

function onEditorInput() {
  if (isRendering) return
  const text = editorRef.value.innerText || ''
  jsonInput.value = text
  jsonPathResult.value = null

  clearTimeout(formatTimeout)
  formatTimeout = setTimeout(() => {
    autoFormat()
  }, 800)

  displayLineCount.value = editorRef.value.querySelectorAll('div')?.length || 1
}

function onKeyDown(e) {
  if (e.key === 'Tab') {
    e.preventDefault()
    document.execCommand('insertText', false, '  ')
  }
}

function onPaste(e) {
  e.preventDefault()
  const text = e.clipboardData
    .getData('text/plain')
    .replace(/[▼▶]/g, '')
    .replace(/\u200B/g, '')
  document.execCommand('insertText', false, text)
}

function autoFormat() {
  const input = jsonInput.value.trim()
  if (!input) {
    validationStatus.value = ''
    validationMessage.value = t('等待输入')
    parsedJson.value = null
    return
  }

  try {
    const parsed = JSON.parse(input)
    const formatted = JSON.stringify(parsed, null, 2)
    if (formatted !== jsonInput.value) {
      renderJson(formatted, parsed)
    }
    parsedJson.value = parsed
    validationStatus.value = 'valid'
    validationMessage.value = t('JSON 格式正确')
  } catch (e) {
    if (!parsedJson.value) {
      validationStatus.value = 'error'
      validationMessage.value = t('格式错误: {message}', { message: e.message })
    }
    renderHighlight(jsonInput.value)
  }
}

function renderJson(text) {
  if (!editorRef.value) return
  isRendering = true
  lastRenderedText = text

  foldMarkers.value = parseFoldMarkers(text)
  const html = highlightJsonWithFolds(text)
  editorRef.value.innerHTML = html
  jsonInput.value = text
  displayLineCount.value = text.split('\n').length

  nextTick(() => {
    isRendering = false
    bindFoldEvents()
  })
}

function renderHighlight(text) {
  if (!editorRef.value) return
  isRendering = true
  lastRenderedText = text

  foldMarkers.value = parseFoldMarkers(text)
  const html = highlightJsonWithFolds(text)
  editorRef.value.innerHTML = html
  displayLineCount.value = text.split('\n').length || 1

  nextTick(() => {
    isRendering = false
    bindFoldEvents()
  })
}

function parseFoldMarkers(text) {
  const markers = []
  const stack = []
  let line = 1

  for (let i = 0; i < text.length; i++) {
    const char = text[i]

    if (char === '\n') {
      line++
      continue
    }

    if (char === '{') {
      stack.push({ type: 'object', startLine: line, startPos: i, depth: stack.length })
    } else if (char === '[') {
      stack.push({ type: 'array', startLine: line, startPos: i, depth: stack.length })
    } else if (char === '}') {
      if (stack.length > 0 && stack[stack.length - 1].type === 'object') {
        const marker = stack.pop()
        if (marker.startLine !== line) {
          marker.endLine = line
          marker.endPos = i
          marker.id = `fold-${marker.startLine}-${marker.endLine}`
          markers.unshift(marker)
        }
      }
    } else if (char === ']') {
      if (stack.length > 0 && stack[stack.length - 1].type === 'array') {
        const marker = stack.pop()
        if (marker.startLine !== line) {
          marker.endLine = line
          marker.endPos = i
          marker.id = `fold-${marker.startLine}-${marker.endLine}`
          markers.unshift(marker)
        }
      }
    }
  }

  return markers.sort((a, b) => b.depth - a.depth)
}

function highlightJsonWithFolds(text) {
  const lines = text.split('\n')
  const lineStates = new Array(lines.length).fill('show')

  for (const marker of foldMarkers.value) {
    const isCollapsed = collapsedPaths.value.has(marker.id)
    if (isCollapsed) {
      for (let i = marker.startLine; i <= marker.endLine; i++) {
        lineStates[i - 1] = marker.id
      }
    }
  }

  const startLineMarkers = {}
  for (const marker of foldMarkers.value) {
    if (!startLineMarkers[marker.startLine]) {
      startLineMarkers[marker.startLine] = marker
    } else if (marker.depth < startLineMarkers[marker.startLine].depth) {
      startLineMarkers[marker.startLine] = marker
    }
  }

  let result = ''
  const collapsedShown = new Set()

  lines.forEach((line, lineIndex) => {
    const lineNum = lineIndex + 1
    const state = lineStates[lineIndex]

    if (state === 'show') {
      const marker = startLineMarkers[lineNum]
      if (marker && !collapsedPaths.value.has(marker.id)) {
        result += `<div class="fold-line" data-fold-id="${marker.id}">`
        result += `<span class="fold-toggle fold-open visible" data-fold-id="${marker.id}" title="${escapeHtml(
          t('点击折叠')
        )}"></span>`
        result += highlightLine(line)
        result += '</div>'
      } else {
        result += '<div>'
        result += '<span class="fold-toggle"></span>'
        result += highlightLine(line)
        result += '</div>'
      }
    } else {
      if (!collapsedShown.has(state)) {
        collapsedShown.add(state)
        const marker = foldMarkers.value.find((m) => m.id === state)
        if (marker) {
          result += `<div class="fold-line collapsed" data-fold-id="${marker.id}">`
          result += `<span class="fold-toggle fold-closed visible" data-fold-id="${marker.id}" title="${escapeHtml(
            t('点击展开')
          )}"></span>`
          result += `<span class="hl-${marker.type === 'object' ? 'brace' : 'bracket'}">${marker.type === 'object' ? '{' : '['}</span>`
          result += '<span class="fold-ellipsis">...</span>'
          result += `<span class="hl-${marker.type === 'object' ? 'brace' : 'bracket'}">${marker.type === 'object' ? '}' : ']'}</span>`
          result += '</div>'
        }
      }
    }
  })

  return result
}

function highlightLine(line) {
  let result = ''
  let i = 0

  while (i < line.length) {
    const char = line[i]

    if (char === '"') {
      const start = i
      i++
      while (i < line.length) {
        if (line[i] === '\\' && i + 1 < line.length) {
          i += 2
        } else if (line[i] === '"') {
          i++
          break
        } else {
          i++
        }
      }
      const str = line.substring(start, i)

      let j = i
      while (j < line.length && /\s/.test(line[j])) j++
      if (j < line.length && line[j] === ':') {
        result += `<span class="hl-key">${escapeHtml(str)}</span>`
      } else {
        result += `<span class="hl-string">${escapeHtml(str)}</span>`
      }
    } else if ((char >= '0' && char <= '9') || (char === '-' && i + 1 < line.length && /[0-9]/.test(line[i + 1]))) {
      const start = i
      if (char === '-') i++
      while (i < line.length && /[0-9.eE+-]/.test(line[i])) i++
      result += `<span class="hl-number">${escapeHtml(line.substring(start, i))}</span>`
    } else if (line.substring(i).startsWith('true')) {
      result += '<span class="hl-boolean">true</span>'
      i += 4
    } else if (line.substring(i).startsWith('false')) {
      result += '<span class="hl-boolean">false</span>'
      i += 5
    } else if (line.substring(i).startsWith('null')) {
      result += '<span class="hl-null">null</span>'
      i += 4
    } else if (char === '{' || char === '}') {
      result += `<span class="hl-brace">${char}</span>`
      i++
    } else if (char === '[' || char === ']') {
      result += `<span class="hl-bracket">${char}</span>`
      i++
    } else if (char === ':') {
      result += `<span class="hl-colon">${char}</span>`
      i++
    } else if (char === ',') {
      result += `<span class="hl-comma">${char}</span>`
      i++
    } else {
      result += escapeHtml(char)
      i++
    }
  }

  return result
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function bindFoldEvents() {
  if (!editorRef.value) return

  const toggles = editorRef.value.querySelectorAll('.fold-toggle.visible')
  toggles.forEach((toggle) => {
    toggle.onclick = (e) => {
      e.stopPropagation()
      const foldId = toggle.getAttribute('data-fold-id')
      if (!foldId) return
      if (collapsedPaths.value.has(foldId)) {
        collapsedPaths.value.delete(foldId)
      } else {
        collapsedPaths.value.add(foldId)
      }
      renderJson(lastRenderedText, parsedJson.value)
    }
  })
}

function formatJson() {
  const input = jsonInput.value.trim()
  if (!input) {
    showWarning(t('请输入 JSON 数据'))
    return
  }

  try {
    const parsed = JSON.parse(input)
    const formatted = JSON.stringify(parsed, null, 2)
    renderJson(formatted, parsed)
    parsedJson.value = parsed
    validationStatus.value = 'valid'
    validationMessage.value = t('JSON 格式正确')
    showSuccess(t('格式化成功'))
  } catch (e) {
    validationStatus.value = 'error'
    validationMessage.value = t('格式错误: {message}', { message: e.message })
    showError(t('JSON 格式错误'))
  }
}

function compressJson() {
  const input = jsonInput.value.trim()
  if (!input) {
    showWarning(t('请输入 JSON 数据'))
    return
  }

  try {
    const parsed = JSON.parse(input)
    const compressed = JSON.stringify(parsed)
    renderJson(compressed, parsed)
    parsedJson.value = parsed
    validationStatus.value = 'valid'
    validationMessage.value = t('JSON 格式正确')
    showSuccess(t('压缩成功'))
  } catch (e) {
    validationStatus.value = 'error'
    validationMessage.value = t('格式错误: {message}', { message: e.message })
    showError(t('JSON 格式错误'))
  }
}

function clearInput() {
  jsonInput.value = ''
  lastRenderedText = ''
  if (editorRef.value) editorRef.value.innerHTML = ''
  parsedJson.value = null
  validationStatus.value = ''
  validationMessage.value = t('等待输入')
  jsonPathResult.value = ''
  jsonPathInput.value = ''
  collapsedPaths.value.clear()
  foldMarkers.value = []
  displayLineCount.value = 1
  showSuccess(t('已清空'))
}

function collapseAll() {
  if (!parsedJson.value) {
    showWarning(t('请先输入有效的 JSON 数据'))
    return
  }
  if (foldMarkers.value.length === 0) {
    showWarning(t('没有可折叠的内容'))
    return
  }
  foldMarkers.value.forEach((marker) => {
    collapsedPaths.value.add(marker.id)
  })
  renderJson(lastRenderedText, parsedJson.value)
  showSuccess(t('已折叠全部'))
}

function expandAll() {
  if (!parsedJson.value) {
    showWarning(t('请先输入有效的 JSON 数据'))
    return
  }
  if (collapsedPaths.value.size === 0) {
    showWarning(t('没有折叠的内容'))
    return
  }
  collapsedPaths.value.clear()
  renderJson(lastRenderedText, parsedJson.value)
  showSuccess(t('已展开全部'))
}

async function copyMinified() {
  const input = jsonInput.value.trim()
  if (!input) {
    showWarning(t('请输入 JSON 数据'))
    return
  }

  try {
    const parsed = JSON.parse(input)
    const minified = JSON.stringify(parsed)
    const success = await copyToClipboard(minified)
    if (success) {
      showSuccess(t('已复制压缩 JSON'))
    } else {
      showError(t('复制失败'))
    }
  } catch {
    showError(t('JSON 格式错误'))
  }
}

async function copyEscaped() {
  const input = jsonInput.value.trim()
  if (!input) {
    showWarning(t('请输入 JSON 数据'))
    return
  }

  try {
    const parsed = JSON.parse(input)
    const minified = JSON.stringify(parsed)
    const escaped = JSON.stringify(minified)
    const success = await copyToClipboard(escaped)
    if (success) {
      showSuccess(t('已复制压缩转义 JSON'))
    } else {
      showError(t('复制失败'))
    }
  } catch {
    showError(t('JSON 格式错误'))
  }
}

async function convertToXml() {
  const input = jsonInput.value.trim()
  if (!input) {
    showWarning(t('请输入 JSON 数据'))
    return
  }

  try {
    const parsed = JSON.parse(input)
    const xml = jsonToXml(parsed, 'root')
    const success = await copyToClipboard(xml)
    if (success) {
      showSuccess(t('已复制 XML'))
    } else {
      showError(t('复制失败'))
    }
  } catch {
    showError(t('JSON 格式错误'))
  }
}

function jsonToXml(obj, rootName) {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n'

  function toXml(value, tagName) {
    if (value === null) return `<${tagName} xsi:nil="true"/>`
    if (typeof value === 'boolean' || typeof value === 'number') {
      return `<${tagName}>${value}</${tagName}>`
    }
    if (typeof value === 'string') {
      const escaped = value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
      return `<${tagName}>${escaped}</${tagName}>`
    }
    if (Array.isArray(value)) {
      return value.map((item) => toXml(item, tagName)).join('\n  ')
    }
    if (typeof value === 'object') {
      let inner = ''
      for (const key of Object.keys(value)) {
        const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_')
        inner += '\n  ' + toXml(value[key], safeKey)
      }
      return `<${tagName}>${inner}\n</${tagName}>`
    }
    return `<${tagName}>${String(value)}</${tagName}>`
  }

  xml += toXml(obj, rootName)
  return xml
}

function syncScroll() {
  if (lineNumbersRef.value && editorRef.value) {
    lineNumbersRef.value.scrollTop = editorRef.value.scrollTop
  }
}

function showContextMenu(event) {
  const selection = window.getSelection()
  const selectedText = selection.toString()

  let path = ''
  selectionRange = null
  if (editorRef.value && selection.rangeCount > 0 && lastRenderedText) {
    const range = selection.getRangeAt(0)
    const startPos = getTextPosition(editorRef.value, range.startContainer, range.startOffset)
    path = findJsonPathAtPosition(lastRenderedText, startPos)
    if (selectedText) {
      selectionRange = {
        start: startPos,
        end: getTextPosition(editorRef.value, range.endContainer, range.endOffset)
      }
    }
  }

  contextMenu.value = {
    show: true,
    x: event.clientX,
    y: event.clientY,
    path: path,
    selectedText: selectedText
  }
}

function openSendMenu() {
  const text = contextMenu.value.selectedText || lastRenderedText
  if (!text.trim()) {
    showWarning(t('当前结果没有可发送的数据'))
    return
  }
  sendResource.value = { kind: 'text', title: t('JSON 数据'), text }
  sendMenu.value = { show: true, x: contextMenu.value.x, y: contextMenu.value.y }
  contextMenu.value.show = false
}

function onSendDone(target) {
  showSuccess(t('已发送到 {name}', { name: t(target.name) }))
}

function openInlineAi() {
  const text = contextMenu.value.selectedText || lastRenderedText
  if (!text.trim()) {
    showWarning(t('没有可处理的内容'))
    return
  }
  inlineAiText.value = text
  inlineAiRange = contextMenu.value.selectedText ? selectionRange : null
  contextMenu.value.show = false
  inlineAiVisible.value = true
}

function applyInlineAi(result) {
  const range = inlineAiRange
  const full = lastRenderedText
  const next = range && range.end > range.start ? full.slice(0, range.start) + result + full.slice(range.end) : result
  renderJson(next)
  jsonPathResult.value = null
  autoFormat()
}

function getTextPosition(root, node, offset) {
  let pos = 0
  const divs = root.querySelectorAll('div')

  for (const div of divs) {
    const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT, null, false)
    while (walker.nextNode()) {
      if (walker.currentNode === node) {
        return pos + offset
      }
      pos += walker.currentNode.length
    }
    pos += 1
  }

  return 0
}

function findJsonPathAtPosition(text, pos) {
  if (!parsedJson.value) return ''

  const pathStack = []
  let i = 0

  while (i < text.length) {
    const char = text[i]

    if (char === '{') {
      pathStack.push({ type: 'object', key: null })
      i++
    } else if (char === '[') {
      pathStack.push({ type: 'array', index: 0 })
      i++
    } else if (char === '}') {
      pathStack.pop()
      i++
    } else if (char === ']') {
      pathStack.pop()
      i++
    } else if (char === ',') {
      for (let j = pathStack.length - 1; j >= 0; j--) {
        if (pathStack[j].type === 'array') {
          pathStack[j].index++
          break
        } else if (pathStack[j].type === 'object') {
          pathStack[j].key = null
          break
        }
      }
      i++
    } else if (char === '"') {
      const start = i
      i++
      while (i < text.length) {
        if (text[i] === '\\' && i + 1 < text.length) {
          i += 2
        } else if (text[i] === '"') {
          i++
          break
        } else {
          i++
        }
      }
      const strEnd = i

      while (i < text.length && /\s/.test(text[i])) i++

      if (pos >= start && pos < strEnd) {
        const afterColon = i < text.length && text[i] === ':'
        if (afterColon) {
          const key = text.substring(start + 1, strEnd - 1)
          for (let k = pathStack.length - 1; k >= 0; k--) {
            if (pathStack[k].type === 'object') {
              pathStack[k].key = key
              break
            }
          }
        } else {
          findPrecedingKeySimple(text, strEnd, pathStack)
        }
        break
      }

      if (i < text.length && text[i] === ':') {
        const key = text.substring(start + 1, strEnd - 1)
        for (let k = pathStack.length - 1; k >= 0; k--) {
          if (pathStack[k].type === 'object') {
            pathStack[k].key = key
            break
          }
        }
        i++
      }
    } else if (/[0-9-]/.test(char)) {
      const start = i
      if (char === '-') i++
      while (i < text.length && /[0-9.eE+-]/.test(text[i])) i++
      if (pos >= start && pos < i) {
        findPrecedingKeySimple(text, i, pathStack)
        break
      }
    } else if (text.substring(i).startsWith('true')) {
      const end = i + 4
      if (pos >= i && pos < end) {
        findPrecedingKeySimple(text, end, pathStack)
        break
      }
      i += 4
    } else if (text.substring(i).startsWith('false')) {
      const end = i + 5
      if (pos >= i && pos < end) {
        findPrecedingKeySimple(text, end, pathStack)
        break
      }
      i += 5
    } else if (text.substring(i).startsWith('null')) {
      const end = i + 4
      if (pos >= i && pos < end) {
        findPrecedingKeySimple(text, end, pathStack)
        break
      }
      i += 4
    } else {
      i++
    }

    if (i >= pos && char !== '"' && char !== '{' && char !== '[') {
      break
    }
  }

  if (pathStack.length === 0) return '$'

  let path = '$'
  for (const item of pathStack) {
    if (item.type === 'object' && item.key) {
      path += '.' + item.key
    } else if (item.type === 'array') {
      path += '[' + item.index + ']'
    }
  }

  return path
}

function findPrecedingKeySimple(text, valueEnd, pathStack) {
  let i = valueEnd - 1

  while (i >= 0 && /\s/.test(text[i])) i--
  if (i < 0) return

  if (text[i] === '"') {
    i--
    while (i >= 0) {
      if (text[i] === '\\' && i > 0) {
        i -= 2
      } else if (text[i] === '"') {
        i--
        break
      } else {
        i--
      }
    }
  }

  while (i >= 0 && /\s/.test(text[i])) i--
  if (i < 0) return

  if (text[i] !== ':') return

  i--
  while (i >= 0 && /\s/.test(text[i])) i--
  if (i < 0 || text[i] !== '"') return

  const keyEnd = i
  i--
  while (i >= 0) {
    if (text[i] === '\\' && i > 0) {
      i -= 2
    } else if (text[i] === '"') {
      break
    } else {
      i--
    }
  }
  if (i < 0) return

  const key = text.substring(i + 1, keyEnd)
  for (let j = pathStack.length - 1; j >= 0; j--) {
    if (pathStack[j].type === 'object') {
      pathStack[j].key = key
      break
    }
  }
}

async function copySelectedPath() {
  if (!contextMenu.value.path) {
    showError(t('无法获取路径'))
    return
  }
  const success = await copyToClipboard(contextMenu.value.path)
  if (success) {
    showSuccess(t('已复制路径'))
  } else {
    showError(t('复制失败'))
  }
  hideContextMenu()
}

async function copySelectedText() {
  if (!contextMenu.value.selectedText) {
    showWarning(t('没有选中内容'))
    return
  }
  const success = await copyToClipboard(contextMenu.value.selectedText)
  if (success) {
    showSuccess(t('已复制内容'))
  } else {
    showError(t('复制失败'))
  }
  hideContextMenu()
}

function hideContextMenu() {
  contextMenu.value.show = false
}

function setJsonPath(path) {
  jsonPathInput.value = path
  executeJsonPath()
}

function executeJsonPath() {
  if (!parsedJson.value) {
    showWarning(t('请先输入有效的 JSON 数据'))
    return
  }

  const path = jsonPathInput.value.trim()
  if (!path) {
    showWarning(t('请输入 JSONPath 表达式'))
    return
  }

  try {
    const result = evaluateJsonPath(parsedJson.value, path)
    jsonPathResult.value = result
    showSuccess(t('查询成功'))
  } catch (e) {
    jsonPathResult.value = null
    showError(t('查询失败: {message}', { message: e.message }))
  }
}

function evaluateJsonPath(obj, path) {
  if (!path.startsWith('$')) {
    throw new Error(t('JSONPath 必须以 $ 开头'))
  }

  path = path.substring(1)

  if (path === '' || path === '.') {
    return obj
  }

  const tokens = tokenizeJsonPath(path)
  let current = obj

  for (const token of tokens) {
    if (current === null || current === undefined) {
      return undefined
    }

    if (token.type === 'property') {
      if (typeof current !== 'object' || current === null) {
        return undefined
      }
      current = current[token.value]
    } else if (token.type === 'index') {
      if (!Array.isArray(current)) {
        return undefined
      }
      current = current[token.value]
    } else if (token.type === 'wildcard') {
      if (Array.isArray(current)) {
        return current
      } else if (typeof current === 'object' && current !== null) {
        return Object.values(current)
      }
      return undefined
    } else if (token.type === 'slice') {
      if (!Array.isArray(current)) {
        return undefined
      }
      const [start, end] = token.value
      current = current.slice(start, end)
    } else if (token.type === 'recursive') {
      const results = []
      recursiveSearch(current, token.value, results)
      return results
    }
  }

  return current
}

function tokenizeJsonPath(path) {
  const tokens = []
  let i = 0

  while (i < path.length) {
    if (path[i] === '.') {
      i++
      if (path[i] === '.') {
        i++
        let propName = ''
        while (i < path.length && path[i] !== '.' && path[i] !== '[') {
          propName += path[i]
          i++
        }
        tokens.push({ type: 'recursive', value: propName })
      } else if (path[i] === '*') {
        i++
        tokens.push({ type: 'wildcard' })
      } else {
        let propName = ''
        while (i < path.length && path[i] !== '.' && path[i] !== '[') {
          propName += path[i]
          i++
        }
        if (propName) {
          tokens.push({ type: 'property', value: propName })
        }
      }
    } else if (path[i] === '[') {
      i++
      if (path[i] === '*') {
        i++
        if (path[i] === ']') i++
        tokens.push({ type: 'wildcard' })
      } else if (path[i] === "'") {
        i++
        let propName = ''
        while (i < path.length && path[i] !== "'") {
          propName += path[i]
          i++
        }
        i++
        if (path[i] === ']') i++
        tokens.push({ type: 'property', value: propName })
      } else if (path[i] === '"') {
        i++
        let propName = ''
        while (i < path.length && path[i] !== '"') {
          propName += path[i]
          i++
        }
        i++
        if (path[i] === ']') i++
        tokens.push({ type: 'property', value: propName })
      } else {
        let numStr = ''
        while (i < path.length && /[0-9:]/.test(path[i])) {
          numStr += path[i]
          i++
        }
        if (path[i] === ']') i++

        if (numStr.includes(':')) {
          const parts = numStr.split(':')
          const start = parts[0] ? parseInt(parts[0]) : 0
          const end = parts[1] ? parseInt(parts[1]) : undefined
          tokens.push({ type: 'slice', value: [start, end] })
        } else {
          tokens.push({ type: 'index', value: parseInt(numStr) })
        }
      }
    } else {
      i++
    }
  }

  return tokens
}

function recursiveSearch(obj, propName, results) {
  if (typeof obj !== 'object' || obj === null) return

  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (propName === '' || propName === '*') {
        results.push(item)
      }
      recursiveSearch(item, propName, results)
    }
  } else {
    if (propName === '' || propName === '*') {
      results.push(...Object.values(obj))
    } else if (Object.prototype.hasOwnProperty.call(obj, propName)) {
      results.push(obj[propName])
    }
    for (const key in obj) {
      recursiveSearch(obj[key], propName, results)
    }
  }
}

async function copyJsonPathResult() {
  if (jsonPathResult.value === null) {
    showWarning(t('没有可复制的结果'))
    return
  }
  const text =
    typeof jsonPathResult.value === 'object'
      ? JSON.stringify(jsonPathResult.value, null, 2)
      : String(jsonPathResult.value)
  const success = await copyToClipboard(text)
  if (success) {
    showSuccess(t('已复制到剪贴板'))
  } else {
    showError(t('复制失败'))
  }
}

function handleClickOutside(e) {
  if (contextMenu.value.show && !e.target.closest('.context-menu')) {
    hideContextMenu()
  }
}

function handleKeydown(e) {
  if (e.key === 'Escape' && contextMenu.value.show) {
    hideContextMenu()
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  document.addEventListener('keydown', handleKeydown)
})

useSendReceiver('/json-parser', draftReady, (resource) => {
  nextTick(() => {
    renderJson(resource.text)
    autoFormat()
  })
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  document.removeEventListener('keydown', handleKeydown)
  clearTimeout(formatTimeout)
})
</script>

<style scoped>
.page-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.page-body > .panel {
  margin-top: 0;
}

.editor-panel {
  min-height: 220px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.editor-wrapper {
  flex: 1;
  display: flex;
  min-height: 0;
  overflow: hidden;
  background: var(--surface);
}

.line-numbers {
  width: 52px;
  flex-shrink: 0;
  padding: 12px 0;
  background: var(--surface-muted);
  border-right: 1px solid var(--border-color);
  overflow-y: hidden;
  font-family: var(--font-mono);
  font-size: var(--font-size-dense);
  line-height: 1.6;
  color: var(--text-tertiary);
  text-align: right;
  user-select: none;
}

.line-number {
  padding: 0 8px;
}

.json-editor {
  flex: 1;
  padding: 12px;
  font-family: var(--font-mono);
  font-size: var(--font-size-dense);
  line-height: 1.6;
  background: var(--surface);
  color: var(--text-primary);
  overflow: auto;
  outline: none;
  border: none;
}

.status-area {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

.status {
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font-size: var(--font-size-sm);
  line-height: 18px;
}

.status.valid {
  background: rgba(var(--success-rgb), 0.1);
  color: var(--success-darker);
}

.status.error {
  background: rgba(var(--error-rgb), 0.1);
  color: var(--error-darker);
}

.size-info {
  font-size: var(--font-size-sm);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.jsonpath-panel,
.help-panel {
  flex-shrink: 0;
}

.jsonpath-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.jsonpath-input {
  flex: 1;
  font-family: var(--font-mono);
}

.jsonpath-hint {
  margin-top: 10px;
  display: flex;
  gap: 6px;
  align-items: center;
  font-size: var(--font-size-sm);
  color: var(--text-tertiary);
  flex-wrap: wrap;
}

.jsonpath-hint code {
  padding: 1px 6px;
  background: var(--surface-muted);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xs);
  cursor: pointer;
  color: var(--text-secondary);
  font-family: var(--font-mono);
  transition:
    border-color 0.15s,
    color 0.15s;
}

.jsonpath-hint code:hover {
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.jsonpath-result {
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--surface-muted);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
}

.result-label {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: 6px;
}

.result-content {
  margin: 0;
  padding: 8px 10px;
  max-height: 220px;
  overflow: auto;
  background: var(--surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
  font-size: var(--font-size-sm);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--text-primary);
}

.syntax-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-size-sm);
}

.syntax-table th,
.syntax-table td {
  padding: 6px 10px;
  border-bottom: 1px solid var(--border-color);
  text-align: left;
}

.syntax-table th {
  background: var(--surface-muted);
  font-weight: 600;
  color: var(--text-secondary);
}

.syntax-table tbody tr:last-child td {
  border-bottom: none;
}

.syntax-table code {
  padding: 1px 5px;
  background: var(--surface-muted);
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
  color: var(--text-primary);
}

.context-menu {
  position: fixed;
  background: var(--surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  padding: 4px 0;
  min-width: 180px;
  z-index: 2000;
}

.context-menu-item {
  padding: 10px 16px;
  font-size: var(--font-size-dense);
  cursor: pointer;
  transition: background 0.15s;
}

.context-menu-item:hover {
  background: rgba(var(--accent-rgb), 0.08);
}

.context-menu-separator {
  height: 1px;
  background: var(--border-color);
  margin: 4px 0;
}
</style>

<style>
.json-editor .hl-key {
  color: var(--json-key);
}

.json-editor .hl-string {
  color: var(--json-string);
}

.json-editor .hl-number {
  color: var(--json-number);
}

.json-editor .hl-boolean {
  color: var(--json-boolean);
}

.json-editor .hl-null {
  color: var(--json-null);
}

.json-editor .hl-brace {
  color: var(--json-punct);
  font-weight: bold;
}

.json-editor .hl-bracket {
  color: var(--json-punct);
  font-weight: bold;
}

.json-editor .hl-colon {
  color: var(--json-punct);
}

.json-editor .hl-comma {
  color: var(--json-punct);
}

.json-editor .fold-toggle {
  position: absolute;
  left: -20px;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--json-muted);
  cursor: pointer;
  user-select: none;
  font-size: var(--font-size-xs);
  border-radius: var(--radius-xs);
  opacity: 0;
  transition: opacity 0.2s;
  z-index: 1;
}

.json-editor div:hover .fold-toggle {
  opacity: 1;
}

.json-editor .fold-toggle.visible {
  opacity: 1;
}

.json-editor .fold-toggle::before {
  display: block;
  width: 16px;
  height: 16px;
  line-height: 16px;
  text-align: center;
  content: '▶';
  font-size: var(--font-size-xs);
}

.json-editor .fold-toggle.fold-open::before {
  transform: rotate(90deg);
}

.json-editor .fold-toggle.fold-closed::before {
  transform: rotate(0deg);
}

.json-editor .fold-toggle:hover {
  background: rgba(var(--accent-rgb), 0.15);
  color: var(--accent-color);
}

.json-editor .fold-line {
  position: relative;
}

.json-editor .fold-line.collapsed {
  background: rgba(var(--primary-rgb), 0.05);
  border-radius: var(--radius-xs);
}

.json-editor .fold-ellipsis {
  color: var(--json-muted);
  font-style: italic;
  padding: 0 2px;
}

.json-editor div {
  white-space: pre;
  min-height: 1.6em;
  position: relative;
  margin-left: 24px;
}
</style>
