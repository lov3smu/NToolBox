<template>
  <input
    ref="inputRef"
    v-bind="$attrs"
    class="switch"
    type="checkbox"
    :checked="Boolean(modelValue)"
    @change="onChange"
  />
</template>

<script setup lang="ts">
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

defineProps({
  modelValue: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue'])

const inputRef = ref(null)

function onChange(event) {
  emit('update:modelValue', event.target.checked)
}

defineExpose({
  focus: () => inputRef.value?.focus(),
  blur: () => inputRef.value?.blur(),
  el: inputRef
})
</script>
