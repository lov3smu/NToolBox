<template>
  <Teleport to="body">
    <Transition name="toast">
      <div
        v-if="visible"
        :class="[$style.toast, $style[type], $style[`is-${sizeClass}`]]"
        :role="type === 'error' ? 'alert' : 'status'"
      >
        <span v-if="type === 'loading'" :class="$style['toast-spinner']" aria-hidden="true"></span>
        <span v-else :class="$style['toast-icon']" aria-hidden="true">{{ icon }}</span>
        <span :class="$style['toast-message']">{{ message }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  message: {
    type: String,
    default: ''
  },
  type: {
    type: String,
    default: 'success'
  },
  size: {
    type: String,
    default: 'md'
  }
})

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))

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

<style module lang="scss" src="./Toast.module.scss"></style>
