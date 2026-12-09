import { computed, ref } from 'vue'
import { useUpdateCenter } from '@/composables'
import { t } from '@/i18n'

// 更新中心状态与进度：阶段徽标、下载进度、页签与历史展开
export function useUpdateStatus() {
  const { updateCenter: center } = useUpdateCenter()

  const activeTab = ref('app')
  const historyOpen = ref(false)

  const hasUpdate = computed(() => ['available', 'downloading', 'downloaded', 'installing'].includes(center.phase))

  const progressValue = computed(() => Math.max(0, Math.min(100, Math.round(center.progress ?? 0))))

  const latestVersionText = computed(() => {
    if (center.currentVersion) {
      return t('{name} 已是最新版本（v{version}）。', { name: center.appName, version: center.currentVersion })
    }
    return t('{name} 已是最新版本。', { name: center.appName })
  })

  const badgeText = computed(() => {
    switch (center.phase) {
      case 'checking':
        return t('检查中')
      case 'available':
        return t('发现新版本')
      case 'downloading':
        return `${progressValue.value}%`
      case 'downloaded':
        return t('已下载')
      case 'installing':
        return t('安装中')
      case 'not-available':
        return t('已是最新')
      case 'error':
        return t('检查失败')
      case 'dev-environment':
        return t('开发环境')
      default:
        return ''
    }
  })

  const badgeTone = computed(() => {
    switch (center.phase) {
      case 'available':
      case 'downloading':
        return 'primary'
      case 'downloaded':
      case 'not-available':
        return 'success'
      case 'error':
        return 'danger'
      case 'installing':
        return 'warning'
      default:
        return 'neutral'
    }
  })

  return {
    center,
    activeTab,
    historyOpen,
    hasUpdate,
    progressValue,
    latestVersionText,
    badgeText,
    badgeTone
  }
}
