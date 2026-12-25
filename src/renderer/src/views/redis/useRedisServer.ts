import { computed, ref } from 'vue'
import { t } from '@/i18n'
import { redisServer } from '@/ipc'
import { unwrapResult } from './redisState'
import { formatUptime } from './redisFormat'

export function findInfoValue(sections, key) {
  for (const section of Array.isArray(sections) ? sections : []) {
    const entry = (section.entries || []).find((item) => item.key === key)
    if (entry) return entry.value
  }
  return ''
}

export function useRedisServer(state) {
  const { selectedConnection, connected, activeDb, showError } = state

  const loading = ref(false)
  const info = ref('')
  const sections = ref<any[]>([])
  const dbSize = ref(0)
  const loadedAt = ref(0)

  const overview = computed(() => {
    if (!sections.value.length) return []
    const uptime = Number(findInfoValue(sections.value, 'uptime_in_seconds') || 0)
    return [
      { label: t('Redis 版本'), value: findInfoValue(sections.value, 'redis_version') || '—' },
      { label: t('运行模式'), value: findInfoValue(sections.value, 'redis_mode') || '—' },
      { label: t('操作系统'), value: findInfoValue(sections.value, 'os') || '—' },
      { label: t('运行时长'), value: formatUptime(uptime) },
      { label: t('客户端连接'), value: findInfoValue(sections.value, 'connected_clients') || '—' },
      { label: t('使用内存'), value: findInfoValue(sections.value, 'used_memory_human') || '—' },
      { label: t('内存峰值'), value: findInfoValue(sections.value, 'used_memory_peak_human') || '—' },
      { label: t('命令处理数'), value: findInfoValue(sections.value, 'total_commands_processed') || '—' },
      { label: t('命中率'), value: hitRate() },
      { label: t('当前库键数'), value: String(dbSize.value) }
    ]
  })

  function hitRate() {
    const hits = Number(findInfoValue(sections.value, 'keyspace_hits') || 0)
    const misses = Number(findInfoValue(sections.value, 'keyspace_misses') || 0)
    if (!hits && !misses) return '—'
    return `${((hits / (hits + misses)) * 100).toFixed(1)}%`
  }

  function reset() {
    info.value = ''
    sections.value = []
    dbSize.value = 0
    loadedAt.value = 0
  }

  async function refresh({ silent = false } = {}) {
    if (!selectedConnection.value || !connected.value) {
      if (!silent) showError(t('请先连接 Redis'))
      return
    }
    loading.value = true
    try {
      const result = unwrapResult(await redisServer(selectedConnection.value.name, activeDb.value))
      info.value = result.info || ''
      sections.value = result.sections || []
      dbSize.value = result.dbSize || 0
      loadedAt.value = Date.now()
    } catch (error) {
      if (!silent) showError(error?.message || t('读取服务器信息失败'))
    } finally {
      loading.value = false
    }
  }

  return { loading, info, sections, dbSize, loadedAt, overview, refresh, reset }
}
