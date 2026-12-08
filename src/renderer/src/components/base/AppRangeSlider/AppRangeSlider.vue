<template>
  <input
    ref="inputRef"
    v-bind="$attrs"
    type="range"
    :value="modelValue"
    :min="min"
    :max="max"
    :step="step"
    @input="onInput"
  />
</template>

<script setup lang="ts">
import type { AppRangeSliderProps, AppRangeSliderEmits } from './types'
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<AppRangeSliderProps>(), {
  modelValue: 0,
  min: 0,
  max: 100,
  step: 1
})

const emit = defineEmits<AppRangeSliderEmits>()

const inputRef = ref(null)

function onInput(event) {
  const raw = event.target.value
  emit('update:modelValue', props.modelValue !== null && typeof props.modelValue === 'number' ? Number(raw) : raw)
}

defineExpose({
  focus: () => inputRef.value?.focus(),
  el: inputRef
})
</script>
