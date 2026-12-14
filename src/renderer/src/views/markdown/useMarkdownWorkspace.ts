import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { usePaneResize, useSendReceiver, useToast } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'
import {
  imageHostUploadData,
  imageRead,
  mdClearRecents,
  mdListDirectory,
  mdOpenDirectory,
  mdReadDocument,
  openExternal
} from '@/ipc'
import { t } from '@/i18n'

const PREFS_KEY = 'ntb_markdown_prefs'
const DIR_KEY = 'ntb_markdown_dir'

const THEMES = [
  {
    id: 'paper',
    get label() {
      return t('纸墨')
    }
  },
  { id: 'github', label: 'GitHub' },
  {
    id: 'dark',
    get label() {
      return t('暗夜')
    }
  },
  {
    id: 'sepia',
    get label() {
      return t('羊皮纸')
    }
  },
  {
    id: 'forest',
    get label() {
      return t('森林')
    }
  },
  {
    id: 'ocean',
    get label() {
      return t('海洋')
    }
  }
]
const FONT_SIZES = [13, 14, 15, 16, 18, 20]
const VIEW_MODES = [
  {
    id: 'split',
    get label() {
      return t('分栏')
    }
  },
  {
    id: 'editor',
    get label() {
      return t('编辑')
    }
  },
  {
    id: 'preview',
    get label() {
      return t('预览')
    }
  }
]

