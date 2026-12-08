import { useToast } from '@/composables'
import { t } from '@/i18n'
import { clipboardSetPaused } from '@/api'

// 记录开关：暂停/恢复由主进程持久化；历史条数与持久化策略来自 shared/clipboardSettings.js，在 Settings 中配置
export function useClipboardSettings({ paused }) {
  const { showInfo } = useToast()

  async function togglePause() {
    const next = await clipboardSetPaused(!paused.value)
    if (typeof next === 'boolean') {
      paused.value = next
      showInfo(next ? t('已暂停记录剪贴板') : t('已恢复记录剪贴板'))
    }
  }

  return { togglePause }
}
