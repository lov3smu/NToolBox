<template>
  <div class="about-section">
    <div class="about-icon">
      <img :src="iconUrl" alt="NToolBox Logo" />
    </div>
    <div class="about-name">NToolBox</div>
    <div class="about-version">{{ t('版本: {version}', { version }) }}</div>
    <div class="about-description">
      {{ t('一款面向开发人员的多端工具集合平台，集成丰富工具 + AI大模型能力，启动快、功能全、更智能。') }}
    </div>
    <div class="about-author">{{ t('作者: {author}', { author }) }}</div>
    <div class="about-copyright">{{ year }} {{ author }}. All rights reserved.</div>
    <div class="about-buttons">
      <AppButton @click="checkUpdate">{{ t('检查更新') }}</AppButton>
      <AppButton :disabled="exporting" @click="exportDiagnostics">{{ t('导出诊断信息') }}</AppButton>
    </div>
    <div v-if="lastIpcError" class="about-ipc-error" role="status">
      {{ t('最近 IPC 错误：{message}', { message: lastIpcError }) }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { inject, onMounted, ref } from 'vue'
import { AppButton } from '@/components'
import { t } from '@/i18n'
import { diagnosticsExport, getLastIpcError } from '@/ipc'
import { useToast } from '@/composables'
import iconUrl from '@resources/icon.png'
import { SETTINGS_CONTEXT } from '../settingsContext'

const { author, checkUpdate, version, year } = inject(SETTINGS_CONTEXT) as any
const toast = useToast()
const exporting = ref(false)
const lastIpcError = ref(getLastIpcError())

onMounted(() => {
  lastIpcError.value = getLastIpcError()
})

async function exportDiagnostics() {
  if (exporting.value) return
  exporting.value = true
  try {
    const result = await diagnosticsExport()
    if (result?.canceled) return
    if (result?.success) toast.showSuccess(t('诊断信息已导出'))
    else toast.showError(result?.error || t('导出诊断信息失败'))
  } finally {
    exporting.value = false
  }
}
</script>
