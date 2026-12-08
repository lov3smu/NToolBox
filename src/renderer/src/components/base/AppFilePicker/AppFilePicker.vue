<template>
  <input ref="inputRef" v-bind="$attrs" type="file" />
</template>

<script setup lang="ts">
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

const inputRef = ref(null)

defineExpose({
  click: () => inputRef.value?.click(),
  reset: () => {
    if (inputRef.value) inputRef.value.value = ''
  },
  focus: () => inputRef.value?.focus(),
  el: inputRef
})
</script>
