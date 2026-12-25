<template>
  <div v-if="show" v-modal-shell="{ onClose: () => emit('close') }" class="redis-dialog-overlay">
    <div class="redis-dialog confirm-dialog">
      <header class="redis-dialog-header">
        <h3>{{ title }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="emit('close')">
          <AppIcon name="close" />
        </AppButton>
      </header>
      <div class="redis-dialog-body">
        <p class="confirm-message">{{ message }}</p>
      </div>
      <footer class="redis-dialog-footer">
        <AppButton variant="secondary" @click="emit('close')">{{ t('取消') }}</AppButton>
        <AppButton :variant="danger ? 'danger' : 'primary'" @click="emit('confirm')">
          {{ confirmText || t('确定') }}
        </AppButton>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppButton, AppIcon } from '@/components'

defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: '' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '' },
  danger: { type: Boolean, default: false }
})

const emit = defineEmits(['confirm', 'close'])
</script>
