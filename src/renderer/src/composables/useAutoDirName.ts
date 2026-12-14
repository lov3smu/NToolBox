import { ref, watch } from 'vue'
import { t } from '@/i18n'

export function useAutoDirName(usage) {
  const dirName = ref('')
  const autoMode = ref(true)

  function updateDirName(force = false) {
    if (force) autoMode.value = true
    if (!autoMode.value && dirName.value.trim() !== '') return
    autoMode.value = true
    const now = new Date()
    const monthDay = now.toISOString().slice(5, 10).replace(/-/g, '')
    const usageText = usage.value?.trim() || ''
    dirName.value = usageText ? `${monthDay}-${usageText}` : t('{p0}-脚本', { p0: monthDay })
  }

  function markDirNameManual() {
    autoMode.value = false
  }

  watch(usage, () => updateDirName())

  return {
    dirName,
    updateDirName,
    markDirNameManual
  }
}
