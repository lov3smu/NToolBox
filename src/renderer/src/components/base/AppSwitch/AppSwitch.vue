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
// 复用全局 .switch 控件设计系统，因此不单独建 CSS Module
import type { AppSwitchProps, AppSwitchEmits } from './types'
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

withDefaults(defineProps<AppSwitchProps>(), {
  modelValue: false
})

const emit = defineEmits<AppSwitchEmits>()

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
