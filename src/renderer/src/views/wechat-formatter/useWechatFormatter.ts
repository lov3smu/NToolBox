import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { usePaneResize, useToast } from '@/composables'
import { chat, copyRichText, draftImport, draftList, draftRemove, draftSave, getConfig, openExternal } from '@/ipc'
import { copyToClipboard } from '@/utils/clipboard'
import { formatDateTime } from '@/utils/format'
import { renderWechatArticle } from '@/utils/wechatFormatter'
import { ensureDiagramsRendered } from '@/utils/wechatMarkdown'
import { getLocale, t } from '@/i18n'
import {
  CODE_THEMES,
  DEFAULT_WECHAT_PREFS,
  WECHAT_BLOCK_SPACINGS,
  WECHAT_FONTS,
  WECHAT_FONT_SIZES,
  WECHAT_HEADING_STYLES,
  WECHAT_LEGENDS,
  WECHAT_LINE_HEIGHTS,
  WECHAT_LINK_COLORS,
  WECHAT_PREVIEW_WIDTHS,
  WECHAT_QUOTE_BACKGROUNDS,
  WECHAT_THEMES,
  normalizeWechatPrefs,
  resolveWechatTheme
} from '@/utils/wechatThemes'
import { AI_ACTIONS, EXAMPLE, PREFS_KEY, VIEW_MODES } from './wechatFormatterPresets'
import {
  DRAFT_KEY,
  DRAFTS_KEY,
  compressImage,
  downloadFile,
  readLegacyDrafts,
  withLocalizedArticleHtml
} from './wechatFormatterUtils'

