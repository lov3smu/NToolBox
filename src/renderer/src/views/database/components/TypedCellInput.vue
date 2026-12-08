<template>
  <select
    v-if="kind === 'bool'"
    ref="rootEl"
    class="cell-editor cell-editor-select"
    :value="boolValue"
    :disabled="disabled"
    :title="placeholder"
    @change="onBoolChange"
    @blur="emit('blur')"
    @keydown.esc.prevent="emit('cancel')"
  >
    <option value="">{{ placeholder || t('未设置') }}</option>
    <option :value="trueValue">true</option>
    <option :value="falseValue">false</option>
  </select>
  <input
    v-else
    ref="rootEl"
    class="cell-editor"
    :class="{ 'is-invalid': Boolean(error) }"
    :value="model"
    :inputmode="kind === 'number' ? 'decimal' : undefined"
    :placeholder="placeholder"
    :disabled="disabled"
    :title="error"
    @input="onInput"
    @change="onChange"
    @blur="emit('blur')"
    @keydown.enter.prevent="blurCell($event)"
    @keydown.esc.prevent="emit('cancel')"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import { validateCellInput } from '../cellEditing'

const props = defineProps({
  kind: { type: String, default: 'text' },
  value: { type: String, default: '' },
  engine: { type: String, default: 'mysql' },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
})

const emit = defineEmits(['commit', 'invalid', 'blur', 'cancel'])

const model = ref(props.value)
const error = ref('')
const rootEl = ref(null)

defineExpose({
  focus: () => rootEl.value?.focus()
})

watch(
  () => props.value,
  (value) => {
    model.value = value
    error.value = ''
  }
)

const trueValue = computed(() => (props.engine === 'postgres' ? 'true' : '1'))
const falseValue = computed(() => (props.engine === 'postgres' ? 'false' : '0'))

const boolValue = computed(() => {
  const text = String(props.value ?? '')
    .trim()
    .toLowerCase()
  if (['1', 'true', 't', 'y', 'yes'].includes(text)) return trueValue.value
  if (['0', 'false', 'f', 'n', 'no'].includes(text)) return falseValue.value
  return ''
})

function blurCell(event: Event) {
  ;(event.currentTarget as HTMLElement | null)?.blur()
}

function onInput(event) {
  model.value = event.target.value
  if (error.value) error.value = ''
}

function onChange() {
  const message = validateCellInput(props.kind, model.value)
  if (message) {
    error.value = message
    emit('invalid', message)
    return
  }
  error.value = ''
  if (model.value === props.value) return
  emit('commit', model.value)
}

function onBoolChange(event) {
  emit('commit', event.target.value)
}
</script>