// 工作区（目录树/大纲）与编辑预览交互；文档内容与持久化由 useMarkdownDocument 管理
export function useMarkdownWorkspace(documentApi) {
  const { showToast, showSuccess, showError, showInfo } = useToast()
  const route = useRoute()

  const {
    docPath,
    recents,
    editorRef,
    previewScrollRef,
    previewError,
    openMenuVisible,
    applyDocument,
    flushPendingSave,
    openDocument,
    saveDocument,
    loadRecentLists,
    restoreSession,
    renderPreviewNow
  } = documentApi

  const workbenchRef = ref(null)
  const inlineAiVisible = ref(false)
  const inlineAiText = ref('')
  const viewMode = ref('split')
  const syncScroll = ref(true)
  const recentFolders = ref<any[]>([])
  const folder = ref(null)
  const folderVisible = ref(true)
  const collapsedFolders = ref(new Set())
  const outlineVisible = ref(false)
  const imageUploading = ref(false)

  const splitMedia = window.matchMedia('(max-width: 1100px)')
  const splitDirection = ref(splitMedia.matches ? 'vertical' : 'horizontal')
  const {
    size: splitRatio,
    resizing: splitResizing,
    startResize: startSplitResize,
    onKeydown: onSplitKeydown
  } = usePaneResize({
    key: 'markdownSplitRatio',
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

  const themes = THEMES
  const fontSizes = FONT_SIZES
  const viewModes = VIEW_MODES

  const themeOptions = computed(() => themes.map((theme) => ({ value: theme.id, label: t(theme.label) })))
  const fontSizeOptions = computed(() => fontSizes.map((size) => ({ value: size, label: `${size}px` })))

  function currentDefaultTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'paper'
  }

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null')
      if (!saved || typeof saved !== 'object') {
        return { theme: currentDefaultTheme(), fontSize: 15, accent: '' }
      }
      return {
        theme: THEMES.some((theme) => theme.id === saved.theme) ? saved.theme : currentDefaultTheme(),
        fontSize: FONT_SIZES.includes(saved.fontSize) ? saved.fontSize : 15,
        accent: /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : ''
      }
    } catch {
      return { theme: currentDefaultTheme(), fontSize: 15, accent: '' }
    }
  }

  const prefs = ref(loadPrefs())

  const previewStyle = computed(() => {
    const style = { '--md-font-size': `${prefs.value.fontSize}px` }
    if (prefs.value.accent) style['--md-accent'] = prefs.value.accent
    return style
  })

  const treeRows = computed(() => {
    const rows: any[] = []
    const walk = (nodes, depth) => {
      for (const node of nodes || []) {
        rows.push({ ...node, depth })
        if (node.type === 'directory' && !collapsedFolders.value.has(node.path)) walk(node.children, depth + 1)
      }
    }
    walk(folder.value?.tree, 0)
    return rows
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

  function readStoredFolderPath() {
    try {
      return localStorage.getItem(DIR_KEY) || ''
    } catch {
      return ''
    }
  }

  function rememberFolderPath(path) {
    try {
      if (path) localStorage.setItem(DIR_KEY, path)
      else localStorage.removeItem(DIR_KEY)
    } catch {
      // 忽略本地存储失败
    }
  }

  function applyFolder(result) {
    folder.value = {
      path: result.path || '',
      name: result.name || '',
      tree: Array.isArray(result.tree) ? result.tree : [],
      truncated: Boolean(result.truncated)
    }
    folderVisible.value = true
    collapsedFolders.value = new Set()
    if (Array.isArray(result.folders)) recentFolders.value = result.folders
    rememberFolderPath(folder.value.path)
  }

  async function applyFolderFromPath(dirPath) {
    const result = await mdListDirectory(dirPath)
    if (!result?.success) {
      showError(result?.error || t('打开文件夹失败'))
      return false
    }
    applyFolder(result)
    return true
  }

  async function openFolder() {
    openMenuVisible.value = false
    await flushPendingSave()
    const result = await mdOpenDirectory()
    if (!result || result.canceled) {
      if (Array.isArray(result?.folders)) recentFolders.value = result.folders
      return
    }
    if (!result.success) {
      showError(result.error || t('打开文件夹失败'))
      return
    }
    applyFolder(result)
    showSuccess(t('已打开文件夹 {name}', { name: result.name }))
  }

  async function openRecentFolder(item) {
    openMenuVisible.value = false
    if (!item?.path) return
    if (await applyFolderFromPath(item.path)) showSuccess(t('已打开文件夹 {name}', { name: folder.value.name }))
  }

  async function clearRecents() {
    const result = await mdClearRecents()
    if (!result?.success) {
      showError(result?.error || t('清空失败'))
      return
    }
    recents.value = Array.isArray(result.recents) ? result.recents : []
    recentFolders.value = Array.isArray(result.folders) ? result.folders : []
    showSuccess(t('已清空最近记录'))
  }

  async function refreshFolder() {
    if (!folder.value) return
    const result = await mdListDirectory(folder.value.path)
    if (!result?.success) {
      showError(result?.error || t('打开文件夹失败'))
      return
    }
    applyFolder(result)
  }

  function closeFolder() {
    folder.value = null
    folderVisible.value = false
    rememberFolderPath('')
  }

  function isCollapsed(path) {
    return collapsedFolders.value.has(path)
  }

  function toggleFolder(path) {
    const next = new Set(collapsedFolders.value)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    collapsedFolders.value = next
  }

  function onTreeClick(row) {
    if (row.type === 'directory') {
      toggleFolder(row.path)
      return
    }
    void openTreeFile(row)
  }

  async function openTreeFile(node) {
    if (node.path === docPath.value) {
      editorRef.value?.focus()
      return
    }
    await flushPendingSave()
    const result = await mdReadDocument(node.path)
    if (!result?.success) {
      showError(result?.error || t('打开失败'))
      return
    }
    applyDocument(result)
    showSuccess(t('已打开 {name}', { name: result.name }))
  }

  async function restoreFolder() {
    const storedPath = readStoredFolderPath()
    if (!storedPath) return
    const result = await mdListDirectory(storedPath)
    if (!result?.success) {
      rememberFolderPath('')
      return
    }
    applyFolder(result)
  }

  function jumpToHeading(item, index) {
    editorRef.value?.scrollToLine(item.line)
    const headings = previewScrollRef.value?.querySelectorAll(
      '.md-preview h1, .md-preview h2, .md-preview h3, .md-preview h4, .md-preview h5, .md-preview h6'
    )
    if (!headings?.length) return
    const normalized = (value) =>
      String(value || '')
        .replace(/\s+/g, ' ')
        .trim()
    const matched = Array.from(headings as ArrayLike<Element>).find(
      (heading) => normalized(heading.textContent) === normalized(item.text)
    )
    const target = matched || headings[index]
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
    target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }

  async function uploadInsertImage(name, mime, data) {
    const result = await imageHostUploadData({ name, mime, data })
    const url = result?.results?.find((entry) => entry?.success)?.url
    if (!result?.success || !url) {
      showError(t('图片上传失败：{p0}', { p0: result?.error || '' }))
      return
    }
    editorRef.value?.insertText(`![${t('图片描述')}](${url})`)
    showSuccess(t('图片已上传并插入'))
  }

  async function onPastedImage(file) {
    if (!file) return
    if (imageUploading.value) {
      showInfo(t('图片正在上传，请稍候'))
      return
    }
    imageUploading.value = true
    try {
      const buffer = await file.arrayBuffer()
      await uploadInsertImage(file.name || `image-${Date.now()}.png`, file.type || 'image/png', new Uint8Array(buffer))
    } catch (error) {
      showError(t('图片上传失败：{p0}', { p0: error?.message || '' }))
    } finally {
      imageUploading.value = false
    }
  }

  function dataUrlToImageBytes(dataUrl) {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(String(dataUrl || ''))
    if (!match) return null
    try {
      const binary = globalThis.atob(match[2])
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return { mime: match[1], bytes }
    } catch {
      return null
    }
  }

  function extensionForMime(mime) {
    const subtype = String(mime || '').split('/')[1] || 'png'
    const normalized = subtype.split('+')[0] || 'png'
    return normalized === 'jpeg' ? 'jpg' : normalized
  }

  async function receiveSendImage(resource) {
    if (!resource) return
    if (imageUploading.value) {
      showInfo(t('图片正在上传，请稍候'))
      return
    }
    imageUploading.value = true
    try {
      let bytes
      let mime
      let name
      if (resource.dataUrl) {
        const parsed = dataUrlToImageBytes(resource.dataUrl)
        if (!parsed) {
          showError(t('图片上传失败：{p0}', { p0: t('无法解析图片数据') }))
          return
        }
        bytes = parsed.bytes
        mime = parsed.mime
        name = `image-${Date.now()}.${extensionForMime(mime)}`
      } else {
        const res = await imageRead(resource.path)
        if (!res?.success) {
          showError(res?.error || t('读取图片失败'))
          return
        }
        bytes = new Uint8Array(res.data)
        mime = res.mime || 'image/png'
        const base = String(resource.title || 'image').replace(/\.[^.]*$/, '') || 'image'
        name = `${base}.${extensionForMime(mime)}`
      }
      await uploadInsertImage(name, mime, bytes)
    } catch (error) {
      showError(t('图片上传失败：{p0}', { p0: error?.message || '' }))
    } finally {
      imageUploading.value = false
    }
  }

  useSendReceiver(
    '/markdown-editor',
    computed(() => Boolean(editorRef.value)),
    (resource) => void receiveSendImage(resource),
    'image',
    () => route.path === '/markdown-editor'
  )

  function onWindowKeydown(event) {
    const mod = event.ctrlKey || event.metaKey
    if (!mod) {
      if (event.key === 'Escape' && openMenuVisible.value) openMenuVisible.value = false
      return
    }
    if (event.altKey) return
    const key = String(event.key || '').toLowerCase()
    if (key === 's') {
      event.preventDefault()
      void saveDocument({ as: event.shiftKey })
    } else if (key === 'o') {
      event.preventDefault()
      void openDocument()
    }
  }

  function openInlineAi() {
    const selected = editorRef.value?.getSelection?.() || ''
    if (!selected.trim()) {
      showToast(t('请先在编辑器中选中要处理的文本'), 'warning')
      return
    }
    inlineAiText.value = selected
    inlineAiVisible.value = true
  }

  function applyInlineAi(result) {
    editorRef.value?.insertText(result)
    showSuccess(t('已替换选中内容'))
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
      case 'strike':
        editor.wrapSelection('~~', '~~', t('删除线'))
        break
      case 'code':
        editor.wrapSelection('`', '`', t('代码'))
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
      case 'task':
        editor.toggleLineMark('- [ ] ', /^[-*+]\s+\[[ xX]\]\s+/)
        break
      case 'link':
        editor.insertLink()
        break
      case 'image':
        editor.insertImage()
        break
      case 'codeblock':
        editor.insertCodeBlock()
        break
      case 'table':
        editor.insertTable()
        break
      case 'hr':
        editor.insertBlock('---')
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

  function onPreviewClick(event) {
    const anchor = event.target.closest('a')
    if (!anchor) return
    const href = anchor.getAttribute('href') || ''
    if (!href) return
    event.preventDefault()

    if (href.startsWith('#')) {
      const target = previewScrollRef.value?.querySelector(`#${CSS.escape(href.slice(1))}`)
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
      target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
      return
    }

    if (/^https?:\/\//i.test(href)) openExternal(href)
  }

  async function copyHtml() {
    const html = await renderPreviewNow()
    if (html === null) {
      if (previewError.value) showError(previewError.value)
      return
    }
    const ok = await copyToClipboard(html)
    if (ok) showSuccess(t('已复制渲染后的 HTML'))
    else showError(t('复制失败'))
  }

  onMounted(async () => {
    splitMedia.addEventListener('change', syncSplitDirection)
    window.addEventListener('keydown', onWindowKeydown)

    const list = await loadRecentLists()
    if (Array.isArray(list?.folders)) recentFolders.value = list.folders
    await restoreFolder()
    await restoreSession()
  })

  onUnmounted(() => {
    splitMedia.removeEventListener('change', syncSplitDirection)
    window.removeEventListener('keydown', onWindowKeydown)
  })

  return {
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
    collapsedFolders,
    recentFolders,
    treeRows,
    outlineVisible,
    imageUploading,
    splitRatio,
    splitResizing,
    splitDirection,
    startSplitResize,
    onSplitKeydown,
    applyFolder,
    applyFolderFromPath,
    openFolder,
    openRecentFolder,
    clearRecents,
    refreshFolder,
    closeFolder,
    isCollapsed,
    toggleFolder,
    onTreeClick,
    openTreeFile,
    restoreFolder,
    jumpToHeading,
    uploadInsertImage,
    onPastedImage,
    receiveSendImage,
    openInlineAi,
    applyInlineAi,
    applyFormat,
    onEditorScroll,
    onPreviewClick,
    copyHtml
  }
}
