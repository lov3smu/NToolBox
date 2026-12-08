import { computed, onMounted, ref } from 'vue'
import { useToast } from '@/composables'
import { getLocale, t } from '@/i18n'
import { imageHostSaveSettings, imageHostState, openSettings } from '@/api'
import {
  IMAGE_HOST_PROVIDERS,
  createDefaultImageHostSettings,
  getMissingRequiredFields,
  getProviderMeta,
  isProviderConfigured,
  normalizeImageHostSettings
} from '@shared/imageHosts'

// 图床配置状态：当前图床、必填项校验与保存（配置本身在 Settings → 图床配置）
export function useImageHostSettings({ applyHistoryPage }) {
  const providers = IMAGE_HOST_PROVIDERS
  const { showError, showInfo } = useToast()

  const settings = ref(createDefaultImageHostSettings())
  const saving = ref(false)
  const loading = ref(true)

  const activeMeta = computed(() => getProviderMeta(settings.value.active) || providers[0])
  const providerOptions = computed(() =>
    providers.map((provider) => ({
      value: provider.id,
      icon: provider.icon,
      label: `${t(provider.name)}${
        isProviderConfigured(provider.id, settings.value.providers[provider.id]) ? '' : t('（未配置）')
      }`
    }))
  )
  const missingFields = computed(() =>
    getMissingRequiredFields(activeMeta.value.id, settings.value.providers[activeMeta.value.id])
  )
  const activeConfigured = computed(() => missingFields.value.length === 0)
  const missingLabels = computed(() =>
    missingFields.value.map((field) => t(field.label)).join(getLocale() === 'en-US' ? ', ' : '、')
  )

  async function applySettings(next) {
    settings.value = normalizeImageHostSettings(next)
  }

  async function loadState() {
    const state = await imageHostState({ offset: 0 })
    if (state?.settings) await applySettings(state.settings)
    applyHistoryPage(state?.history)
  }

  async function persistSettings(options: any = {}) {
    if (saving.value) return false
    saving.value = true
    let response
    try {
      response = await imageHostSaveSettings(JSON.parse(JSON.stringify(settings.value)))
    } finally {
      saving.value = false
    }

    if (response?.success) {
      await applySettings(response.settings)
      applyHistoryPage(response.history)
      if (options.successMessage) showInfo(options.successMessage)
      return true
    }

    const state = await imageHostState({ offset: 0 })
    if (state?.settings) await applySettings(state.settings)
    applyHistoryPage(state?.history)
    showError(t('保存图床配置失败'))
    return false
  }

  async function onProviderSelect(value) {
    if (!value || value === settings.value.active) return
    settings.value.active = value
    await persistSettings({ successMessage: t('上传图床已切换为 {name}', { name: activeMeta.value.name }) })
  }

  async function onRenameChange() {
    await persistSettings()
  }

  function openConfig() {
    openSettings('image-hosting')
  }

  onMounted(async () => {
    await loadState()
    loading.value = false
  })

  return {
    settings,
    saving,
    loading,
    activeMeta,
    providerOptions,
    missingFields,
    activeConfigured,
    missingLabels,
    applySettings,
    loadState,
    persistSettings,
    onProviderSelect,
    onRenameChange,
    openConfig
  }
}
