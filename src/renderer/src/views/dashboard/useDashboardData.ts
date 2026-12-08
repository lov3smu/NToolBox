import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getConfig, getPackageInfo, onConfigChanged, skillsList } from '@/api'
import { dashboardTools, getRecentTools, normalizeRecentToolsLimit, setRecentToolsLimit } from '@shared/navTools'

// 最近使用记录 + 首屏数据的加载与配置变化同步
export function useDashboardData() {
  const version = ref('1.0.0')
  const config = ref<Record<string, any>>({})
  const recentTools = ref<any[]>([])
  const skills = ref<any[]>([])

  const recentLimit = computed(() => normalizeRecentToolsLimit(config.value?.app?.recent_tools_limit))

  const heroTool = computed(
    () => recentTools.value[0] || dashboardTools.find((tool) => tool.path === '/wechat-formatter') || dashboardTools[0]
  )

  let removeConfigListener = null

  onMounted(async () => {
    recentTools.value = getRecentTools()

    const [info, savedConfig, skillList] = await Promise.all([
      getPackageInfo(),
      getConfig(),
      skillsList().catch(() => [])
    ])
    if (info?.version) {
      version.value = info.version
    }
    if (savedConfig) {
      config.value = savedConfig
    }
    if (Array.isArray(skillList)) {
      skills.value = skillList
    }

    removeConfigListener = onConfigChanged(async () => {
      const nextConfig = await getConfig()
      if (nextConfig) config.value = nextConfig
      setRecentToolsLimit(nextConfig?.app.recent_tools_limit)
      recentTools.value = getRecentTools()
    })
  })

  onUnmounted(() => {
    removeConfigListener?.()
  })

  return { config, version, skills, recentTools, recentLimit, heroTool }
}
