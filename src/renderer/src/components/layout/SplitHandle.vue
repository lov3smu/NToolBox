<template>
  <div
    :class="[
      $style['split-handle'],
      'split-handle',
      orientation === 'vertical' ? $style['is-vertical'] : $style['is-horizontal'],
      { [$style['is-resizing']]: resizing }
    ]"
    role="separator"
    :aria-orientation="orientation"
    :aria-label="label"
    tabindex="0"
  />
</template>

<script setup lang="ts">
import type { PropType } from 'vue'

defineProps({
  orientation: {
    type: String as PropType<'vertical' | 'horizontal'>,
    default: 'vertical'
  },
  resizing: Boolean,
  label: {
    type: String,
    default: ''
  }
})
</script>

<style module lang="scss" src="./SplitHandle.module.scss"></style>
