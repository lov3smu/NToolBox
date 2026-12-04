import { computed, ref } from 'vue'
import { openSettings } from '@/api'
import { addToRecent, getRecentTools, SETTINGS_PATH } from '@shared/navTools'
import { addRecentAction, getRecentActions } from '@/utils/recentActions'

// 最近项域：最近使用的工具、最近动作记录与工具直达
export function useRecentItems({ router, close }) {
  const recentTools = computed(() => getRecentTools())
  const recentList = ref(getRecentActions())

  function rememberAction(action) {
    if (!action || action.group === 'tool') return
    addRecentAction({
      id: action.recordId || action.id,
      title: action.title,
      subtitle: action.subtitle || ''
    })
  }

  function selectTool(tool) {
    if (tool.path === SETTINGS_PATH) {
      openSettings()
    } else {
      router.push(tool.path)
    }
    addToRecent(tool)
    close()
  }

  return {
    recentTools,
    recentList,
    rememberAction,
    selectTool
  }
}
