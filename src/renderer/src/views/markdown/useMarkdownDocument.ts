import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { takeSendResource, useToast } from '@/composables'
import {
  draftImport,
  draftList,
  draftSave,
  mdListRecents,
  mdOpenDocument,
  mdReadDocument,
  mdSaveDocument,
  mdSaveDocumentAs
} from '@/ipc'
import { decorateMarkdownPreview, renderMarkdownPreview } from '@/utils/markdownEditor'
import { extractMarkdownOutline, splitFrontmatter } from '@shared/markdownDocument'
import { t } from '@/i18n'

const DRAFT_KEY = 'ntb_markdown_draft'
const DOC_KEY = 'ntb_markdown_doc_path'

const buildExample = () =>
  [
    t('# Markdown 编辑器'),
    '',
    t('边写边预览，支持 **粗体**、*斜体*、~~删除线~~、`行内代码` 与 [链接](https://example.com)。'),
    '',
    t('## 列表'),
    '',
    t('- 无序列表项'),
    t('- 支持嵌套'),
    t('  1. 有序子项'),
    t('  2. 有序子项'),
    '',
    t('- [x] 已完成任务'),
    t('- [ ] 待办任务'),
    '',
    t('## 表格'),
    '',
    t('| 功能 | 状态 |'),
    '| --- | --- |',
    t('| 实时预览 | 支持 |'),
    t('| 主题定制 | 支持 |'),
    t('| 代码高亮 | 支持 |'),
    '',
    t('> 引用：所见即所得，主题、字号与强调色都可以实时调整。'),
    '',
    t('## 代码'),
    '',
    '```js',
    'export function greet(name) {',
    '  return `Hello, ${name}!`',
    '}',
    '```',
    '',
    '---',
    '',
    t('图片语法：`![替代文字](https://example.com/image.png)`。')
  ].join('\n')

