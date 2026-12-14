import { computed, onMounted, onUnmounted, ref } from 'vue'
import { extensionsMarket, getConfig, mcpStatus, pluginsList, skillsList } from '@/ipc'
import { useToast } from '@/composables'
import { normalizeDisabledSkills, normalizeSkillOverrides } from '@shared/skillOverrides'
import { t } from '@/i18n'
import { useExtensionConnectors } from './useExtensionConnectors'
import { useExtensionPlugins } from './useExtensionPlugins'
import { useExtensionSkills } from './useExtensionSkills'
import { useExtensionMarket } from './useExtensionMarket'
import { useExtensionSandboxActions } from './useExtensionSandboxActions'

const CATEGORY_HINTS = {
  get plugins() {
    return t('插件把技能、连接器、命令、模板与只读面板打包在一起，一次安装即可使用全部组件。')
  },
  get skills() {
    return t('技能是 AI 助手可调用的指令与脚本，安装后按需触发。')
  },
  get connectors() {
    return t('连接器通过 MCP 协议把外部工具与数据接入 AI 助手。')
  }
}

// 扩展管理总装配：分类切换、汇总统计、筛选与跨域加载，模板仍从扁平返回值解构
export function useExtensionsManager(props) {
  const { showSuccess, showError } = useToast()

  const category = ref(props.initialCategory)
  const loading = ref(true)
  const busyName = ref('')
  const search = ref('')
  const filter = ref('all')

  const connectorDomain = useExtensionConnectors()
  const marketDomain = useExtensionMarket({ busyName, reload: () => load({ silent: true }) })
  const pluginDomain = useExtensionPlugins({ busyName, search, reload: () => load({ silent: true }) })
  const skillDomain = useExtensionSkills({
    busyName,
    search,
    filter,
    marketUpdate: marketDomain.marketUpdate,
    reload: () => load({ silent: true }),
    plugins: pluginDomain.plugins
  })
  const sandboxDomain = useExtensionSandboxActions({ reload: () => load({ silent: true }) })

  // 只有跨域编排用到的状态与方法留在装配层，其余随各域返回值展开给模板
  const { connectorCount, loadAudit } = connectorDomain
  const { marketSkills, marketUpdate, onDocumentPointerDown, onDocumentKeyDown } = marketDomain
  const { plugins, pluginUpdateCount, checkUpdates } = pluginDomain
  const { skills, disabledSkills, overrides, cancelEditDescription } = skillDomain

  const counts = computed(() => {
    const total = skills.value.length
    const builtin = skills.value.filter((skill) => skill.builtin).length
    const installed = total - builtin
    const updates = skills.value.filter((skill) => marketUpdate(skill)).length + pluginUpdateCount.value
    return { total, builtin, installed, updates, plugins: plugins.value.length }
  })

  const categories = computed(() => [
    {
      key: 'plugins',
      get label() {
        return t('插件')
      },
      count: counts.value.plugins
    },
    {
      key: 'skills',
      get label() {
        return t('技能')
      },
      count: counts.value.total
    },
    {
      key: 'connectors',
      get label() {
        return t('连接器')
      },
      count: connectorCount.value
    }
  ])

  const categoryHint = computed(() => t(CATEGORY_HINTS[category.value] || ''))

  const filterTabs = computed(() => [
    {
      key: 'all',
      get label() {
        return t('全部')
      },
      count: counts.value.total
    },
    {
      key: 'builtin',
      get label() {
        return t('内置')
      },
      count: counts.value.builtin
    },
    {
      key: 'installed',
      get label() {
        return t('已安装')
      },
      count: counts.value.installed
    }
  ])

  const searchPlaceholder = computed(() =>
    t(category.value === 'plugins' ? '搜索插件名称、描述或组件' : '搜索技能名称、描述或标签')
  )

  const emptyTitle = computed(() => {
    if (search.value.trim()) return t('没有找到匹配的扩展')
    return t(category.value === 'plugins' ? '还没有安装插件' : '还没有可用的技能')
  })

  const emptyHint = computed(() => {
    if (search.value.trim()) return t('试试更换关键词或清空搜索')
    return t(
      category.value === 'plugins'
        ? t('点击「安装插件」从本地目录或 npm、GitHub 添加')
        : t('点击「安装技能」添加，或让 Agent 为你创建')
    )
  })

  function switchCategory(next) {
    if (category.value === next) return
    category.value = next
    filter.value = 'all'
    cancelEditDescription()
    if (next === 'connectors') loadAudit()
  }

  async function load({ silent = false, refresh: forceRefresh = false } = {}) {
    if (!silent) loading.value = true
    try {
      const [skillsResult, marketResult, pluginsResult, config, statuses] = await Promise.all([
        skillsList(),
        extensionsMarket({ refresh: forceRefresh }),
        pluginsList(),
        getConfig(),
        mcpStatus()
      ])
      skills.value = Array.isArray(skillsResult) ? skillsResult : []
      marketSkills.value = Array.isArray(marketResult) ? marketResult : marketResult?.items || []
      plugins.value = Array.isArray(pluginsResult) ? pluginsResult : []
      disabledSkills.value = normalizeDisabledSkills(config?.extensions.disabled_skills)
      overrides.value = normalizeSkillOverrides(config?.extensions.skill_overrides)
      const configured = Array.isArray(config?.extensions.mcp_servers) ? config.extensions.mcp_servers.length : 0
      connectorCount.value = Math.max(Array.isArray(statuses) ? statuses.length : 0, configured)
    } catch (error) {
      showError(t('加载扩展失败：{error}', { error: error?.message || t('未知错误') }))
    } finally {
      loading.value = false
    }
  }

  async function refresh() {
    await load({ silent: true, refresh: true })
    showSuccess(t('扩展列表已刷新'))
  }

  onMounted(() => {
    document.addEventListener('pointerdown', onDocumentPointerDown)
    document.addEventListener('keydown', onDocumentKeyDown)
    load().then(() => {
      if (plugins.value.length) checkUpdates({ silent: true })
      if (category.value === 'connectors') loadAudit()
    })
  })

  onUnmounted(() => {
    document.removeEventListener('pointerdown', onDocumentPointerDown)
    document.removeEventListener('keydown', onDocumentKeyDown)
  })

  return {
    category,
    loading,
    busyName,
    search,
    filter,
    counts,
    categories,
    categoryHint,
    filterTabs,
    searchPlaceholder,
    emptyTitle,
    emptyHint,
    refresh,
    switchCategory,
    ...connectorDomain,
    ...marketDomain,
    ...pluginDomain,
    ...skillDomain,
    ...sandboxDomain
  }
}
