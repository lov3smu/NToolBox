import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { openSettings } from '@/ipc'
import { t } from '@/i18n'
import { iconSvg } from '@/icons'

// 顶部统计卡片：可用工具 / 技能 / 连接器 / 数据库 / Redis / 模型服务商
export function useDashboardStats({ config, skills, tools, toolGroups, emit }) {
  const router = useRouter()

  const connectionCount = computed(() => (config.value?.database?.connections || []).length)
  const redisCount = computed(() => (config.value?.redis?.connections || []).length)
  const connectorCount = computed(
    () => (config.value?.extensions?.mcp_servers || []).filter((server) => server && server.enabled !== false).length
  )
  const aiProviderCount = computed(
    () => Object.values(config.value?.ai?.keys || {}).filter((key) => typeof key === 'string' && key.trim()).length
  )

  const skillSummary = computed(() => {
    const builtin = skills.value.filter((skill) => skill.builtin).length
    return { total: skills.value.length, builtin, installed: skills.value.length - builtin }
  })

  const stats = computed(() => [
    {
      key: 'tools',
      label: t('可用工具'),
      value: tools.value.length,
      hint: t('{count} 个分类', { count: toolGroups.value.length }),
      tone: 'accent',
      actionLabel: t('搜索工具'),
      action: () => emit('open-search'),
      icon: iconSvg('layout-grid')
    },
    {
      key: 'skills',
      label: t('可用技能'),
      value: skillSummary.value.total,
      hint: skillSummary.value.total
        ? t('内置 {builtin} · 已安装 {installed}', {
            builtin: skillSummary.value.builtin,
            installed: skillSummary.value.installed
          })
        : t('前往扩展市场安装'),
      tone: 'info',
      actionLabel: t('管理技能'),
      action: () => openSettings('extensions'),
      icon: iconSvg('layers')
    },
    {
      key: 'connectors',
      label: t('MCP 连接器'),
      value: connectorCount.value,
      hint: connectorCount.value ? t('已启用的连接器') : t('前往扩展管理添加'),
      tone: 'success',
      actionLabel: t('管理连接器'),
      action: () => openSettings('extensions'),
      icon: iconSvg('connector')
    },
    {
      key: 'database',
      label: t('数据库连接'),
      value: connectionCount.value,
      hint: connectionCount.value ? t('已保存的连接') : t('尚未添加连接'),
      tone: 'warning',
      actionLabel: t('打开数据库客户端'),
      action: () => router.push('/database'),
      icon: iconSvg('database')
    },
    {
      key: 'redis',
      label: t('Redis 连接'),
      value: redisCount.value,
      hint: redisCount.value ? t('已保存的连接') : t('尚未添加连接'),
      tone: 'brand-redis',
      actionLabel: t('打开 Redis 客户端'),
      action: () => router.push('/redis'),
      icon: iconSvg('redis')
    },
    {
      key: 'ai',
      label: t('模型服务商'),
      value: aiProviderCount.value,
      hint: aiProviderCount.value ? t('已配置服务商') : t('前往设置配置'),
      tone: 'neutral',
      actionLabel: t('配置模型服务商'),
      action: () => openSettings('api'),
      icon: iconSvg('sparkles')
    }
  ])

  return { stats }
}
