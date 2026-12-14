<template>
  <div class="string-editor">
    <div class="editor-toolbar">
      <span class="editor-hint">{{ t('字符串值') }}</span>
      <span class="toolbar-spacer" />
      <span class="editor-count">{{ draft.length }} / {{ page.browser.value.total }}</span>
      <CopyButton size="sm" :text="draft" :title="t('复制值')" />
      <AppButton v-if="jsonAvailable" size="sm" variant="ghost" @click="formatJson">
        {{ t('格式化 JSON') }}
      </AppButton>
      <AppButton size="sm" variant="secondary" :disabled="!dirty" @click="reset">{{ t('撤销修改') }}</AppButton>
      <AppButton size="sm" variant="primary" :disabled="!dirty || page.readOnly" @click="save">{{
        t('保存')
      }}</AppButton>
    </div>
    <AppTextarea v-model="draft" class="string-textarea" mono :readonly="page.readOnly" :placeholder="t('空字符串')" />
    <p v-if="page.readOnly" class="editor-readonly-hint">{{ t('只读连接不允许修改值') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppTextarea, CopyButton } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'
import { formatJsonText } from '../redisFormat'

const page: any = inject(REDIS_PAGE_KEY)

const draft = ref('')
const original = ref('')

watch(
  () => page.browser.value.items?.[0]?.value ?? '',
  (value) => {
    original.value = String(value)
    draft.value = String(value)
  },
  { immediate: true }
)

const dirty = computed(() => draft.value !== original.value)
const jsonAvailable = computed(() => formatJsonText(draft.value) !== null)

function reset() {
  draft.value = original.value
}

function formatJson() {
  const formatted = formatJsonText(draft.value)
  if (formatted !== null) draft.value = formatted
}

async function save() {
  const success = await page.browser.mutate({ action: 'setString', value: draft.value }, { message: t('值已保存') })
  if (success) {
    original.value = draft.value
    await page.browser.reloadSelection()
  }
}
</script>
