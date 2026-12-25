import { ref } from 'vue'
import { t } from '@/i18n'
import { getLastIpcError, redisCommand } from '@/ipc'
import { formatRedisReply } from './redisFormat'

const MAX_ENTRIES = 200
const MAX_HISTORY = 100

export function useRedisConsole(state) {
  const { selectedConnection, connected, activeDb, showError } = state

  const input = ref('')
  const entries = ref<any[]>([])
  const history = ref<string[]>([])
  const historyIndex = ref(-1)
  const running = ref(false)

  function requireConnection() {
    if (!selectedConnection.value || !connected.value) {
      showError(t('请先连接 Redis'))
      return null
    }
    return selectedConnection.value
  }

  async function execute(command = input.value) {
    const line = String(command || '').trim()
    if (!line) return
    const connection = requireConnection()
    if (!connection) return
    running.value = true
    const startedAt = Date.now()
    try {
      const result = await redisCommand(connection.name, line, activeDb.value)
      if (!result || result.success !== true) {
        const detail = result?.error && result.error !== 'API not available' ? result.error : getLastIpcError()
        entries.value.push({
          command: line,
          ok: false,
          output: detail || t('命令执行失败'),
          elapsedMs: Date.now() - startedAt,
          at: Date.now()
        })
      } else {
        entries.value.push({
          command: line,
          ok: true,
          output: formatRedisReply(result.reply),
          elapsedMs: result.elapsedMs ?? Date.now() - startedAt,
          at: Date.now()
        })
      }
    } catch (error) {
      entries.value.push({
        command: line,
        ok: false,
        output: error?.message || t('命令执行失败'),
        elapsedMs: Date.now() - startedAt,
        at: Date.now()
      })
    } finally {
      running.value = false
      if (history.value[history.value.length - 1] !== line) history.value.push(line)
      if (history.value.length > MAX_HISTORY) history.value.splice(0, history.value.length - MAX_HISTORY)
      historyIndex.value = -1
      if (entries.value.length > MAX_ENTRIES) entries.value.splice(0, entries.value.length - MAX_ENTRIES)
      input.value = ''
    }
  }

  function previousCommand() {
    if (!history.value.length) return
    if (historyIndex.value < 0) historyIndex.value = history.value.length - 1
    else historyIndex.value = Math.max(0, historyIndex.value - 1)
    input.value = history.value[historyIndex.value]
  }

  function nextCommand() {
    if (historyIndex.value < 0) return
    if (historyIndex.value >= history.value.length - 1) {
      historyIndex.value = -1
      input.value = ''
      return
    }
    historyIndex.value += 1
    input.value = history.value[historyIndex.value]
  }

  function clear() {
    entries.value = []
  }

  return { input, entries, history, running, execute, previousCommand, nextCommand, clear }
}
