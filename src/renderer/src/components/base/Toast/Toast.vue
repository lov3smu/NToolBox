<template>
  <Teleport to="body">
    <Transition name="toast">
      <div
        v-if="visible"
        :class="[$style.toast, $style[type], $style[styleKey('is', sizeClass)]]"
        :role="type === 'error' ? 'alert' : 'status'"
      >
        <span v-if="type === 'loading'" :class="$style.toastSpinner" aria-hidden="true"></span>
        <span v-else :class="$style.toastIcon" aria-hidden="true">{{ icon }}</span>
        <span :class="$style.toastMessage">{{ message }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { normalizeComponentSize } from '@/constants/ui'
import { styleKey } from '@/utils/css'
import type { ToastProps } from './types'
import { computed } from 'vue'

const props = withDefaults(defineProps<ToastProps>(), {
  visible: false,
  message: '',
  type: 'success',
  size: 'md'
})

const sizeClass = computed(() => normalizeComponentSize(props.size))

const icon = computed(() => {
  switch (props.type) {
    case 'error':
      return '✗'
    case 'warning':
      return '⚠'
    case 'info':
      return 'ℹ'
    case 'loading':
      return ''
    default:
      return '✓'
  }
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
