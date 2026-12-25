import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useAutoDraft, usePaneResize, useSendReceiver, useToast } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'
import { t } from '@/i18n'
import { findJsonPathAtPosition, highlightJsonWithFolds, jsonToXml, parseFoldMarkers } from './jsonTreeUtils'
import { evaluateJsonPath } from './jsonPathQuery'

// JSON 解析器页面：编辑区状态、高亮/折叠渲染、JSONPath 查询与各类操作。
// 纯折叠、高亮、路径扫描与 JSONPath 求值逻辑在 jsonTreeUtils / jsonPathQuery 中。
export function useJsonParser() {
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
  const foldMarkers = ref<any[]>([])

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
      parsedJson.value = null
      validationStatus.value = 'error'
      validationMessage.value = t('格式错误: {message}', { message: e.message })
      renderHighlight(jsonInput.value)
    }
  }

  function foldToggleLabels() {
    return { fold: t('点击折叠'), expand: t('点击展开') }
  }

  function renderJson(text, _parsed?: any) {
    if (!editorRef.value) return
    isRendering = true
    lastRenderedText = text

    foldMarkers.value = parseFoldMarkers(text)
    const html = highlightJsonWithFolds(text, foldMarkers.value, collapsedPaths.value, foldToggleLabels())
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
    const html = highlightJsonWithFolds(text, foldMarkers.value, collapsedPaths.value, foldToggleLabels())
    editorRef.value.innerHTML = html
    displayLineCount.value = text.split('\n').length || 1

    nextTick(() => {
      isRendering = false
      bindFoldEvents()
    })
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
      parsedJson.value = null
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
      parsedJson.value = null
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
      path = findJsonPathAtPosition(lastRenderedText, startPos, parsedJson.value)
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
      const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        if (walker.currentNode === node) {
          return pos + offset
        }
        pos += (walker.currentNode as Text).length
      }
      pos += 1
    }

    return 0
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
      const result = evaluateJsonPath(parsedJson.value, path, t('JSONPath 必须以 $ 开头'))
      jsonPathResult.value = result
      showSuccess(t('查询成功'))
    } catch (e) {
      jsonPathResult.value = null
      showError(t('查询失败: {message}', { message: e.message }))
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

  return {
    pageBodyRef,
    editorHeight,
    splitResizing,
    startSplitResize,
    onSplitKeydown,
    editorRef,
    lineNumbersRef,
    jsonInput,
    draftSavedTime,
    validationStatus,
    validationMessage,
    inputSize,
    lineCount,
    displayLineCount,
    helpOpen,
    contextMenu,
    sendMenu,
    sendResource,
    inlineAiVisible,
    inlineAiText,
    jsonPathInput,
    jsonPathResult,
    jsonPathResultDisplay,
    onEditorInput,
    onKeyDown,
    onPaste,
    syncScroll,
    showContextMenu,
    formatJson,
    compressJson,
    clearInput,
    collapseAll,
    expandAll,
    copyMinified,
    copyEscaped,
    convertToXml,
    copySelectedPath,
    copySelectedText,
    openSendMenu,
    onSendDone,
    openInlineAi,
    applyInlineAi,
    setJsonPath,
    executeJsonPath,
    copyJsonPathResult
  }
}
