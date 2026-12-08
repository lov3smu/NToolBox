<template>
  <button
    ref="buttonRef"
    :type="type || undefined"
    :class="[rootClass, sizeClass, { 'btn-icon-danger': icon && variant === 'danger' }]"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
// 复用全局 .btn* 控件设计系统，因此不单独建 CSS Module
import { computed, ref } from 'vue'
import type { AppButtonProps } from './types'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']
const VARIANTS = ['primary', 'secondary', 'ghost', 'warning', 'danger']

const props = withDefaults(defineProps<AppButtonProps>(), {
  variant: 'secondary',
  size: 'md',
  icon: false,
  type: ''
})

const buttonRef = ref(null)

const sizeClass = computed(() => `btn-${SIZES.includes(props.size) ? props.size : 'md'}`)
const rootClass = computed(() =>
  props.icon ? 'btn-icon' : `btn btn-${VARIANTS.includes(props.variant) ? props.variant : 'secondary'}`
)

defineExpose({
  focus: () => buttonRef.value?.focus(),
  blur: () => buttonRef.value?.blur(),
  el: buttonRef
})
</script>
