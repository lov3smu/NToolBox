<script setup>
import { computed } from 'vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = defineProps({
  modelValue: { type: [String, Number, Boolean], default: undefined },
  value: { type: [String, Number, Boolean], required: true },
  name: { type: String, default: '' },
  variant: { type: String, default: 'default' },
  size: { type: String, default: 'md' },
  disabled: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'change'])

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
      $style[`is-${sizeClass}`],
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
    <span :class="$style['radio-option-body']"><slot /></span>
  </label>
</template>

<style module lang="scss" src="./RadioOption.module.scss"></style>
