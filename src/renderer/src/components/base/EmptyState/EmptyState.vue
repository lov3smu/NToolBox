<template>
  <div class="empty-state" :class="[$style[`is-${sizeClass}`], { [$style['is-bordered']]: bordered }]">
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
import { computed } from 'vue'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = defineProps({
  icon: { type: String, default: '' },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  size: { type: String, default: 'md' },
  bordered: { type: Boolean, default: false }
})

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))
</script>

<style module lang="scss" src="./style.module.scss"></style>
