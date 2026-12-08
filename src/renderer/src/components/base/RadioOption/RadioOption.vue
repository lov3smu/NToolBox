<script setup lang="ts">
import { styleKey } from '@/utils/css'
import type { RadioOptionProps, RadioOptionEmits } from './types'
import { computed } from 'vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = withDefaults(defineProps<RadioOptionProps>(), {
  name: '',
  variant: 'default',
  size: 'md',
  disabled: false
})

const emit = defineEmits<RadioOptionEmits>()

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))

function handleChange(event) {
  emit('update:modelValue', props.value)
  emit('change', props.value, event)
}
</script>

<template>
  <label
    :class="[
      'radio-option',
      `radio-option-${variant}`,
      $style[styleKey('is', sizeClass)],
      { 'is-checked': modelValue === value, 'is-disabled': disabled }
    ]"
  >
    <input
      type="radio"
      :name="name"
      :value="value"
      :checked="modelValue === value"
      :disabled="disabled"
      @change="handleChange"
    />
    <span class="radio-option-body"><slot /></span>
  </label>
</template>

<style module lang="scss" src="./style.module.scss"></style>