export function useWechatFormatter() {
  const { showSuccess, showError, showInfo } = useToast()

  const moreActions = computed(() => [
    { key: 'copyMarkdown', label: t('复制 Markdown'), icon: 'copy' },
    { key: 'exportHtml', label: t('导出 HTML'), icon: 'download' },
    { key: 'import', label: t('导入'), icon: 'upload' },
    { key: 'example', label: t('示例'), icon: 'file-text' },
    { key: 'clear', label: t('清空'), icon: 'trash', danger: true }
  ])

  function onMoreAction(action) {
    if (action.key === 'copyMarkdown') copyMarkdown()
    else if (action.key === 'exportHtml') exportHtml()
    else if (action.key === 'import') triggerImport()
    else if (action.key === 'example') loadExample()
    else if (action.key === 'clear') clearVisible.value = true
  }

  const editorRef = ref(null)
  const previewScrollRef = ref(null)
  const fileInputRef = ref(null)
  const imageInputRef = ref(null)
  const clearVisible = ref(false)
  const viewMode = ref('split')
  const syncScroll = ref(true)
  const content = ref('')
  const articleHtml = ref('')
  const articleText = ref('')
  const headings = ref<any[]>([])
  const outlineVisible = ref(false)
  const savedAt = ref(0)
  const cursor = ref({ line: 1, column: 1, selected: 0, totalLines: 1 })
  const styleVisible = ref(false)
  const draftsVisible = ref(false)
  const drafts = ref<any[]>([])
  const aiVisible = ref(false)
  const aiScope = ref('selection')
  const aiAction = ref('polish')
  const aiInstruction = ref('')
  const aiResult = ref('')
  const aiError = ref('')
  const aiLoading = ref(false)
  const aiModelLabel = ref('')
  const mermaidPending = ref(false)
  const renderPending = ref(false)
  const renderError = ref('')

  const workbenchRef = ref(null)
  const splitMedia = window.matchMedia('(max-width: 1100px)')
  const splitDirection = ref(splitMedia.matches ? 'vertical' : 'horizontal')
  const {
    size: splitRatio,
    resizing: splitResizing,
    startResize: startSplitResize,
    onKeydown: onSplitKeydown
  } = usePaneResize({
    key: 'wechatSplitRatio',
    initial: 50,
    min: 20,
    max: 80,
    unit: 'percent',
    direction: () => splitDirection.value,
    container: () => workbenchRef.value
  })

  function syncSplitDirection() {
    splitDirection.value = splitMedia.matches ? 'vertical' : 'horizontal'
  }

  const themes = WECHAT_THEMES
  const fontSizes = WECHAT_FONT_SIZES
  const lineHeights = WECHAT_LINE_HEIGHTS
  const fonts = WECHAT_FONTS
  const viewModes = VIEW_MODES
  const blockSpacings = WECHAT_BLOCK_SPACINGS
  const headingStyles = WECHAT_HEADING_STYLES
  const linkColors = WECHAT_LINK_COLORS
  const quoteBackgrounds = WECHAT_QUOTE_BACKGROUNDS
  const previewWidths = WECHAT_PREVIEW_WIDTHS
  const legends = WECHAT_LEGENDS
  const codeThemes = CODE_THEMES
  // Keep raw instructions for the AI request; translate them only for display
  const aiActions = AI_ACTIONS.map((action) => ({
    ...action,
    instructionPreview: action.instruction ? t(action.instruction) : ''
  }))

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null')
      return normalizeWechatPrefs(saved)
    } catch {
      return normalizeWechatPrefs(null)
    }
  }

  const prefs = ref<any>(loadPrefs())
  const activeTheme = computed(() => resolveWechatTheme(prefs.value))
  const currentAiAction = computed(() => aiActions.find((action) => action.id === aiAction.value) || aiActions[0])
  const widthLabel = computed(() =>
    t(previewWidths.find((item) => item.id === prefs.value.previewWidth)?.name || t('自适应'))
  )

  const themeOptions = computed(() => themes.map((theme) => ({ value: theme.id, label: t(theme.name) })))
  const fontSizeOptions = computed(() => fontSizes.map((size) => ({ value: size, label: `${size}px` })))
  const lineHeightOptions = computed(() => lineHeights.map((value) => ({ value, label: value.toFixed(2) })))
  const fontOptions = computed(() => fonts.map((font) => ({ value: font.id, label: t(font.name) })))
  const previewWidthOptions = computed(() => previewWidths.map((item) => ({ value: item.id, label: t(item.name) })))
  const blockSpacingOptions = computed(() => blockSpacings.map((value) => ({ value, label: `${value.toFixed(2)}×` })))
  const headingStyleOptions = computed(() => headingStyles.map((item) => ({ value: item.id, label: t(item.name) })))
  const linkColorOptions = computed(() => linkColors.map((item) => ({ value: item.id, label: item.name })))
  const quoteBgOptions = computed(() => quoteBackgrounds.map((item) => ({ value: item.id, label: item.name })))
  const codeThemeOptions = computed(() => codeThemes.map((item) => ({ value: item.id, label: item.name })))
  const legendOptions = computed(() => legends.map((item) => ({ value: item.id, label: item.name })))

  const stats = computed(() => {
    const text = content.value
    const chars = text.replace(/\s/g, '').length
    const cjk = (text.match(/[\u3400-\u9fff]/g) || []).length
    const words = (text.match(/[A-Za-z0-9_]+/g) || []).length
    const units = cjk + words
    return {
      chars,
      lines: text ? text.split('\n').length : 1,
      minutes: units === 0 ? 0 : Math.max(1, Math.ceil(units / 300))
    }
  })

  const savedTime = computed(() => {
    if (!savedAt.value) return ''
    return new Date(savedAt.value).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })
  })

  function articleLabels() {
    return {
      tocEmpty: t('暂无标题'),
      diagrams: {
        failed: t('Mermaid 图表渲染失败，请检查语法'),
        loading: t('Mermaid 图表加载中…')
      }
    }
  }

  let renderTimer = null
  let saveTimer = null
  let renderSeq = 0
  let diagramSeq = 0
  let lastRender = null

  async function renderNow() {
    const seq = ++renderSeq
    const source = content.value
    const prefsSnapshot = JSON.stringify(prefs.value)
    if (!content.value.trim()) {
      articleHtml.value = ''
      articleText.value = ''
      headings.value = []
      lastRender = null
      mermaidPending.value = false
      renderPending.value = false
      renderError.value = ''
      return seq
    }
    const labels = articleLabels()
    renderPending.value = true
    renderError.value = ''
    try {
      const result = await renderWechatArticle(source, prefs.value, labels)
      if (seq !== renderSeq || source !== content.value || prefsSnapshot !== JSON.stringify(prefs.value)) return seq
      articleHtml.value = withLocalizedArticleHtml(result.html, labels)
      articleText.value = result.text
      headings.value = result.headings || []
      lastRender = result
      mermaidPending.value = result.diagrams.length > 0
      if (result.highlightFailed || result.mathFailed) renderError.value = t('加载失败')
    } catch {
      if (seq !== renderSeq) return seq
      renderError.value = t('加载失败')
    } finally {
      if (seq === renderSeq) renderPending.value = false
    }
    return seq
  }

  async function renderDiagrams() {
    const result = lastRender
    const seq = renderSeq
    const token = ++diagramSeq
    if (!result || result.diagrams.length === 0) {
      if (seq === renderSeq) mermaidPending.value = false
      return
    }
    const changed = await ensureDiagramsRendered(result.diagrams, result.dark)
    if (seq !== renderSeq || token !== diagramSeq) return
    if (changed) {
      const newSeq = await renderNow()
      if (newSeq === renderSeq && token === diagramSeq) mermaidPending.value = false
      return
    }
    mermaidPending.value = false
  }

  function scheduleRender() {
    clearTimeout(renderTimer)
    renderTimer = setTimeout(() => {
      void (async () => {
        await renderNow()
        await renderDiagrams()
      })()
    }, 140)
  }

  function retryRender() {
    clearTimeout(renderTimer)
    void (async () => {
      await renderNow()
      await renderDiagrams()
    })()
  }

  watch([content, prefs], scheduleRender, { deep: true })

  let draftReady = false

  watch(content, () => {
    if (!draftReady) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      const result = await draftSave('wechat', {
        id: 'current',
        title: draftTitle(),
        content: content.value
      })
      if (result?.success) savedAt.value = Date.now()
    }, 500)
  })

  watch(
    prefs,
    (value) => {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(value))
      } catch {
        // 忽略本地存储失败
      }
    },
    { deep: true }
  )

  function onCursor(info) {
    cursor.value = info
  }

  function applyFormat(action) {
    const editor = editorRef.value
    if (!editor) return

    switch (action) {
      case 'h1':
        editor.toggleLineMark('# ', /^#{1,6}\s+/)
        break
      case 'h2':
        editor.toggleLineMark('## ', /^#{1,6}\s+/)
        break
      case 'h3':
        editor.toggleLineMark('### ', /^#{1,6}\s+/)
        break
      case 'bold':
        editor.wrapSelection('**', '**', t('粗体'))
        break
      case 'italic':
        editor.wrapSelection('*', '*', t('斜体'))
        break
      case 'quote':
        editor.toggleLineMark('> ', /^>\s?/)
        break
      case 'ul':
        editor.toggleLineMark('- ', /^[-*+]\s+/)
        break
      case 'ol':
        editor.toggleLineMark('1. ', /^\d+[.)]\s+/)
        break
      case 'code':
        editor.wrapSelection('`', '`', t('代码'))
        break
      case 'link':
        editor.insertLink()
        break
      case 'codeblock':
        editor.insertCodeBlock()
        break
      case 'table':
        editor.insertTable()
        break
      default:
        break
    }
  }

  function onEditorScroll(ratio) {
    if (!syncScroll.value || viewMode.value !== 'split') return
    const el = previewScrollRef.value
    if (!el) return
    const max = el.scrollHeight - el.clientHeight
    if (max > 0) el.scrollTop = ratio * max
  }

  function findHeading(id) {
    const container = previewScrollRef.value as HTMLElement | null
    if (!container || !id) return null
    return Array.from(container.querySelectorAll<HTMLElement>('[id]')).find((element) => element.id === id) || null
  }

  function scrollToHeading(id) {
    const container = previewScrollRef.value as HTMLElement | null
    const target = findHeading(id)
    if (!container || !target) return
    const top = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 12
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
    container.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  function onPreviewClick(event) {
    const anchor = event.target.closest('a')
    if (!anchor) return
    const href = anchor.getAttribute('href') || ''
    if (!href) return
    event.preventDefault()
    if (href.startsWith('#')) {
      scrollToHeading(href.slice(1))
      return
    }
    if (/^https?:\/\//i.test(href)) openExternal(href)
  }

  async function copyArticle() {
    if (!content.value.trim()) {
      showInfo(t('当前没有可复制的内容'))
      return
    }

    clearTimeout(renderTimer)
    await renderNow()
    await renderDiagrams()

    const ok = await copyRichText(articleHtml.value, articleText.value)
    if (ok) {
      showSuccess(t('已复制公众号文章排版，可直接粘贴到公众号编辑器'))
      return
    }

    const fallback = await copyToClipboard(articleText.value)
    if (fallback) showSuccess(t('已复制纯文本（富文本复制不可用）'))
    else showError(t('复制失败'))
  }

  async function copyMarkdown() {
    if (!content.value.trim()) {
      showInfo(t('当前没有可复制的内容'))
      return
    }
    const ok = await copyToClipboard(content.value)
    if (ok) showSuccess(t('已复制 Markdown'))
    else showError(t('复制失败'))
  }

  async function exportHtml() {
    if (!content.value.trim()) {
      showInfo(t('当前没有可导出的内容'))
      return
    }

    clearTimeout(renderTimer)
    await renderNow()
    await renderDiagrams()

    const documentHtml = [
      '<!doctype html>',
      '<html lang="zh-CN">',
      '<head>',
      '  <meta charset="utf-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
      `  <title>${t('公众号文章排版')}</title>`,
      '</head>',
      '<body style="margin:0;padding:24px;background:#f3f4f6;">',
      articleHtml.value,
      '</body>',
      '</html>'
    ].join('\n')

    downloadFile(documentHtml, `wechat-article-${formatDateTime(Date.now(), 'date')}.html`, 'text/html;charset=utf-8')
    showSuccess(t('已导出 HTML 文件'))
  }

  function triggerImport() {
    fileInputRef.value?.click()
  }

  function onImportFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      content.value = String(reader.result || '')
      showSuccess(t('已导入 {name}', { name: file.name }))
    }
    reader.onerror = () => showError(t('读取文件失败'))
    reader.readAsText(file)
  }

  function triggerImage() {
    imageInputRef.value?.click()
  }

  function onImageChange(event) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    for (const file of files) insertImageFile(file)
  }

  async function insertImageFile(file) {
    if (!file || !file.type.startsWith('image/')) return
    try {
      const dataUrl = await compressImage(file)
      const alt = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || t('图片')
      editorRef.value?.insertText(`\n![${alt}](${dataUrl})\n`)
      showSuccess(t('已插入图片'))
    } catch {
      showError(t('图片读取失败'))
    }
  }

  function loadExample() {
    content.value = EXAMPLE
    showInfo(t('已加载示例内容'))
  }

  function clearContent() {
    clearVisible.value = false
    content.value = ''
    showSuccess(t('已清空编辑内容'))
  }

  function loadDrafts() {
    draftList('wechat-draft', { limit: 50 })
      .then((page) => {
        drafts.value = Array.isArray(page?.items) ? page.items : []
      })
      .catch(() => {
        drafts.value = []
      })
  }

  function draftTitle() {
    const heading = content.value.match(/^#{1,6}\s+(.+)$/m)
    if (heading) return heading[1].trim().slice(0, 48)
    const line = content.value
      .split('\n')
      .map((item) => item.trim())
      .find(Boolean)
    return (line || t('未命名草稿')).slice(0, 48)
  }

  function draftChars(draft) {
    return draft.content.replace(/\s/g, '').length
  }

  function draftTime(value) {
    if (!value) return ''
    return new Date(value).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  function openDrafts() {
    loadDrafts()
    draftsVisible.value = true
  }

  function saveDraft() {
    if (!content.value.trim()) {
      showInfo(t('当前没有可保存的内容'))
      return
    }
    const draft = {
      id: `d_${Date.now()}`,
      title: draftTitle(),
      content: content.value,
      updatedAt: Date.now()
    }
    drafts.value.unshift(draft)
    if (drafts.value.length > 30) drafts.value.length = 30
    void draftSave('wechat-draft', draft)
    showSuccess(t('已保存到草稿箱'))
  }

  function loadDraft(draft) {
    content.value = draft.content
    draftsVisible.value = false
    showInfo(t('已载入草稿：{title}', { title: draft.title }))
  }

  function deleteDraft(id) {
    drafts.value = drafts.value.filter((draft) => draft.id !== id)
    void draftRemove('wechat-draft', id)
  }

  function resetStyles() {
    prefs.value = normalizeWechatPrefs({ ...DEFAULT_WECHAT_PREFS })
    showInfo(t('已恢复默认样式'))
  }

  function openAi() {
    aiVisible.value = true
    aiResult.value = ''
    aiError.value = ''
    aiInstruction.value = ''
    const selection = editorRef.value?.getSelection?.() || ''
    aiScope.value = selection ? 'selection' : 'full'
    loadAiModelLabel()
  }

  function closeAi() {
    aiVisible.value = false
  }

  async function loadAiModelLabel() {
    try {
      const config = await getConfig()
      const provider = config?.ai.provider || ''
      const entry = config?.ai.models?.[provider]
      const model = entry?.default || entry?.models?.[0]?.name || entry?.models?.[0]?.id || ''
      aiModelLabel.value = [provider, model].filter(Boolean).join(' · ')
    } catch {
      aiModelLabel.value = ''
    }
  }

  async function runAi() {
    const action = currentAiAction.value
    const selection = aiScope.value === 'selection' ? editorRef.value?.getSelection?.() || '' : ''
    const source = aiScope.value === 'selection' ? selection : content.value
    if (!source.trim()) {
      showInfo(aiScope.value === 'selection' ? t('请先在编辑器中选中一段内容') : t('当前没有可处理的内容'))
      return
    }
    const instruction = aiAction.value === 'custom' ? aiInstruction.value.trim() : action.instruction
    if (!instruction) {
      showInfo(t('请输入自定义指令'))
      return
    }

    aiLoading.value = true
    aiError.value = ''
    aiResult.value = ''

    try {
      const config = await getConfig()
      const provider = config?.ai.provider || ''
      const entry = config?.ai.models?.[provider]
      const model = entry?.default || entry?.models?.[0]?.id || ''
      const response = await chat([{ role: 'user', content: `${instruction}\n\n${source}` }], {
        provider,
        model,
        toolsEnabled: false
      })
      if (response && response.success) {
        aiResult.value = String(response.content || '').trim()
        if (!aiResult.value) aiError.value = t('AI 返回了空结果')
      } else {
        aiError.value = response?.error || t('AI 请求失败，请检查设置中的 API Key 与模型配置')
      }
    } catch (error) {
      aiError.value = error?.message || t('AI 请求失败')
    } finally {
      aiLoading.value = false
    }
  }

  async function copyAiResult() {
    if (!aiResult.value.trim()) return
    const ok = await copyToClipboard(aiResult.value)
    if (ok) showSuccess(t('已复制 AI 结果'))
    else showError(t('复制失败'))
  }

  function insertAiResult() {
    if (!aiResult.value.trim()) return
    editorRef.value?.insertText(`${aiResult.value}\n`)
    closeAi()
    showSuccess(t('已插入 AI 结果'))
  }

  function replaceWithAiResult() {
    if (!aiResult.value.trim()) return
    if (aiScope.value === 'selection') {
      editorRef.value?.insertText(aiResult.value)
    } else {
      content.value = aiResult.value
    }
    closeAi()
    showSuccess(t('已应用 AI 结果'))
  }

  onMounted(async () => {
    splitMedia.addEventListener('change', syncSplitDirection)
    const legacy = readLegacyDrafts()
    let saved = null
    try {
      if (legacy.content !== null) {
        await draftImport('wechat', [{ id: 'current', content: legacy.content, updatedAt: Date.now() }])
        localStorage.removeItem(DRAFT_KEY)
      }
      if (legacy.drafts.length) {
        await draftImport('wechat-draft', legacy.drafts)
        localStorage.removeItem(DRAFTS_KEY)
      }
      const page = await draftList('wechat', { limit: 1 })
      saved = page?.items?.[0]?.content ?? null
    } catch {
      // 读取失败时回退到旧本地草稿或示例内容
    }
    content.value = saved ?? legacy.content ?? EXAMPLE
    draftReady = true
    loadDrafts()
    await renderNow()
    await renderDiagrams()
    nextTick(() => editorRef.value?.focus())
  })

  onUnmounted(() => {
    splitMedia.removeEventListener('change', syncSplitDirection)
    clearTimeout(renderTimer)
    clearTimeout(saveTimer)
    renderSeq += 1
  })

  return {
    moreActions,
    onMoreAction,
    editorRef,
    previewScrollRef,
    fileInputRef,
    imageInputRef,
    clearVisible,
    viewMode,
    syncScroll,
    content,
    articleHtml,
    headings,
    outlineVisible,
    cursor,
    styleVisible,
    draftsVisible,
    drafts,
    aiVisible,
    aiScope,
    aiAction,
    aiInstruction,
    aiResult,
    aiError,
    aiLoading,
    aiModelLabel,
    mermaidPending,
    renderPending,
    renderError,
    retryRender,
    workbenchRef,
    splitDirection,
    splitRatio,
    splitResizing,
    startSplitResize,
    onSplitKeydown,
    viewModes,
    aiActions,
    prefs,
    activeTheme,
    currentAiAction,
    widthLabel,
    themeOptions,
    fontSizeOptions,
    lineHeightOptions,
    fontOptions,
    previewWidthOptions,
    blockSpacingOptions,
    headingStyleOptions,
    linkColorOptions,
    quoteBgOptions,
    codeThemeOptions,
    legendOptions,
    stats,
    savedTime,
    onCursor,
    applyFormat,
    onEditorScroll,
    scrollToHeading,
    onPreviewClick,
    copyArticle,
    triggerImage,
    onImportFile,
    onImageChange,
    insertImageFile,
    openDrafts,
    draftChars,
    draftTime,
    saveDraft,
    loadDraft,
    deleteDraft,
    resetStyles,
    openAi,
    closeAi,
    runAi,
    copyAiResult,
    insertAiResult,
    replaceWithAiResult,
    clearContent
  }
}
