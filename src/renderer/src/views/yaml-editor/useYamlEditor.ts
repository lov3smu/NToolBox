import { computed, onMounted, ref, watch } from 'vue'
import { useAutoDraft, usePaneResize, useSendReceiver, useToast } from '@/composables'
import * as yaml from 'js-yaml'
import { t } from '@/i18n'
import { escapeHtml, highlight, renderTree } from './yamlEditorUtils'
import { describeYamlError } from './yamlErrorMessages'

// YAML 编辑器页面状态：输入/输出、语法校验、格式化/压缩/转换、文件加载、发送与 AI 处理。
// 高亮与树形渲染在 yamlEditorUtils，js-yaml 错误本地化在 yamlErrorMessages。
export function useYamlEditor() {
  const { showSuccess, showError, showWarning, showInfo } = useToast()

  const sendMenu = ref({ show: false, x: 0, y: 0 })
  const sendResource = ref(null)
  const inlineAiVisible = ref(false)
  const inlineAiText = ref('')

  let inlineAiSelection = null

  const textareaRef = ref(null)
  const lineNumbersRef = ref(null)
  const highlightRef = ref(null)
  const outputTextareaRef = ref(null)
  const outputLineNumbersRef = ref(null)
  const outputHighlightRef = ref(null)
  const editorLayoutRef = ref(null)
  const {
    size: splitRatio,
    resizing: splitResizing,
    startResize: startSplitResize,
    onKeydown: onSplitKeydown
  } = usePaneResize({
    key: 'yamlEditorSplitRatio',
    initial: 50,
    min: 20,
    max: 80,
    unit: 'percent',
    direction: 'horizontal',
    container: () => editorLayoutRef.value
  })

  const yamlInput = ref('')
  const helpOpen = ref(false)
  const composing = ref(false)
  const { savedTime: draftSavedTime, ready: draftReady } = useAutoDraft('yaml', yamlInput, {
    onRestore: () => onInputChange()
  })
  const outputContent = ref('')
  const outputType = ref('yaml')
  const parsedData = ref(null)
  const statusText = ref(t('等待输入'))
  const statusClass = ref('status-error')
  const statusIcon = ref('')
  const errorDetail = ref('')
  const treeHtml = ref('')
  const highlightedInput = ref('')
  const highlightedOutput = ref('')
  const highlightError = ref(false)
  const highlightLoading = ref(false)
  let highlightSeq = 0

  const inputLines = computed(() => {
    if (!yamlInput.value) return 1
    return yamlInput.value.split('\n').length
  })

  const inputChars = computed(() => yamlInput.value.length)

  async function refreshHighlights() {
    const seq = ++highlightSeq
    const input = yamlInput.value
    const output = outputContent.value
    const outputLanguage = outputType.value === 'json' ? 'json' : 'yaml'
    highlightError.value = false
    highlightLoading.value = true
    try {
      const [inputHtml, outputHtml] = await Promise.all([highlight(input, 'yaml'), highlight(output, outputLanguage)])
      if (seq !== highlightSeq) return
      highlightedInput.value = inputHtml
      highlightedOutput.value = outputHtml
      highlightError.value = false
    } catch {
      if (seq !== highlightSeq) return
      highlightedInput.value = escapeHtml(input)
      highlightedOutput.value = escapeHtml(output)
      highlightError.value = true
    } finally {
      if (seq === highlightSeq) highlightLoading.value = false
    }
  }

  function retryHighlight() {
    void refreshHighlights()
  }

  watch([yamlInput, outputContent, outputType], () => {
    void refreshHighlights()
  })

  function syncScroll() {
    const textarea = textareaRef.value?.el
    if (!textarea) return
    if (lineNumbersRef.value) {
      lineNumbersRef.value.scrollTop = textarea.scrollTop
    }
    if (highlightRef.value) {
      highlightRef.value.scrollTop = textarea.scrollTop
      highlightRef.value.scrollLeft = textarea.scrollLeft
    }
  }

  function syncOutputScroll() {
    const textarea = outputTextareaRef.value?.el
    if (!textarea) return
    if (outputLineNumbersRef.value) {
      outputLineNumbersRef.value.scrollTop = textarea.scrollTop
    }
    if (outputHighlightRef.value) {
      outputHighlightRef.value.scrollTop = textarea.scrollTop
      outputHighlightRef.value.scrollLeft = textarea.scrollLeft
    }
  }

  const outputLines = computed(() => {
    if (!outputContent.value) return 1
    return outputContent.value.split('\n').length
  })

  const outputChars = computed(() => outputContent.value.length)

  function onInputChange() {
    errorDetail.value = ''
    if (!yamlInput.value.trim()) {
      statusText.value = t('YAML 内容不能为空')
      statusClass.value = 'status-error'
      parsedData.value = null
      outputContent.value = ''
      treeHtml.value = ''
      return
    }

    try {
      parsedData.value = yaml.load(yamlInput.value, {
        onWarning: (warning) => {
          errorDetail.value = describeYamlError(warning)
        }
      })

      statusText.value = t('YAML 格式正确')
      statusClass.value = 'status-valid'
      updateOutput()
    } catch (e) {
      parsedData.value = null
      statusText.value = t('YAML 格式错误')
      statusClass.value = 'status-error'
      errorDetail.value = describeYamlError(e)
      outputContent.value = ''
      treeHtml.value = ''
    }
  }

  function updateOutput() {
    if (!parsedData.value) {
      outputContent.value = ''
      treeHtml.value = ''
      return
    }

    if (outputType.value === 'yaml') {
      try {
        outputContent.value = yaml.dump(parsedData.value, {
          indent: 2,
          lineWidth: -1,
          noRefs: true,
          sortKeys: false
        })
      } catch (e) {
        outputContent.value = t('转换失败: {message}', { message: e.message })
      }
    } else if (outputType.value === 'json') {
      try {
        outputContent.value = JSON.stringify(parsedData.value, null, 2)
      } catch (e) {
        outputContent.value = t('转换失败: {message}', { message: e.message })
      }
    } else if (outputType.value === 'tree') {
      treeHtml.value = renderTree(parsedData.value)
    }
  }

  watch(outputType, () => {
    updateOutput()
  })

  function formatYaml() {
    if (!yamlInput.value.trim()) {
      showWarning(t('请输入 YAML 内容'))
      return
    }

    try {
      const data = yaml.load(yamlInput.value)
      yamlInput.value = yaml.dump(data, {
        indent: 2,
        lineWidth: -1,
        noRefs: true,
        sortKeys: false
      })
      onInputChange()
      showSuccess(t('格式化成功'))
    } catch (e) {
      showError(t('格式化失败: {message}', { message: describeYamlError(e) }))
    }
  }

  function compressYaml() {
    if (!yamlInput.value.trim()) {
      showWarning(t('请输入 YAML 内容'))
      return
    }

    try {
      const data = yaml.load(yamlInput.value)
      yamlInput.value = yaml
        .dump(data, {
          indent: 2,
          flowLevel: 0,
          condenseFlow: true,
          noRefs: true
        })
        .replace(/\n+/g, '\n')
      onInputChange()
      showSuccess(t('压缩成功'))
    } catch (e) {
      showError(t('压缩失败: {message}', { message: describeYamlError(e) }))
    }
  }

  function validateYaml() {
    if (!yamlInput.value.trim()) {
      statusText.value = t('YAML 内容不能为空')
      statusClass.value = 'status-error'
      showWarning(t('请输入 YAML 内容'))
      return
    }

    try {
      yaml.load(yamlInput.value)
      statusText.value = t('YAML 格式正确')
      statusClass.value = 'status-valid'
      errorDetail.value = ''
      showSuccess(t('校验通过，YAML 格式正确'))
    } catch (e) {
      statusText.value = t('YAML 格式错误')
      statusClass.value = 'status-error'
      const errorMsg = describeYamlError(e)
      errorDetail.value = errorMsg
      showError(t('校验失败: {message}', { message: errorMsg }))
    }
  }

  function yamlToJson() {
    if (!yamlInput.value.trim()) {
      showWarning(t('请输入 YAML 内容'))
      return
    }

    try {
      const data = yaml.load(yamlInput.value)
      outputType.value = 'json'
      outputContent.value = JSON.stringify(data, null, 2)
      showSuccess(t('转换成功'))
    } catch (e) {
      showError(t('转换失败: {message}', { message: describeYamlError(e) }))
    }
  }

  function clearInput() {
    yamlInput.value = ''
    outputContent.value = ''
    parsedData.value = null
    statusText.value = t('YAML 内容不能为空')
    statusClass.value = 'status-error'
    errorDetail.value = ''
    treeHtml.value = ''
    showInfo(t('已清空'))
  }

  function loadExample() {
    yamlInput.value = `# ${t('YAML 示例')}
server:
  host: localhost
  port: 8080
  ssl:
    enabled: true
    cert: /path/to/cert.pem

database:
  type: mysql
  host: 127.0.0.1
  port: 3306
  name: myapp
  credentials:
    username: admin
    password: secret123

features:
  - authentication
  - logging
  - caching

logging:
  level: info
  format: "%(time)s - %(level)s - %(message)s"

users:
  - name: alice
    roles: [admin, user]
    active: true
  - name: bob
    roles: [user]
    active: false

settings:
  timeout: 30
  retry_count: 3
  debug: false`
    onInputChange()
    showInfo(t('已加载示例'))
  }

  function loadFromFile() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.yaml,.yml'
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const reader = new FileReader()
      reader.onload = (event) => {
        yamlInput.value = String((event.target as FileReader).result || '')
        onInputChange()
        showInfo(t('已加载文件: {name}', { name: file.name }))
      }
      reader.onerror = () => {
        showError(t('读取文件失败'))
      }
      reader.readAsText(file)
    }
    input.click()
  }

  function copyOutput() {
    const content = outputType.value === 'tree' ? JSON.stringify(parsedData.value, null, 2) : outputContent.value
    if (!content) {
      showWarning(t('没有可复制的内容'))
      return
    }
    navigator.clipboard
      .writeText(content)
      .then(() => {
        showSuccess(t('已复制到剪贴板'))
      })
      .catch(() => {
        const textarea = document.createElement('textarea')
        textarea.value = content
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        try {
          document.execCommand('copy')
          showSuccess(t('已复制到剪贴板'))
        } catch {
          showError(t('复制失败，请手动复制'))
        }
        document.body.removeChild(textarea)
      })
  }

  function selectedInput() {
    const el = textareaRef.value?.el
    if (!el || el.selectionStart === el.selectionEnd) return ''
    return yamlInput.value.slice(el.selectionStart, el.selectionEnd)
  }

  function inputResource() {
    return { kind: 'text', title: t('YAML 数据'), text: selectedInput() || yamlInput.value }
  }

  function outputResource() {
    const content = outputType.value === 'tree' ? JSON.stringify(parsedData.value, null, 2) : outputContent.value
    return { kind: 'text', title: t('YAML 结果'), text: content || '' }
  }

  function openSendMenu(event, resource) {
    if (!resource?.text?.trim()) {
      showWarning(t('当前结果没有可发送的数据'))
      return
    }
    sendResource.value = resource
    const rect = event.currentTarget.getBoundingClientRect()
    sendMenu.value = { show: true, x: rect.right - 252, y: rect.bottom + 6 }
  }

  function onSendDone(target) {
    showSuccess(t('已发送到 {name}', { name: t(target.name) }))
  }

  function openInlineAi() {
    const el = textareaRef.value?.el
    const selected = selectedInput()
    const text = selected || yamlInput.value
    if (!text.trim()) {
      showWarning(t('没有可处理的内容'))
      return
    }
    inlineAiSelection = selected ? { start: el.selectionStart, end: el.selectionEnd } : null
    inlineAiText.value = text
    inlineAiVisible.value = true
  }

  function applyInlineAi(result) {
    const range = inlineAiSelection
    yamlInput.value = range ? yamlInput.value.slice(0, range.start) + result + yamlInput.value.slice(range.end) : result
    onInputChange()
  }

  onMounted(() => {
    loadExample()
  })

  useSendReceiver('/yaml-editor', draftReady, (resource) => {
    yamlInput.value = resource.text
    onInputChange()
  })

  return {
    sendMenu,
    sendResource,
    inlineAiVisible,
    inlineAiText,
    textareaRef,
    lineNumbersRef,
    highlightRef,
    outputTextareaRef,
    outputLineNumbersRef,
    outputHighlightRef,
    editorLayoutRef,
    splitRatio,
    splitResizing,
    startSplitResize,
    onSplitKeydown,
    yamlInput,
    helpOpen,
    composing,
    draftSavedTime,
    outputContent,
    outputType,
    parsedData,
    statusText,
    statusClass,
    statusIcon,
    errorDetail,
    treeHtml,
    inputLines,
    inputChars,
    highlightedInput,
    highlightedOutput,
    highlightError,
    highlightLoading,
    retryHighlight,
    syncScroll,
    syncOutputScroll,
    outputLines,
    outputChars,
    onInputChange,
    formatYaml,
    compressYaml,
    validateYaml,
    yamlToJson,
    clearInput,
    loadExample,
    loadFromFile,
    copyOutput,
    inputResource,
    outputResource,
    openSendMenu,
    onSendDone,
    openInlineAi,
    applyInlineAi
  }
}
