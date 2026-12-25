import { computed, ref } from 'vue'
import { useToast } from '@/composables'
import { getLastIpcError } from '@/ipc'
import { t } from '@/i18n'
import { normalizeRedisConnection } from '@shared/redisClient'
import { REDIS_DEFAULT_TAB } from './redisTabs'

export const REDIS_PAGE_KEY = Symbol('redisPage')

export function toPlainRecord(value) {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return value
  }
}

export function unwrapResult(result) {
  if (result && result.success === true) return result
  const error = (result && result.error) || ''
  const detail = error && error !== 'API not available' ? error : getLastIpcError()
  throw new Error(detail || t('操作失败'))
}

export function createRedisState() {
  const { showError, showSuccess } = useToast()

  const connections = ref<any[]>([])
  const selectedName = ref('')
  const selectedConnection = computed(() => connections.value.find((item) => item.name === selectedName.value) || null)
  const connected = computed(() => selectedConnection.value?.active === true)
  const activeDb = ref(0)
  const activeTab = ref(REDIS_DEFAULT_TAB)
  const readOnly = computed(() => selectedConnection.value?.readOnly === true)

  const showDialog = ref(false)
  const editingName = ref('')
  const draft = ref<any>(createDraft())
  const busy = ref(false)

  function createDraft() {
    return normalizeRedisConnection({})
  }

  return {
    showError,
    showSuccess,
    connections,
    selectedName,
    selectedConnection,
    connected,
    activeDb,
    activeTab,
    readOnly,
    showDialog,
    editingName,
    draft,
    busy,
    createDraft
  }
}

export function recordConnectionActive(connections, name, active) {
  const record = connections.find((item) => item.name === name)
  if (record) record.active = active
}
