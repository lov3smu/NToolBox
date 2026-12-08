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
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  modelValue: { type: [Number, String], default: 0 },
  min: { type: [Number, String], default: 0 },
  max: { type: [Number, String], default: 100 },
  step: { type: [Number, String], default: 1 }
})

const emit = defineEmits(['update:modelValue'])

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
