<template>
  <div
    v-if="show"
    v-modal-shell="{ onClose: () => emit('close'), closeOnOutside }"
    :class="['dialog-overlay', overlayClass]"
  >
    <div :class="['dialog', sizeClass, dialogClass]">
      <div class="dialog-header">
        <slot name="header">
          <h3>{{ title }}</h3>
        </slot>
        <slot name="header-actions" />
        <AppButton icon size="sm" :title="t('关闭')" :disabled="closeDisabled" @click="emit('close')">
          <AppIcon name="close" />
        </AppButton>
      </div>
      <slot />
      <div v-if="$slots.footer" class="dialog-footer">
        <slot name="footer" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import { AppIcon, AppButton } from '@/components'

const props = defineProps({
  show: { type: Boolean, required: true },
  title: { type: String, default: '' },
  size: { type: String, default: 'md' },
  dialogClass: { type: String, default: '' },
  overlayClass: { type: String, default: '' },
  closeOnOutside: { type: Boolean, default: false },
  closeDisabled: { type: Boolean, default: false }
})

const emit = defineEmits(['close'])

const sizeClass = computed(() => {
  if (props.size === 'large') return 'dialog-large'
  if (props.size === 'wide') return 'dialog-wide'
  return ''
})
</script>
