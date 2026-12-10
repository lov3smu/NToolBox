<template>
  <div :class="['conn-row', { 'is-start': start }]">
    <span class="conn-row-label">{{ label ? t(label) : '' }}</span>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

defineProps({
  label: { type: String, default: '' },
  start: { type: Boolean, default: false }
})
</script>
