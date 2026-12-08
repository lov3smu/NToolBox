import { computed, nextTick, ref } from 'vue'
import {
  extensionsInstall,
  extensionsInstallFromFolder,
  navigateMainWindow,
  pluginsInstallFromFolder,
  skillsImport
} from '@/ipc'
import { useToast } from '@/composables'
import { t } from '@/i18n'

const AGENT_SKILL_PROMPT =
  '请帮我创建一个 NToolBox 技能（Skill）。开始前先向我确认技能名称、用途、输入参数和期望输出，然后生成完整的 skill.json 与 handler.js，并说明安装到用户技能目录的步骤。'

// 市场与安装域：市场可更新条目、安装菜单、目录/npm 安装与插件升级
export function useExtensionMarket({ busyName, reload }) {
  const { showSuccess, showError } = useToast()

  const marketSkills = ref<any[]>([])
  const installMenuOpen = ref(false)
  const installMenuRef = ref(null)
  const installTriggerRef = ref(null)
  const installDialogVisible = ref(false)
  const installDialogKind = ref('skill')

  const marketMap = computed(() => new Map(marketSkills.value.map((skill) => [skill.name, skill])))

  function marketUpdate(skill) {
    const entry = marketMap.value.get(skill.name)
    return entry?.status === 'update' ? entry : null
  }

  function toggleInstallMenu() {
    installMenuOpen.value = !installMenuOpen.value
    if (installMenuOpen.value) {
      nextTick(() => installMenuRef.value?.querySelector('.ext-install-option')?.focus())
    }
  }

  function closeInstallMenu({ restoreFocus = false } = {}) {
    if (!installMenuOpen.value) return
    installMenuOpen.value = false
    if (restoreFocus) installTriggerRef.value?.focus()
  }

  function onDocumentPointerDown(event) {
    if (!installMenuOpen.value) return
    if (installMenuRef.value?.contains(event.target)) return
    closeInstallMenu()
  }

  function onDocumentKeyDown(event) {
    if (!installMenuOpen.value || event.key !== 'Escape') return
    event.preventDefault()
    closeInstallMenu({ restoreFocus: true })
  }

  async function chooseInstall(action) {
    closeInstallMenu()

    if (action === 'plugin-folder') {
      await installPluginFromFolder()
      return
    }

    if (action === 'plugin-source') {
      installDialogKind.value = 'plugin'
      installDialogVisible.value = true
      return
    }

    if (action === 'folder') {
      await installFromFolder()
      return
    }

    if (action === 'source') {
      installDialogKind.value = 'skill'
      installDialogVisible.value = true
      return
    }

    const success = await navigateMainWindow({ path: '/chat', prompt: AGENT_SKILL_PROMPT })
    if (!success) {
      showError(t('无法打开 AI 助手'))
    }
  }

  async function onBundleInstalled(result) {
    if (Array.isArray(result?.skills)) {
      const connectorCount = Array.isArray(result.connectors) ? result.connectors.length : 0
      showSuccess(
        t('已安装插件 {name}（技能 {skills} · 连接器 {connectors}）', {
          name: result.name,
          skills: result.skills.length,
          connectors: connectorCount
        })
      )
    } else {
      showSuccess(t('已安装技能 {name}', { name: result.name }))
    }
    await reload()
  }

  async function installPluginFromFolder() {
    busyName.value = 'plugin-install'
    try {
      const result = await pluginsInstallFromFolder()
      if (result?.canceled) return
      if (result?.success) {
        await onBundleInstalled(result)
      } else {
        showError(result?.error || t('安装插件失败'))
      }
    } finally {
      busyName.value = ''
    }
  }

  async function installFromFolder() {
    busyName.value = 'local-install'
    try {
      const result = await extensionsInstallFromFolder()
      if (result?.canceled) return
      if (result?.success) {
        showSuccess(t('已安装技能 {name}', { name: result.name }))
        await reload()
      } else {
        showError(result?.error || t('安装技能失败'))
      }
    } finally {
      busyName.value = ''
    }
  }

  async function importSkillPackage() {
    if (busyName.value) return
    busyName.value = 'import'
    try {
      const result = await skillsImport()
      if (result?.canceled) return
      if (result?.success) {
        showSuccess(
          result.updated ? t('已更新技能 {name}', { name: result.name }) : t('已导入技能 {name}', { name: result.name })
        )
        await reload()
      } else {
        showError(result?.error || t('导入技能失败'))
      }
    } finally {
      busyName.value = ''
    }
  }

  async function updateExtension(skill) {
    busyName.value = skill.name
    try {
      const result = await extensionsInstall(skill.name)
      if (result?.success) {
        showSuccess(t('已更新扩展 {name}', { name: skill.name }))
        await reload()
      } else {
        showError(result?.error || t('更新扩展失败'))
      }
    } finally {
      busyName.value = ''
    }
  }

  return {
    marketSkills,
    marketUpdate,
    installMenuOpen,
    installMenuRef,
    installTriggerRef,
    installDialogVisible,
    installDialogKind,
    toggleInstallMenu,
    closeInstallMenu,
    onDocumentPointerDown,
    onDocumentKeyDown,
    chooseInstall,
    onBundleInstalled,
    installPluginFromFolder,
    installFromFolder,
    importSkillPackage,
    updateExtension
  }
}
