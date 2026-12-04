<template>
  <button
    ref="buttonRef"
    :type="type || null"
    :class="[rootClass, sizeClass, { 'btn-icon-danger': icon && variant === 'danger' }]"
  >
    <slot />
  </button>
</template>

<script setup>
import { computed, ref } from 'vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']
const VARIANTS = ['primary', 'secondary', 'ghost', 'warning', 'danger']

const props = defineProps({
  variant: { type: String, default: 'secondary' },
  size: { type: String, default: 'md' },
  icon: { type: Boolean, default: false },
  type: { type: String, default: '' }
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
