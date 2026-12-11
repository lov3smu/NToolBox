<template>
  <div class="pending-changes-bar">
    <div class="pending-changes-info">
      <span class="pending-changes-dot" />
      <span class="pending-changes-title">{{ title }}</span>
      <span class="pending-changes-counts">
        <span v-if="counts.updated" class="pending-change-chip"
          >{{ t('更新') }} {{ counts.updated }} {{ t('行') }}</span
        >
        <span v-if="counts.deleted" class="pending-change-chip removed">
          {{ t('删除') }} {{ counts.deleted }} {{ t('行') }}
        </span>
        <span v-if="counts.inserted" class="pending-change-chip added">
          {{ t('新增') }} {{ counts.inserted }} {{ t('行') }}
        </span>
      </span>
    </div>
    <div class="pending-changes-actions">
      <AppButton size="sm" :disabled="busy" @click="$emit('preview')">{{ t('预览 SQL') }}</AppButton>
      <AppButton size="sm" :disabled="busy" @click="$emit('discard')">{{ t('撤销') }}</AppButton>
      <AppButton variant="primary" size="sm" :disabled="busy" @click="$emit('save')">
        {{ busy ? t('提交中...') : t('提交修改') }}
      </AppButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppButton } from '@/components'

defineProps({
  title: { type: String, required: true },
  counts: { type: Object as any, required: true },
  busy: { type: Boolean, default: false }
})

defineEmits(['preview', 'discard', 'save'])
</script>
