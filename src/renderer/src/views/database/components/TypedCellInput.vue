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
    @keydown.esc.prevent="cancelEdit"
  >
    <option value="">{{ placeholder || t('未设置') }}</option>
    <option :value="trueValue">true</option>
    <option :value="falseValue">false</option>
  </select>
  <AppDateTimePicker
    v-else-if="pickerMode"
    ref="rootEl"
    class="cell-editor cell-editor-date"
    :model-value="pickerValue"
    :mode="pickerMode"
    :seconds="true"
    size="xs"
    :disabled="disabled"
    @update:model-value="onPickerChange"
    @keydown.esc.prevent.stop="cancelEdit"
  />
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
    @keydown.esc.prevent="cancelEdit"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import { validateCellInput } from '../cellEditing'
import { AppDateTimePicker } from '@/components'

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

const pickerMode = computed(() => {
  if (props.kind === 'date') return 'date'
  if (props.kind === 'datetime') return 'datetime'
  if (props.kind === 'time') return 'time'
  return null
})

const pickerValue = computed(() => {
  const text = String(model.value || '')
  if (props.kind === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : ''
  if (props.kind === 'datetime') {
    const match = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/)
    return match ? `${match[1]}T${match[2]}:${match[3]}:${match[4] || '00'}` : ''
  }
  if (props.kind === 'time') {
    const match = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/)
    return match && Number(match[1]) < 24 ? `${match[1].padStart(2, '0')}:${match[2]}:${match[3] || '00'}` : ''
  }
  return ''
})

function secondsSuffix(): string {
  const match = String(props.value || '').match(/:(\d{2})(\.\d{1,6})?$/)
  return match ? match[1] + (match[2] || '') : '00'
}

function fromPickerValue(value: string): string {
  if (!value) return ''
  if (props.kind === 'date') return value
  const includesSeconds =
    props.kind === 'datetime' ? /T\d{2}:\d{2}:\d{2}$/.test(value) : /^\d{2}:\d{2}:\d{2}$/.test(value)
  const suffix = includesSeconds ? '' : `:${secondsSuffix()}`
  if (props.kind === 'datetime') return `${value.replace('T', ' ')}${suffix}`
  return `${value}${suffix}`
}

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

// Esc 取消时先还原编辑值：Chrome 会对被改动后卸载的聚焦输入框补发 change，
// 不还原会把键入的首字符当作编辑提交
function cancelEdit() {
  const el: any = rootEl.value
  if (typeof el?.value === 'string') el.value = props.value
  model.value = props.value
  error.value = ''
  emit('cancel')
}

function onPickerChange(value: string) {
  model.value = fromPickerValue(value)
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
