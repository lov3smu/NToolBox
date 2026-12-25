import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getConfig, getPackageInfo, onConfigChanged, skillsList } from '@/ipc'
import { getDashboardTools, getRecentTools, normalizeRecentToolsLimit, setRecentToolsLimit } from '@shared/navTools'

// 最近使用记录 + 首屏数据的加载与配置变化同步
export function useDashboardData() {
  const version = ref('1.0.0')
  const config = ref<Record<string, any>>({})
  const recentTools = ref<any[]>([])
  const skills = ref<any[]>([])

  const recentLimit = computed(() => normalizeRecentToolsLimit(config.value?.app?.recent_tools_limit))
  const disabledModules = computed(() =>
    Array.isArray(config.value?.app?.disabled_modules) ? config.value.app.disabled_modules : []
  )

  const heroTool = computed(
    () =>
      recentTools.value[0] ||
      getDashboardTools(disabledModules.value).find((tool) => tool.path === '/wechat-formatter') ||
      getDashboardTools(disabledModules.value)[0]
  )

  let removeConfigListener = null
  let disposed = false

  onMounted(async () => {
    recentTools.value = getRecentTools(disabledModules.value)

    const [info, savedConfig, skillList] = await Promise.all([
      getPackageInfo(),
      getConfig(),
      skillsList().catch(() => [])
    ])
    if (disposed) return
    if (info?.version) {
      version.value = info.version
    }
    if (savedConfig) {
      config.value = savedConfig
      recentTools.value = getRecentTools(disabledModules.value)
    }
    if (Array.isArray(skillList)) {
      skills.value = skillList
    }

    removeConfigListener = onConfigChanged(async () => {
      if (disposed) return
      const nextConfig = await getConfig()
      if (disposed) return
      if (nextConfig) config.value = nextConfig
      setRecentToolsLimit(nextConfig?.app.recent_tools_limit)
      recentTools.value = getRecentTools(disabledModules.value)
    })
  })

  onUnmounted(() => {
    disposed = true
    removeConfigListener?.()
    removeConfigListener = null
  })

  return { config, version, skills, recentTools, recentLimit, heroTool }
}
