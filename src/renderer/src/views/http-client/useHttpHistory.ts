import { onUnmounted, ref } from 'vue'
import { platform, httpHistorySave } from '@/ipc'
import { httpHistoryEntryKey, normalizeHttpHistoryEntry } from '@shared/httpClient'
import { HISTORY_KEY, HISTORY_LIMIT } from './httpClientUtils'
import { toIpcPayload } from '@shared/ipcPayload'

// 历史记录：发送后去重保留，桌面端落库，浏览器端回退到 localStorage。
export function useHttpHistory() {
  const isDesktop = platform !== 'web'
  const history = ref<any[]>([])
  const historyPersistFailed = ref(false)
  let historyReady = false
  let historySaveTimer = null

  function markReady() {
    historyReady = true
  }

  function persistHistory() {
    if (!historyReady) return
    if (!isDesktop) {
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value))
        historyPersistFailed.value = false
      } catch {
        historyPersistFailed.value = true
      }
      return
    }
    clearTimeout(historySaveTimer)
    historySaveTimer = setTimeout(async () => {
      historySaveTimer = null
      const ok = await httpHistorySave(toIpcPayload(history.value))
      historyPersistFailed.value = !ok
    }, 200)
  }

  function remember(entry) {
    const normalized = normalizeHttpHistoryEntry(entry)
    if (!normalized) return
    const key = httpHistoryEntryKey(normalized)
    history.value = [normalized, ...history.value.filter((item) => httpHistoryEntryKey(item) !== key)].slice(
      0,
      HISTORY_LIMIT
    )
    persistHistory()
  }

  async function clearHistory() {
    history.value = []
    if (isDesktop) {
      const ok = await httpHistorySave([])
      historyPersistFailed.value = !ok
      return
    }
    try {
      localStorage.removeItem(HISTORY_KEY)
      historyPersistFailed.value = false
    } catch {
      historyPersistFailed.value = true
    }
  }

  onUnmounted(() => {
    clearTimeout(historySaveTimer)
    if (isDesktop && historyReady) void httpHistorySave(toIpcPayload(history.value))
  })

  return {
    history,
    historyPersistFailed,
    markReady,
    persistHistory,
    remember,
    clearHistory
  }
}
