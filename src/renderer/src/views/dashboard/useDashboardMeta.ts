import { computed } from 'vue'
import { platform } from '@/ipc'
import { t, getLocale } from '@/i18n'
import { DEFAULT_SHORTCUT_ACTIONS } from '@shared/shortcutActions'
import { formatAccelerator } from './accelerator'

// 页头问候与页脚信息：平台标识、搜索快捷键、时间与日期文案
export function useDashboardMeta(config) {
  const platformLabel = computed(() => {
    return { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[platform] || 'Web'
  })

  const searchShortcut = computed(() =>
    formatAccelerator(config.value?.app?.shortcuts?.global_search || DEFAULT_SHORTCUT_ACTIONS.global_search)
  )

  const greeting = computed(() => {
    const hour = new Date().getHours()
    if (hour < 5) return t('夜深了')
    if (hour < 9) return t('早上好')
    if (hour < 12) return t('上午好')
    if (hour < 14) return t('中午好')
    if (hour < 18) return t('下午好')
    return t('晚上好')
  })

  const dateText = computed(() =>
    new Intl.DateTimeFormat(getLocale() === 'en-US' ? 'en-US' : 'zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long'
    }).format(new Date())
  )

  return { greeting, dateText, platformLabel, searchShortcut }
}