export function useMarkdownDocument() {
  const { showSuccess, showError, showInfo } = useToast()
  const route = useRoute()
  const router = useRouter()

  const editorRef = ref(null)
  const previewScrollRef = ref(null)
  const previewHtml = ref('')
  const previewLoading = ref(false)
  const previewError = ref('')
  const openGroupRef = ref(null)
  const clearVisible = ref(false)
  const exampleVisible = ref(false)
  const openMenuVisible = ref(false)
  const savedAt = ref(0)
  const content = ref('')
  const docPath = ref('')
  const docName = ref('')
  const lastSaved = ref('')
  const recents = ref<any[]>([])
  const draftReady = ref(false)

  let renderTimer = null
  let draftTimer = null
  let fileSaveTimer = null
  let lastSaveErrorAt = 0
  let previewSeq = 0
  let disposed = false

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
    return new Date(savedAt.value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  })

  const docParts = computed(() => splitFrontmatter(content.value))
  const frontmatter = computed(() => docParts.value.frontmatter)
  const outline = computed(() => extractMarkdownOutline(content.value))
  const dirty = computed(() => Boolean(docPath.value) && content.value !== lastSaved.value)
  const saveStatusText = computed(() => {
    if (!savedAt.value) return ''
    if (docPath.value) return t('已保存到文件 {time}', { time: savedTime.value })
    return t('已自动保存 {time}', { time: savedTime.value })
  })

  async function renderPreviewNow() {
    const seq = ++previewSeq
    const source = docParts.value.body
    clearTimeout(renderTimer)
    previewError.value = ''
    previewLoading.value = true
    try {
      const html = await renderMarkdownPreview(source)
      if (seq !== previewSeq || disposed || source !== docParts.value.body) return null
      previewHtml.value = html
      await nextTick()
      if (seq !== previewSeq || disposed) return null
      try {
        await decorateMarkdownPreview(previewScrollRef.value)
      } catch {
        if (seq === previewSeq && !disposed) previewError.value = t('加载失败')
      }
      return html
    } catch {
      if (seq === previewSeq && !disposed) previewError.value = t('加载失败')
      return null
    } finally {
      if (seq === previewSeq && !disposed) previewLoading.value = false
    }
  }

  function scheduleRender() {
    clearTimeout(renderTimer)
    renderTimer = setTimeout(() => {
      void renderPreviewNow()
    }, 80)
  }

  function retryPreview() {
    void renderPreviewNow()
  }

  watch(
    content,
    () => {
      scheduleRender()
      if (!draftReady.value) return
      clearTimeout(draftTimer)
      draftTimer = setTimeout(async () => {
        const result = await draftSave('markdown', { id: 'current', content: content.value })
        if (result?.success && !docPath.value) savedAt.value = Date.now()
      }, 500)
      scheduleFileSave()
    },
    { immediate: true }
  )

  function scheduleFileSave() {
    if (!docPath.value) return
    clearTimeout(fileSaveTimer)
    fileSaveTimer = setTimeout(() => {
      void saveFileNow({ silent: true })
    }, 900)
  }

  async function saveFileNow({ silent = true } = {}) {
    if (!docPath.value) return true
    if (content.value === lastSaved.value) return true
    const result = await mdSaveDocument({ path: docPath.value, content: content.value })
    if (result?.success) {
      lastSaved.value = content.value
      if (Array.isArray(result.recents)) recents.value = result.recents
      savedAt.value = Date.now()
      return true
    }
    const now = Date.now()
    if (!silent || now - lastSaveErrorAt > 4000) {
      lastSaveErrorAt = now
      showError(result?.error || t('保存失败'))
    }
    return false
  }

  async function flushPendingSave() {
    if (!docPath.value) return
    clearTimeout(fileSaveTimer)
    if (content.value !== lastSaved.value) await saveFileNow({ silent: true })
  }

  function rememberDocumentPath(path) {
    try {
      if (path) localStorage.setItem(DOC_KEY, path)
      else localStorage.removeItem(DOC_KEY)
    } catch {
      // 忽略本地存储失败
    }
  }

  function applyDocument(doc) {
    content.value = doc.content ?? ''
    docPath.value = doc.path || ''
    docName.value = doc.name || ''
    lastSaved.value = content.value
    savedAt.value = Date.now()
    if (Array.isArray(doc.recents)) recents.value = doc.recents
    rememberDocumentPath(docPath.value)
    openMenuVisible.value = false
    nextTick(() => {
      scheduleRender()
      editorRef.value?.focus()
    })
  }

  function detachDocument() {
    clearTimeout(fileSaveTimer)
    docPath.value = ''
    docName.value = ''
    lastSaved.value = ''
    rememberDocumentPath('')
  }

  async function openDocument() {
    openMenuVisible.value = false
    await flushPendingSave()
    const result = await mdOpenDocument()
    if (!result || result.canceled) {
      if (Array.isArray(result?.recents)) recents.value = result.recents
      return
    }
    if (!result.success) {
      showError(result.error || t('打开失败'))
      return
    }
    applyDocument(result)
    showSuccess(t('已打开 {name}', { name: result.name }))
  }

  async function openRecent(item) {
    openMenuVisible.value = false
    if (!item?.path) return
    await flushPendingSave()
    const result = await mdReadDocument(item.path)
    if (!result?.success) {
      showError(result?.error || t('打开失败'))
      const list = await mdListRecents()
      recents.value = list?.recents || []
      return
    }
    applyDocument(result)
    showSuccess(t('已打开 {name}', { name: result.name }))
  }

  function toggleOpenMenu() {
    openMenuVisible.value = !openMenuVisible.value
  }

  function closeOpenMenuOnOutside(event) {
    if (!openMenuVisible.value) return
    if (openGroupRef.value?.contains(event.target)) return
    openMenuVisible.value = false
  }

  async function saveDocument({ as = false } = {}) {
    if (!as && docPath.value) {
      clearTimeout(fileSaveTimer)
      const ok = await saveFileNow({ silent: false })
      if (ok) showSuccess(t('已保存到文件 {name}', { name: docName.value }))
      return
    }
    const fallbackName = docPath.value || `${docName.value || t('未命名文档')}.md`
    const result = await mdSaveDocumentAs({ defaultPath: fallbackName, content: content.value })
    if (!result || result.canceled) return
    if (!result.success) {
      showError(result.error || t('保存失败'))
      return
    }
    docPath.value = result.path || docPath.value
    docName.value = result.name || docName.value
    lastSaved.value = content.value
    savedAt.value = Date.now()
    if (Array.isArray(result.recents)) recents.value = result.recents
    rememberDocumentPath(docPath.value)
    showSuccess(t('已保存到文件 {name}', { name: docName.value }))
  }

  function clearContent() {
    clearVisible.value = false
    detachDocument()
    content.value = ''
    showSuccess(t('已清空编辑内容'))
  }

  function loadExample() {
    exampleVisible.value = true
  }

  function confirmLoadExample() {
    exampleVisible.value = false
    detachDocument()
    content.value = buildExample()
    showInfo(t('已加载示例内容'))
  }

  function readLegacyDraft() {
    try {
      return localStorage.getItem(DRAFT_KEY)
    } catch {
      return null
    }
  }

  async function loadRecentLists() {
    const list = await mdListRecents()
    if (Array.isArray(list?.recents)) recents.value = list.recents
    return list
  }

  function stripDocQuery(docQuery) {
    if (route.query.doc !== docQuery) return
    const rest = { ...route.query }
    delete rest.doc
    void router.replace({ path: route.path, query: rest })
  }

  async function openDocumentFromQuery() {
    const docQuery = route.query.doc
    if (typeof docQuery !== 'string' || !docQuery) return false
    await flushPendingSave()
    const result = await mdReadDocument(docQuery)
    if (!result?.success) {
      showError(result?.error || t('打开失败'))
      stripDocQuery(docQuery)
      return false
    }
    applyDocument(result)
    showSuccess(t('已打开 {name}', { name: result.name }))
    stripDocQuery(docQuery)
    return true
  }

  async function restoreSession() {
    if (await openDocumentFromQuery()) {
      draftReady.value = true
      return
    }

    const legacy = readLegacyDraft()
    let saved = null
    try {
      if (legacy !== null) {
        await draftImport('markdown', [{ id: 'current', content: legacy, updatedAt: Date.now() }])
        localStorage.removeItem(DRAFT_KEY)
      }
      const page = await draftList('markdown', { limit: 1 })
      saved = page?.items?.[0]?.content ?? null
    } catch {
      // 读取失败时回退到旧本地草稿或示例内容
    }
    const incoming = takeSendResource('/markdown-editor')
    let restored = null
    if (!incoming) {
      let storedPath = ''
      try {
        storedPath = localStorage.getItem(DOC_KEY) || ''
      } catch {
        // 忽略本地存储失败
      }
      if (storedPath) {
        const doc = await mdReadDocument(storedPath)
        if (doc?.success) restored = doc
        else rememberDocumentPath('')
      }
    }
    if (restored) {
      applyDocument(restored)
    } else {
      content.value = incoming?.kind === 'text' ? incoming.text : (saved ?? legacy ?? buildExample())
    }
    draftReady.value = true
    scheduleRender()
    nextTick(() => {
      editorRef.value?.focus()
    })
  }

  watch(
    () => route.query.doc,
    (doc) => {
      if (typeof doc === 'string' && doc && draftReady.value) void openDocumentFromQuery()
    }
  )

  onMounted(() => {
    document.addEventListener('pointerdown', closeOpenMenuOnOutside)
  })

  onUnmounted(() => {
    disposed = true
    previewSeq += 1
    document.removeEventListener('pointerdown', closeOpenMenuOnOutside)
    void flushPendingSave()
    clearTimeout(renderTimer)
    clearTimeout(draftTimer)
    clearTimeout(fileSaveTimer)
  })

  return {
    content,
    docPath,
    docName,
    lastSaved,
    savedAt,
    recents,
    clearVisible,
    exampleVisible,
    openMenuVisible,
    openGroupRef,
    draftReady,
    editorRef,
    previewScrollRef,
    previewHtml,
    previewLoading,
    previewError,
    stats,
    savedTime,
    docParts,
    frontmatter,
    outline,
    dirty,
    saveStatusText,
    applyDocument,
    detachDocument,
    flushPendingSave,
    saveFileNow,
    openDocument,
    openRecent,
    saveDocument,
    toggleOpenMenu,
    closeOpenMenuOnOutside,
    clearContent,
    loadExample,
    confirmLoadExample,
    loadRecentLists,
    restoreSession,
    scheduleRender,
    renderPreviewNow,
    retryPreview
  }
}
