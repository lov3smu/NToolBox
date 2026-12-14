import { ref } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { userSnippetsLoad, userSnippetsSave } from '@/ipc'
import { copyToClipboard } from '@/utils/clipboard'
import {
  CLIPBOARD_SNIPPET_LIMITS,
  createClipboardSnippetId,
  normalizeClipboardSnippets,
  sortClipboardSnippets
} from '@shared/clipboardSnippets'

const SNIPPETS_KEY = 'ntb_clipboard_snippets'
const SNIPPET_LIMITS = CLIPBOARD_SNIPPET_LIMITS

// 片段：编辑、排序与持久化；条数/长度限制来自 shared/clipboardSnippets.js，旧 localStorage 数据迁移后清除
export function useClipboardSnippets() {
  const { showSuccess, showError, showInfo, showWarning } = useToast()

  const snippets = ref<any[]>([])
  let snippetsReady = false
  const editorVisible = ref(false)
  const editingId = ref('')
  const editorName = ref('')
  const editorText = ref('')

  function readLegacySnippets() {
    try {
      return sortClipboardSnippets(normalizeClipboardSnippets(JSON.parse(localStorage.getItem(SNIPPETS_KEY) || '[]')))
    } catch {
      return []
    }
  }

  function storedToSnippet(row) {
    return { id: row?.id, name: row?.title, text: row?.text, updatedAt: row?.updatedAt }
  }

  async function saveSnippets(list) {
    return await userSnippetsSave(
      'clipboard-snippet',
      list.map((snippet) => ({
        id: snippet.id,
        title: snippet.name,
        text: snippet.text,
        updatedAt: snippet.updatedAt
      }))
    )
  }

  async function initSnippets() {
    const result = await userSnippetsLoad('clipboard-snippet')
    let list = sortClipboardSnippets(normalizeClipboardSnippets((result?.items || []).map(storedToSnippet)))
    if (!list.length) {
      const legacy = readLegacySnippets()
      if (legacy.length) {
        list = legacy
        await saveSnippets(list)
      }
    }
    try {
      localStorage.removeItem(SNIPPETS_KEY)
    } catch {
      // 旧存储不可用时忽略
    }
    snippets.value = list
    snippetsReady = true
  }

  function persistSnippets() {
    if (!snippetsReady) return
    void saveSnippets(snippets.value).then((result) => {
      if (!result?.success) showError(t('片段保存失败，请稍后重试'))
    })
  }

  function openSnippetEditor(snippet, entry = null) {
    editingId.value = snippet?.id || ''
    editorName.value = snippet?.name || ''
    editorText.value = snippet?.text || entry?.text || ''
    editorVisible.value = true
  }

  function closeSnippetEditor() {
    editorVisible.value = false
    editingId.value = ''
    editorName.value = ''
    editorText.value = ''
  }

  function saveSnippet() {
    const text = editorText.value.slice(0, SNIPPET_LIMITS.textLength)
    if (!text.trim()) {
      showWarning(t('请填写片段内容'))
      return
    }
    const name =
      editorName.value.trim().slice(0, SNIPPET_LIMITS.nameLength) ||
      text.trim().split('\n')[0].slice(0, SNIPPET_LIMITS.nameLength)
    if (editingId.value) {
      const target = snippets.value.find((snippet) => snippet.id === editingId.value)
      if (target) Object.assign(target, { name, text, updatedAt: Date.now() })
    } else {
      if (snippets.value.length >= SNIPPET_LIMITS.max) {
        showWarning(t('最多保存 {p0} 个片段', { p0: SNIPPET_LIMITS.max }))
        return
      }
      snippets.value.push({ id: createClipboardSnippetId(), name, text, updatedAt: Date.now() })
    }
    snippets.value = sortClipboardSnippets(snippets.value)
    persistSnippets()
    closeSnippetEditor()
    showSuccess(t('片段已保存'))
  }

  function removeSnippet(snippet) {
    snippets.value = snippets.value.filter((item) => item.id !== snippet.id)
    persistSnippets()
    showInfo(t('已删除片段「{p0}」', { p0: snippet.name }))
  }

  async function copySnippet(snippet) {
    const ok = await copyToClipboard(snippet.text)
    if (ok) showSuccess(t('已复制片段「{p0}」', { p0: snippet.name }))
    else showError(t('复制失败'))
  }

  return {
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
  }
}
