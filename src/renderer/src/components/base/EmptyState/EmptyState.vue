<template>
  <div class="empty-state" :class="[$style[styleKey('is', sizeClass)], { [$style.isBordered]: bordered }]">
    <span v-if="icon" class="empty-state-icon">
      <AppIcon :name="icon" :stroke-width="1.6" />
    </span>
    <p v-if="title" class="empty-state-title">{{ title }}</p>
    <p v-if="description" class="empty-state-hint">{{ description }}</p>
    <div v-if="$slots.actions" class="empty-state-actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { styleKey } from '@/utils/css'
import type { EmptyStateProps } from './types'
import { computed } from 'vue'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = withDefaults(defineProps<EmptyStateProps>(), {
  icon: '',
  title: '',
  description: '',
  size: 'md',
  bordered: false
})

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))
</script>

<style module lang="scss" src="./style.module.scss"></style>
