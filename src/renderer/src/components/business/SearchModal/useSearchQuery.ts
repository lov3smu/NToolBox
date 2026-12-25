import { computed, onBeforeUnmount, ref } from 'vue'
import { chatSearchMessages, workOutputsSearch } from '@/ipc'
import { t } from '@/i18n'
import { detectQuickInput } from '@shared/quickInput'
import { visibleTools } from '@shared/navTools'
import { sendResourceTo } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'

export const QUICK_KIND_LABELS = Object.freeze({
  json: 'JSON',
  sql: 'SQL',
  jwt: 'JWT',
  url: 'URL',
  timestamp: '时间戳',
  color: '颜色',
  base64: 'Base64',
  urlencoded: 'URL 编码'
})

// 搜索输入域：关键词、粘贴快速识别卡片与聊天消息搜索
export function useSearchQuery({ searchInput, close }) {
  const searchQuery = ref('')
  const quickText = ref('')
  const quickHidden = ref(false)
  const quickCopied = ref(false)
  const messageResults = ref<any[]>([])
  const messageSearching = ref(false)
  const outputResults = ref<any[]>([])
  let messageSearchTimer = null
  let messageSearchSeq = 0
  let outputSearchTimer = null
  let outputSearchSeq = 0
  let disposed = false

  const quickFinding = computed(() => {
    if (quickHidden.value) return null
    return detectQuickInput(quickText.value || searchQuery.value.trim())
  })

  const quickDetails = computed(() => {
    const finding = quickFinding.value
    if (!finding) return []
    const payload = finding.payload
    switch (finding.kind) {
      case 'json':
        if (!payload.valid) return [{ label: t('状态'), value: t('格式无效') }]
        return [
          { label: t('类型'), value: payload.type === 'array' ? t('数组') : t('对象') },
          {
            label: t('数量'),
            value:
              payload.type === 'array' ? t('{p0} 项', { p0: payload.count }) : t('{p0} 个字段', { p0: payload.count })
          }
        ]
      case 'sql':
        return [
          { label: t('语句'), value: payload.statement },
          { label: t('行数'), value: String(payload.lines) }
        ]
      case 'jwt':
        return [
          { label: t('算法'), value: payload.algorithm },
          {
            label: t('状态'),
            value: payload.expired === null ? t('无过期时间') : payload.expired ? t('已过期') : t('未过期')
          }
        ]
      case 'url':
        return [
          { label: t('协议'), value: payload.protocol },
          { label: t('主机'), value: payload.host },
          { label: t('参数'), value: String(payload.params) }
        ]
      case 'timestamp':
        return [
          { label: t('精度'), value: payload.unit === 'seconds' ? t('秒级') : t('毫秒级') },
          { label: t('本地时间'), value: payload.local },
          { label: 'ISO 8601', value: payload.iso }
        ]
      case 'color':
        return [
          { label: 'HEX', value: payload.hex },
          { label: 'RGB', value: payload.rgb },
          { label: 'HSL', value: payload.hsl }
        ]
      case 'base64':
      case 'urlencoded':
        return [{ label: t('解码长度'), value: t('{p0} 字符', { p0: payload.decoded.length }) }]
      default:
        return []
    }
  })

  const quickPreview = computed(() => {
    const finding = quickFinding.value
    if (!finding) return ''
    if (finding.kind === 'jwt') {
      const text = JSON.stringify(finding.payload.claims, null, 2)
      return text.length > 600 ? `${text.slice(0, 600)}…` : text
    }
    if (finding.kind === 'base64' || finding.kind === 'urlencoded') {
      return finding.payload.preview
    }
    return ''
  })

  const quickTargetName = computed(() => {
    const path = quickFinding.value?.send?.path
    const tool = visibleTools.find((item) => item.path === path)
    return tool ? t(tool.name) : t('工具')
  })

  function resetMessageSearch() {
    clearTimeout(messageSearchTimer)
    messageSearchTimer = null
    messageSearchSeq += 1
    messageResults.value = []
    messageSearching.value = false
  }

  function scheduleMessageSearch(value) {
    if (disposed) return
    const keyword = String(value || '').trim()
    clearTimeout(messageSearchTimer)
    if (keyword.length < 2) {
      resetMessageSearch()
      return
    }
    messageSearching.value = true
    messageSearchTimer = setTimeout(async () => {
      const seq = ++messageSearchSeq
      try {
        const result = await chatSearchMessages({ keyword, limit: 12 })
        if (disposed || seq !== messageSearchSeq) return
        messageResults.value = Array.isArray(result?.items) ? result.items : []
      } catch {
        if (!disposed && seq === messageSearchSeq) messageResults.value = []
      } finally {
        if (!disposed && seq === messageSearchSeq) messageSearching.value = false
      }
    }, 250)
  }

  function resetOutputSearch() {
    clearTimeout(outputSearchTimer)
    outputSearchTimer = null
    outputSearchSeq += 1
    outputResults.value = []
  }

  function scheduleOutputSearch(value) {
    if (disposed) return
    const keyword = String(value || '').trim()
    clearTimeout(outputSearchTimer)
    if (keyword.length < 2) {
      resetOutputSearch()
      return
    }
    outputSearchTimer = setTimeout(async () => {
      const seq = ++outputSearchSeq
      try {
        const result = await workOutputsSearch({ keyword, limit: 8 })
        if (disposed || seq !== outputSearchSeq) return
        outputResults.value = Array.isArray(result?.items) ? result.items : []
      } catch {
        if (!disposed && seq === outputSearchSeq) outputResults.value = []
      }
    }, 250)
  }

  function resetQueryState() {
    resetMessageSearch()
    resetOutputSearch()
    searchQuery.value = ''
    quickText.value = ''
    quickHidden.value = false
    quickCopied.value = false
  }

  function onInput() {
    quickText.value = ''
    quickHidden.value = false
    quickCopied.value = false
  }

  function onPaste(event) {
    const text = event.clipboardData?.getData('text/plain') || ''
    if (!text || !detectQuickInput(text)) return
    event.preventDefault()
    quickText.value = text
    quickHidden.value = false
    quickCopied.value = false
    searchQuery.value = ''
  }

  function dismissQuick() {
    quickHidden.value = true
    searchInput.value?.focus()
  }

  function openQuickTarget() {
    const send = quickFinding.value?.send
    if (!send) return
    sendResourceTo({ kind: 'text', text: send.text, title: send.title }, send.path)
    close()
  }

  async function copyQuick() {
    const copyText = quickFinding.value?.copyText
    if (!copyText) return
    quickCopied.value = await copyToClipboard(copyText)
  }

  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(messageSearchTimer)
    messageSearchTimer = null
    clearTimeout(outputSearchTimer)
    outputSearchTimer = null
    messageSearchSeq += 1
    outputSearchSeq += 1
    messageSearching.value = false
  })

  return {
    searchQuery,
    quickText,
    quickHidden,
    quickCopied,
    messageResults,
    messageSearching,
    outputResults,
    quickFinding,
    quickDetails,
    quickPreview,
    quickTargetName,
    resetMessageSearch,
    scheduleMessageSearch,
    scheduleOutputSearch,
    resetQueryState,
    onInput,
    onPaste,
    dismissQuick,
    openQuickTarget,
    copyQuick
  }
}
