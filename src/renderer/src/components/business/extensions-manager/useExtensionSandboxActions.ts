import { ref } from 'vue'
import { pluginsRunAction } from '@/ipc'
import { useToast } from '@/composables'
import { getSandboxPermission } from '@shared/pluginSandbox'
import { PLUGIN_PERMISSIONS } from '@shared/pluginBundle'
import { t } from '@/i18n'

// 沙箱动作域：执行插件的声明式动作，并提供沙箱/插件权限标签
export function useExtensionSandboxActions({ reload }) {
  const { showSuccess, showError } = useToast()

  const busyAction = ref('')

  function sandboxPermissionLabel(id) {
    const permission = getSandboxPermission(id)
    return permission ? t(permission.label) : id
  }

  function pluginPermissionLabel(id) {
    const permission = PLUGIN_PERMISSIONS.find((item) => item.id === id)
    return permission ? permission.label : id
  }

  async function runSandboxAction(plugin, action) {
    const key = `${plugin.name}:${action.id}`
    if (busyAction.value) return
    busyAction.value = key
    try {
      const result = await pluginsRunAction(plugin.name, action.id)
      if (!result?.success) {
        if (!result?.canceled) showError(result?.error || t('插件动作运行失败'))
        return
      }
      showSuccess(
        result.outputMode === 'notification'
          ? t('已运行「{name}」，结果已发送通知', { name: action.title })
          : t('已运行「{name}」，结果已复制到剪贴板', { name: action.title })
      )
      await reload()
    } finally {
      busyAction.value = ''
    }
  }

  return {
    busyAction,
    sandboxPermissionLabel,
    pluginPermissionLabel,
    runSandboxAction
  }
}
