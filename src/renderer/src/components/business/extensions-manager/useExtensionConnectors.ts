import { ref } from 'vue'
import { mcpAudit, mcpAuditClear } from '@/ipc'
import { useToast } from '@/composables'
import { t } from '@/i18n'

// 连接器域：MCP 连接器数量与工具调用审计（列表 / 刷新 / 清空）
export function useExtensionConnectors() {
  const { showSuccess, showError } = useToast()

  const connectorCount = ref(0)
  const auditEntries = ref<any[]>([])
  const auditLoading = ref(false)

  async function loadAudit() {
    if (auditLoading.value) return
    auditLoading.value = true
    try {
      const list = await mcpAudit({ limit: 100 })
      auditEntries.value = Array.isArray(list) ? list : []
    } finally {
      auditLoading.value = false
    }
  }

  async function clearAudit() {
    if (auditLoading.value || !auditEntries.value.length) return
    const result = await mcpAuditClear()
    if (result?.success) {
      auditEntries.value = []
      showSuccess(t('调用记录已清空'))
    } else {
      showError(t('清空调用记录失败'))
    }
  }

  function formatAuditTime(value) {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? String(value || '') : date.toLocaleString()
  }

  return {
    connectorCount,
    auditEntries,
    auditLoading,
    loadAudit,
    clearAudit,
    formatAuditTime
  }
}
