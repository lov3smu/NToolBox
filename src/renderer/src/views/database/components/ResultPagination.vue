<template>
  <div class="footer-pagination">
    <button class="pagination-btn" :disabled="!page || page <= 1" :title="t('首页')" @click="emit('first')">
      <AppIcon name="chevrons-left" />
    </button>
    <button class="pagination-btn" :disabled="!page || page <= 1" :title="t('上一页')" @click="emit('prev')">
      <AppIcon name="chevron-left" />
    </button>
    <AppInput
      :model-value="jumpPage"
      type="number"
      class="pagination-input"
      plain
      min="1"
      :max="totalPages || 1"
      :title="t('输入页码回车跳转')"
      @update:model-value="onJumpInput"
      @keyup.enter="emit('jump')"
    />
    <span class="pagination-separator">/</span>
    <span class="pagination-total">{{ totalPages || 1 }}</span>
    <button
      class="pagination-btn"
      :disabled="!page || page >= (totalPages || 1)"
      :title="t('下一页')"
      @click="emit('next')"
    >
      <AppIcon name="chevron-right" />
    </button>
    <button
      class="pagination-btn"
      :disabled="!page || page >= (totalPages || 1)"
      :title="t('末页')"
      @click="emit('last')"
    >
      <AppIcon name="chevrons-right" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

import { AppIcon, AppInput } from '@/components'

defineProps({
  page: { type: Number, default: 0 },
  jumpPage: { type: [Number, String], default: '' },
  totalPages: { type: Number, default: 0 }
})

const emit = defineEmits(['first', 'prev', 'next', 'last', 'jump', 'update:jumpPage'])

function onJumpInput(value) {
  if (value === '' || value === null || value === undefined) {
    emit('update:jumpPage', '')
    return
  }
  const parsed = Number(value)
  emit('update:jumpPage', Number.isFinite(parsed) ? parsed : '')
}
</script>
