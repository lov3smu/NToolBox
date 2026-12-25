<template>
  <div ref="rootRef" :class="[$style.appAutocomplete, 'app-autocomplete']">
    <AppInput
      :model-value="modelValue"
      :size="size"
      :placeholder="placeholder"
      :disabled="disabled"
      :invalid="invalid"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="open"
      @update:model-value="onInput"
      @focus="openPanel"
      @keydown="onKeydown"
      @blur="closePanel"
    />
    <Teleport to="body">
      <div
        v-if="open && visibleOptions.length"
        ref="panelRef"
        :class="$style.panel"
        role="listbox"
        :style="panelStyle"
        data-floating-layer
      >
        <button
          v-for="(option, index) in visibleOptions"
          :key="option"
          type="button"
          :class="[$style.option, { [$style.highlighted]: index === highlighted }]"
          role="option"
          :aria-selected="option === modelValue"
          @mousedown.prevent
          @click="pick(option)"
          @mousemove="highlighted = index"
        >
          {{ option }}
        </button>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import type { AppAutocompleteProps, AppAutocompleteEmits } from './types'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

import AppInput from '@/components/base/AppInput/AppInput.vue'

const MAX_SUGGESTIONS = 50

const props = withDefaults(defineProps<AppAutocompleteProps>(), {
  modelValue: '',
  options: () => [],
  placeholder: '',
  size: 'md',
  disabled: false,
  invalid: false
})

const emit = defineEmits<AppAutocompleteEmits>()

const rootRef = ref(null)
const panelRef = ref(null)
const open = ref(false)
const highlighted = ref(0)
const panelStyle = ref({})
const panelHeight = ref(0)
let panelGeneration = 0

const query = computed(() =>
  String(props.modelValue ?? '')
    .trim()
    .toLowerCase()
)
const normalizedOptions = computed(() =>
  props.options.map((option) => String(option)).filter((option, index, all) => option && all.indexOf(option) === index)
)
const visibleOptions = computed(() => {
  const keyword = query.value
  const matched = keyword
    ? normalizedOptions.value.filter((option) => option.toLowerCase().includes(keyword))
    : normalizedOptions.value
  return matched.slice(0, MAX_SUGGESTIONS)
})

function measure() {
  const rect = rootRef.value?.getBoundingClientRect()
  if (!rect) return
  const gap = 4
  const margin = 8
  const width = Math.min(Math.max(rect.width, 160), window.innerWidth - margin * 2)
  const left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin)
  const spaceBelow = window.innerHeight - rect.bottom - gap - margin
  const spaceAbove = rect.top - gap - margin
  const flipUp = spaceBelow < 140 && spaceAbove > spaceBelow
  const maxHeight = Math.max(96, Math.min(240, flipUp ? spaceAbove : spaceBelow))
  const effectiveHeight = Math.min(panelHeight.value || maxHeight, maxHeight)
  const top = flipUp ? Math.max(margin, rect.top - gap - effectiveHeight) : rect.bottom + gap
  panelStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(maxHeight)}px`
  }
}

async function openPanel() {
  if (props.disabled || open.value) return
  const generation = ++panelGeneration
  open.value = true
  highlighted.value = 0
  panelStyle.value = {}
  await nextTick()
  if (!open.value || generation !== panelGeneration) return
  panelHeight.value = panelRef.value?.getBoundingClientRect().height || 0
  measure()
  window.addEventListener('pointerdown', onWindowPointerdown, true)
  window.addEventListener('scroll', onWindowScroll, { capture: true, passive: true })
  window.addEventListener('resize', closePanel)
}

function closePanel() {
  panelGeneration += 1
  if (!open.value) return
  open.value = false
  panelHeight.value = 0
  window.removeEventListener('pointerdown', onWindowPointerdown, true)
  window.removeEventListener('scroll', onWindowScroll, true)
  window.removeEventListener('resize', closePanel)
}

function onWindowScroll(event) {
  if (panelRef.value?.contains(event.target)) return
  closePanel()
}

function onWindowPointerdown(event) {
  if (rootRef.value?.contains(event.target)) return
  if (panelRef.value?.contains(event.target)) return
  closePanel()
}

function onInput(value) {
  emit('update:modelValue', value)
  highlighted.value = 0
  if (!open.value) openPanel()
}

function pick(option) {
  if (option !== props.modelValue) {
    emit('update:modelValue', option)
    emit('change', option)
  }
  // mousedown.prevent 已保持输入焦点，关闭后不能主动 focus，否则会立即重新弹出建议
  closePanel()
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    if (open.value) {
      event.preventDefault()
      closePanel()
    }
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!open.value) {
      openPanel()
      return
    }
    event.preventDefault()
    const total = visibleOptions.value.length
    if (!total) return
    const step = event.key === 'ArrowDown' ? 1 : -1
    highlighted.value = (highlighted.value + step + total) % total
    return
  }
  if (event.key === 'Enter' && open.value) {
    const option = visibleOptions.value[highlighted.value]
    if (option) {
      event.preventDefault()
      pick(option)
    }
  }
}

onBeforeUnmount(() => {
  closePanel()
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
