<template>
  <PageLayout tool-path="/file-manager">
    <template #actions>
      <span class="file-manager-root" :title="basePath">{{ basePath || t('未设置文件管理目录') }}</span>
      <AppButton variant="primary" size="sm" @click="pickRoot">
        <AppIcon name="folder" />
        {{ t('选择目录') }}
      </AppButton>
    </template>
    <FileExplorer
      variant="page"
      :root-path="basePath"
      :operations="true"
      root-scope="file-manager"
      image-drag
      :open-file-on-click="false"
      :unset-description="t('请选择文件管理目录后再使用文件管理。')"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'FileManager' })
import { computed } from 'vue'
import { useConfig, useToast } from '@/composables'
import { PageLayout, FileExplorer, AppButton, AppIcon } from '@/components'
import { patchConfig, selectDirectory } from '@/ipc'
import { t } from '@/i18n'

const { config } = useConfig()
const { showError } = useToast()

const basePath = computed(() => config.value?.file_manager?.root_path || '')

async function pickRoot() {
  const directory = await selectDirectory()
  if (!directory) return
  const success = await patchConfig({ file_manager: { root_path: directory } })
  if (!success) showError(t('保存目录失败'))
}
</script>

<style scoped lang="scss">
.file-manager-root {
  max-width: 420px;
  overflow: hidden;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
