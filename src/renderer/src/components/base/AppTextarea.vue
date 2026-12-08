<template>
  <textarea
    ref="textareaRef"
    v-bind="$attrs"
    :class="[
      plain ? '' : 'app-textarea',
      $style[`is-${sizeClass}`],
      { 'is-invalid': invalid, [$style['is-mono']]: mono, [$style['is-auto-grow']]: autoGrow }
    ]"
    :aria-invalid="invalid || undefined"
    :value="displayValue"
    @input="onInput"
    @compositionstart="onCompositionStart"
    @compositionend="onCompositionEnd"
  />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

defineOptions({ inheritAttrs: false })

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = defineProps({
  modelValue: { type: [String, Number], default: undefined },
  // 只读展示场景可直接传 value，无需绑定 update:modelValue
  value: { type: [String, Number], default: undefined },
  modelModifiers: { type: Object as any, default: () => ({}) },
  size: { type: String, default: 'md' },
  invalid: { type: Boolean, default: false },
  plain: { type: Boolean, default: false },
  mono: { type: Boolean, default: false },
  autoGrow: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue'])

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))
const displayValue = computed(() => props.modelValue ?? props.value ?? '')
const textareaRef = ref(null)
const composing = ref(false)

function onInput(event) {
  if (composing.value) return
  emit('update:modelValue', normalize(event.target.value))
}

function onCompositionStart() {
  composing.value = true
}

function onCompositionEnd(event) {
  composing.value = false
  emit('update:modelValue', normalize(event.target.value))
}

function normalize(value) {
  return props.modelModifiers?.trim ? value.trim() : value
}

defineExpose({
  focus: () => textareaRef.value?.focus(),
  blur: () => textareaRef.value?.blur(),
  select: () => textareaRef.value?.select(),
  el: textareaRef
})
</script>

<style module lang="scss" src="./AppTextarea.module.scss"></style>
