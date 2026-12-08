<template>
  <input
    ref="inputRef"
    v-bind="$attrs"
    type="checkbox"
    :value="value ?? undefined"
    :checked="checked"
    @change="onChange"
  />
</template>

<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  modelValue: { type: [Boolean, Array], default: false },
  value: { type: [String, Number, Boolean, Object], default: null },
  indeterminate: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue'])

const inputRef = ref(null)
const checked = computed(() =>
  Array.isArray(props.modelValue) ? props.modelValue.includes(props.value) : Boolean(props.modelValue)
)

watchEffect(() => {
  if (inputRef.value) inputRef.value.indeterminate = props.indeterminate
})

function onChange(event) {
  const isChecked = event.target.checked
  if (Array.isArray(props.modelValue)) {
    const next = isChecked
      ? [...props.modelValue, props.value]
      : props.modelValue.filter((item) => item !== props.value)
    emit('update:modelValue', next)
    return
  }
  emit('update:modelValue', isChecked)
}

defineExpose({
  focus: () => inputRef.value?.focus(),
  blur: () => inputRef.value?.blur(),
  el: inputRef
})
</script>
