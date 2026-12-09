<template>
  <div
    :class="[
      $style.splitHandle,
      'split-handle',
      orientation === 'vertical' ? $style.isVertical : $style.isHorizontal,
      { [$style.isResizing]: resizing }
    ]"
    role="separator"
    :aria-orientation="orientation"
    :aria-label="label"
    tabindex="0"
  />
</template>

<script setup lang="ts">
import type { SplitHandleProps } from './types'

withDefaults(defineProps<SplitHandleProps>(), {
  orientation: 'vertical',
  label: ''
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
