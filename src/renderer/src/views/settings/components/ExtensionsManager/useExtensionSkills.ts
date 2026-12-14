import { computed, ref } from 'vue'
import { patchConfig, skillsApprove, skillsExport, skillsUninstall } from '@/ipc'
import { useToast } from '@/composables'
import { t } from '@/i18n'

// 技能域：技能列表、启停、描述覆盖、脚本授权、导出、卸载与详情弹窗
export function useExtensionSkills({ busyName, search, filter, marketUpdate, reload, plugins = null }) {
  const { showSuccess, showError } = useToast()

  const skills = ref<any[]>([])
  const disabledSkills = ref<any[]>([])
  const overrides = ref<Record<string, any>>({})
  const detailVisible = ref(false)
  const detailSkill = ref(null)
  const pendingUninstall = ref(null)
  const confirmVisible = ref(false)
  const editingName = ref('')
  const descriptionDraft = ref('')

  const filteredSkills = computed(() => {
    const keyword = search.value.trim().toLowerCase()
    return skills.value
      .filter((skill) => {
        if (filter.value === 'builtin' && !skill.builtin) return false
        if (filter.value === 'installed' && skill.builtin) return false
        if (!keyword) return true
        return [skill.name, skill.description, skill.baseDescription, skill.author, ...(skill.tags || [])]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(keyword))
      })
      .sort((a, b) => {
        if (Boolean(a.builtin) !== Boolean(b.builtin)) return a.builtin ? 1 : -1
        return a.name.localeCompare(b.name)
      })
  })

  const confirmMessage = computed(() =>
    pendingUninstall.value
      ? t('确定要卸载扩展 {name} 吗？本地安装的文件会被删除。', { name: pendingUninstall.value.name })
      : ''
  )

  function isSkillEnabled(skill) {
    return skill.enabled !== false
  }

  function badgeText(skill) {
    if (!isSkillEnabled(skill)) return t('已停用')
    if (skill.builtin) return t('内置')
    if (marketUpdate(skill)) return t('可更新')
    return t('已安装')
  }

  function badgeTone(skill) {
    if (!isSkillEnabled(skill)) return 'warning'
    if (skill.builtin) return 'neutral'
    if (marketUpdate(skill)) return 'warning'
    return 'success'
  }

  async function approveSkillScript(skill) {
    busyName.value = skill.name
    try {
      const result = await skillsApprove(skill.name)
      if (result?.canceled) return
      if (!result?.success) {
        showError(result?.error || t('授权脚本失败'))
        return
      }
      showSuccess(t('已授权技能 {name} 的脚本', { name: skill.name }))
      await reload()
    } finally {
      busyName.value = ''
    }
  }

  async function exportSkill(skill) {
    if (busyName.value) return
    busyName.value = `export:${skill.name}`
    try {
      const result = await skillsExport(skill.name)
      if (result?.canceled) return
      if (result?.success) showSuccess(t('已导出技能 {name}', { name: result.name }))
      else showError(result?.error || t('导出技能失败'))
    } finally {
      busyName.value = ''
    }
  }

  async function toggleEnabled(skill) {
    if (busyName.value) return
    const currentlyEnabled = isSkillEnabled(skill)
    const owner = (plugins?.value || []).find((plugin) => (plugin.skills || []).includes(skill.name))
    if (!currentlyEnabled && owner && owner.enabled === false) {
      showError(t('插件 {name} 已停用，请先启用插件', { name: owner.name }))
      return
    }
    busyName.value = `toggle:${skill.name}`
    const next = new Set(disabledSkills.value)
    if (currentlyEnabled) next.add(skill.name)
    else next.delete(skill.name)
    const disabled = Array.from(next)
    try {
      const ok = await patchConfig({ extensions: { disabled_skills: disabled } })
      if (!ok) {
        showError(t('保存失败：{error}', { error: t('配置保存失败') }))
        return
      }
      disabledSkills.value = disabled
      skills.value = skills.value.map((item) =>
        item.name === skill.name ? { ...item, enabled: !isSkillEnabled(skill) } : item
      )
      showSuccess(
        currentlyEnabled ? t('已停用 {name}', { name: skill.name }) : t('已启用 {name}', { name: skill.name })
      )
    } finally {
      busyName.value = ''
    }
  }

  function startEditDescription(skill) {
    editingName.value = skill.name
    descriptionDraft.value = overrides.value[skill.name]?.description || ''
  }

  function cancelEditDescription() {
    editingName.value = ''
    descriptionDraft.value = ''
  }

  async function persistDescription(skill, text) {
    busyName.value = `desc:${skill.name}`
    const next = { ...overrides.value }
    if (text) next[skill.name] = { ...(next[skill.name] || {}), description: text }
    else delete next[skill.name]
    try {
      const ok = await patchConfig({ extensions: { skill_overrides: next } })
      if (!ok) {
        showError(t('保存失败：{error}', { error: t('配置保存失败') }))
        return
      }
      overrides.value = next
      skills.value = skills.value.map((item) =>
        item.name === skill.name ? { ...item, description: text || item.baseDescription || item.description } : item
      )
      showSuccess(t('技能描述已更新'))
      cancelEditDescription()
    } finally {
      busyName.value = ''
    }
  }

  function saveDescription(skill) {
    if (busyName.value) return
    return persistDescription(skill, descriptionDraft.value.trim().slice(0, 500))
  }

  function resetDescription(skill) {
    if (busyName.value) return
    descriptionDraft.value = ''
    return persistDescription(skill, '')
  }

  function showDetails(skill) {
    detailSkill.value = skill
    detailVisible.value = true
  }

  function requestUninstall(skill) {
    pendingUninstall.value = skill
    confirmVisible.value = true
  }

  function cancelUninstall() {
    pendingUninstall.value = null
    confirmVisible.value = false
  }

  async function confirmUninstall() {
    const skill = pendingUninstall.value
    if (!skill) return
    busyName.value = skill.name
    try {
      const result = await skillsUninstall(skill.name)
      if (result?.success) {
        showSuccess(t('已卸载扩展 {name}', { name: skill.name }))
        if (detailSkill.value?.name === skill.name) detailVisible.value = false
        await reload()
      } else {
        showError(result?.error || t('卸载扩展失败'))
      }
    } finally {
      busyName.value = ''
      cancelUninstall()
    }
  }

  return {
    skills,
    disabledSkills,
    overrides,
    detailVisible,
    detailSkill,
    confirmVisible,
    confirmMessage,
    editingName,
    descriptionDraft,
    filteredSkills,
    isSkillEnabled,
    badgeText,
    badgeTone,
    approveSkillScript,
    exportSkill,
    toggleEnabled,
    startEditDescription,
    cancelEditDescription,
    persistDescription,
    saveDescription,
    resetDescription,
    showDetails,
    requestUninstall,
    cancelUninstall,
    confirmUninstall
  }
}
