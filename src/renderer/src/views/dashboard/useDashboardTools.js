import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { openSettings } from '@/api'
import { t } from '@/i18n'
import {
  MARKET_PATH,
  SETTINGS_PATH,
  addToRecent,
  dashboardTools,
  getToolAccelerator,
  tools as allTools
} from '@shared/navTools'
import { formatAccelerator } from './accelerator'

const TOOL_GROUPS = [
  {
    key: 'primary',
    get title() {
      return t('核心工具')
    },
    get description() {
      return t('高频使用的开发与 AI 工具')
    }
  },
  {
    key: 'dev',
    get title() {
      return t('开发工具')
    },
    get description() {
      return t('格式转换、解析与请求调试')
    }
  },
  {
    key: 'content',
    get title() {
      return t('文本与内容')
    },
    get description() {
      return t('写作、排版与模板复用')
    }
  },
  {
    key: 'system',
    get title() {
      return t('系统与资源')
    },
    get description() {
      return t('剪贴板、密码与系统诊断')
    }
  },
  {
    key: ['file', 'settings'],
    get title() {
      return t('文件与系统')
    },
    get description() {
      return t('文件管理与应用设置')
    }
  }
]
const PICK_TOOL_PATHS = ['/image-hosting', '/markdown-editor', '/json-parser', '/clipboard']

// 导航注册表（shared/navTools.js）驱动的工具入口：精选卡片、分组与快捷键
export function useDashboardTools(config) {
  const router = useRouter()

  const tools = dashboardTools
  const marketTool = allTools.find((tool) => tool.path === MARKET_PATH)
  const picks = computed(() => PICK_TOOL_PATHS.map((path) => tools.find((tool) => tool.path === path)).filter(Boolean))

  const toolGroups = computed(() =>
    TOOL_GROUPS.map((group) => {
      const keys = Array.isArray(group.key) ? group.key : [group.key]
      return {
        ...group,
        title: t(group.title),
        description: t(group.description),
        tools: tools.filter((tool) => keys.includes(tool.menuGroup))
      }
    }).filter((group) => group.tools.length > 0)
  )

  function toolAccelerator(tool) {
    return getToolAccelerator(tool, config.value?.app?.shortcuts || {})
  }

  function toolShortcut(tool) {
    return formatAccelerator(toolAccelerator(tool))
  }

  function navigateTo(path) {
    const tool = tools.find((item) => item.path === path)
    if (tool) addToRecent(tool)

    if (path === SETTINGS_PATH) {
      openSettings()
    } else if (path === '/chat') {
      router.push({ path, query: { tab: 'chat' } })
    } else {
      router.push(path)
    }
  }

  return { tools, marketTool, picks, toolGroups, toolShortcut, navigateTo }
}
