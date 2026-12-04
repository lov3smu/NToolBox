<template>
  <div
    ref="rootRef"
    class="app-select"
    :class="[`is-${sizeClass}`, { 'is-open': open, 'is-disabled': disabled, 'is-block': block }]"
  >
    <button
      type="button"
      class="app-select-trigger"
      :disabled="disabled"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span class="app-select-main" :style="optionStyle(selectedOption)">
        <AppIcon v-if="selectedOption?.icon" :name="selectedOption.icon" :size="iconSize" class="app-select-lead" />
        <span class="app-select-value" :class="{ placeholder: !selectedOption }">
          {{ selectedOption ? optionLabel(selectedOption) : t(placeholderText) }}
        </span>
      </span>
      <AppIcon name="chevron-down" class="app-select-chevron" :class="{ open }" />
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        ref="panelRef"
        class="app-select-panel"
        :class="`is-${sizeClass}`"
        role="listbox"
        :style="panelStyle"
        data-floating-layer
      >
        <div v-if="searchEnabled" class="app-select-search">
          <AppInput
            ref="searchRef"
            v-model="filterText"
            :size="searchSize"
            prefix-icon="search"
            clearable
            :placeholder="t('搜索选项')"
            @keydown="onSearchKeydown"
          />
        </div>
        <div class="app-select-list">
          <button
            v-for="(option, index) in visibleOptions"
            :key="`${option.value}`"
            type="button"
            class="app-select-option"
            :class="{ 'is-active': option.value === modelValue, 'is-highlighted': index === highlighted }"
            :style="optionStyle(option)"
            role="option"
            :aria-selected="option.value === modelValue"
            :aria-disabled="option.disabled || undefined"
            :disabled="option.disabled"
            @mousedown.prevent
            @click="pick(option)"
            @mousemove="highlighted = option.disabled ? highlighted : index"
          >
            <AppIcon
              v-if="option.icon"
              :name="option.icon"
              :size="iconSize"
              class="app-select-option-icon"
              :style="optionStyle(option)"
            />
            <span
              v-else-if="hasIcons"
              class="app-select-option-icon is-empty"
              aria-hidden="true"
              :style="{ width: `${iconSize}px`, height: `${iconSize}px` }"
            />
            <span class="app-select-option-text">
              <span class="app-select-option-label">{{ optionLabel(option) }}</span>
              <span v-if="option.description" class="app-select-option-desc">{{ optionHint(option) }}</span>
            </span>
            <AppIcon
              v-if="option.value === modelValue"
              name="check"
              :stroke-width="2.4"
              class="app-select-check"
              :style="optionStyle(option)"
            />
          </button>
          <div v-if="!visibleOptions.length" class="app-select-empty">
            {{ hasQuery ? t('无匹配选项') : t('没有可选项') }}
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'

import AppIcon from '@/components/base/AppIcon.vue'
import AppInput from '@/components/base/AppInput.vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']
const ICON_SIZES = { xl: 18, lg: 16, md: 14, sm: 14, xs: 12 }
const TONE_COLORS = {
  danger: 'var(--error-color)',
  warning: 'var(--warning-color)',
  success: 'var(--success-color)',
  accent: 'var(--accent-color)',
  muted: 'var(--text-tertiary)'
}
// 选项超过该数量时默认开启搜索，避免长列表难以定位
const SEARCH_MIN_OPTIONS = 8

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  size: { type: String, default: 'md' },
  disabled: { type: Boolean, default: false },
  block: { type: Boolean, default: false },
  searchable: { type: [Boolean, String], default: 'auto' }
})

const emit = defineEmits(['update:modelValue', 'change'])

const rootRef = ref(null)
const panelRef = ref(null)
const searchRef = ref(null)
const open = ref(false)
const highlighted = ref(-1)
const panelStyle = ref({})
const filterText = ref('')
let anchorRect = null

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))
const iconSize = computed(() => ICON_SIZES[sizeClass.value])
const searchSize = computed(() => (sizeClass.value === 'xs' ? 'xs' : 'sm'))
const normalizedOptions = computed(() =>
  props.options.map((option) =>
    option && typeof option === 'object'
      ? {
          value: option.value,
          label: option.label ?? String(option.value),
          description: option.description || option.hint || '',
          icon: option.icon || '',
          tone: option.tone || '',
          color: option.color || '',
          disabled: option.disabled === true
        }
      : { value: option, label: String(option), description: '', icon: '', tone: '', color: '', disabled: false }
  )
)
const selectedOption = computed(() => normalizedOptions.value.find((option) => option.value === props.modelValue))
const placeholderText = computed(() => props.placeholder || '请选择')
const searchEnabled = computed(
  () =>
    props.searchable === true || (props.searchable !== false && normalizedOptions.value.length >= SEARCH_MIN_OPTIONS)
)
const hasIcons = computed(() => normalizedOptions.value.some((option) => option.icon))
const hasQuery = computed(() => searchEnabled.value && filterText.value.trim().length > 0)
const visibleOptions = computed(() => {
  if (!hasQuery.value) return normalizedOptions.value
  const query = filterText.value.trim().toLowerCase()
  return normalizedOptions.value.filter((option) => {
    const text = `${optionLabel(option)} ${optionHint(option)} ${option.value}`.toLowerCase()
    return text.includes(query)
  })
})

watch(filterText, () => {
  highlighted.value = visibleOptions.value.findIndex((option) => !option.disabled)
})

function optionLabel(option) {
  if (!option) return ''
  return t(String(option.label), { p0: option.value })
}

function optionHint(option) {
  if (!option?.description) return ''
  return t(option.description, { p0: option.value })
}

function optionStyle(option) {
  const color = option?.color || TONE_COLORS[option?.tone]
  return color ? { color } : null
}

function measure() {
  const trigger = rootRef.value?.getBoundingClientRect()
  const panel = panelRef.value?.getBoundingClientRect()
  if (!trigger || !panel) return
  anchorRect = { left: trigger.left, top: trigger.top, width: trigger.width, height: trigger.height }
  const gap = 6
  const margin = 8
  const minWidth = props.block ? 200 : 140
  const width = Math.min(Math.max(trigger.width, minWidth), window.innerWidth - margin * 2)
  const left = Math.min(Math.max(margin, trigger.left), window.innerWidth - width - margin)
  const spaceBelow = window.innerHeight - trigger.bottom - gap - margin
  const spaceAbove = trigger.top - gap - margin
  const flipUp = spaceBelow < panel.height && spaceAbove > spaceBelow
  const top = flipUp ? Math.max(margin, trigger.top - panel.height - gap) : trigger.bottom + gap
  panelStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(Math.max(120, Math.min(300, flipUp ? spaceAbove : spaceBelow)))}px`
  }
}

async function openPanel() {
  if (props.disabled || open.value) return
  open.value = true
  filterText.value = ''
  const current = visibleOptions.value.findIndex((option) => option.value === props.modelValue && !option.disabled)
  highlighted.value = current >= 0 ? current : visibleOptions.value.findIndex((option) => !option.disabled)
  await nextTick()
  if (searchEnabled.value) searchRef.value?.focus()
  measure()
  if (highlighted.value >= 0) {
    panelRef.value?.querySelectorAll('.app-select-option')?.[highlighted.value]?.scrollIntoView({ block: 'nearest' })
  }
  window.addEventListener('pointerdown', onWindowPointerdown, true)
  window.addEventListener('scroll', onWindowScroll, { capture: true, passive: true })
  window.addEventListener('resize', closePanel)
}

function moveHighlight(step) {
  const total = visibleOptions.value.length
  if (!total) return
  let index = highlighted.value
  for (let i = 0; i < total; i += 1) {
    index = (index + step + total) % total
    if (!visibleOptions.value[index].disabled) {
      highlighted.value = index
      panelRef.value?.querySelectorAll('.app-select-option')?.[index]?.scrollIntoView({ block: 'nearest' })
      return
    }
  }
}

function closePanel() {
  if (!open.value) return
  open.value = false
  filterText.value = ''
  anchorRect = null
  window.removeEventListener('pointerdown', onWindowPointerdown, true)
  window.removeEventListener('scroll', onWindowScroll, true)
  window.removeEventListener('resize', closePanel)
}

function toggle() {
  if (open.value) closePanel()
  else openPanel()
}

function onWindowPointerdown(event) {
  if (rootRef.value?.contains(event.target)) return
  if (panelRef.value?.contains(event.target)) return
  closePanel()
}

function onWindowScroll(event) {
  const target = event.target
  if (target && target.nodeType && panelRef.value?.contains(target)) return
  // 消息流式输出会持续滚动内容区但不会移动触发器；仅在触发器实际移位（页面滚动等）时关闭
  const rect = rootRef.value?.getBoundingClientRect()
  if (!rect) {
    closePanel()
    return
  }
  if (
    anchorRect &&
    Math.abs(rect.left - anchorRect.left) < 1 &&
    Math.abs(rect.top - anchorRect.top) < 1 &&
    Math.abs(rect.width - anchorRect.width) < 1 &&
    Math.abs(rect.height - anchorRect.height) < 1
  ) {
    return
  }
  closePanel()
}

function pick(option) {
  if (option.disabled) return
  if (option.value !== props.modelValue) {
    emit('update:modelValue', option.value)
    emit('change', option.value)
  }
  closePanel()
  rootRef.value?.querySelector('.app-select-trigger')?.focus()
}

function onTriggerKeydown(event) {
  if (props.disabled) return
  if (!open.value) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openPanel()
    }
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    closePanel()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    moveHighlight(event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    const option = visibleOptions.value[highlighted.value]
    if (option) pick(option)
  }
}

function onSearchKeydown(event) {
  if (event.key === 'Escape') {
    event.preventDefault()
    closePanel()
    rootRef.value?.querySelector('.app-select-trigger')?.focus()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    moveHighlight(event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const option = visibleOptions.value[highlighted.value]
    if (option) pick(option)
  }
}

onBeforeUnmount(closePanel)
</script>

<style scoped>
.app-select {
  --select-height: var(--control-height);
  --select-font: var(--font-size-sm);
  --select-pad-left: 10px;
  --select-pad-right: 30px;
  --select-chevron: var(--icon-size-2xs);
  --select-option-pad-y: 7px;
  --select-option-pad-x: 8px;
  --select-option-font: var(--font-size-sm);
  position: relative;
  display: inline-flex;
  min-width: 0;
  vertical-align: middle;
}

.app-select.is-block {
  display: flex;
  width: 100%;
}

.app-select.is-xl {
  --select-height: var(--control-height-xl);
  --select-font: var(--font-size-base);
  --select-pad-left: 12px;
  --select-pad-right: 34px;
  --select-chevron: var(--icon-size-sm);
  --select-option-pad-y: 9px;
  --select-option-pad-x: 10px;
  --select-option-font: var(--font-size-base);
}

.app-select.is-lg {
  --select-height: var(--control-height-lg);
  --select-font: var(--font-size-base);
  --select-pad-left: 12px;
  --select-pad-right: 32px;
  --select-chevron: var(--icon-size-xs);
  --select-option-pad-y: 8px;
  --select-option-pad-x: 9px;
  --select-option-font: var(--font-size-base);
}

.app-select.is-sm {
  --select-height: var(--control-height-sm);
  --select-pad-right: 26px;
  --select-option-pad-y: 6px;
}

.app-select.is-xs {
  --select-height: var(--control-height-xs);
  --select-font: var(--font-size-xs);
  --select-pad-left: 8px;
  --select-pad-right: 22px;
  --select-option-pad-y: 5px;
  --select-option-pad-x: 6px;
  --select-option-font: var(--font-size-xs);
}

.app-select-trigger {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 0;
  height: var(--select-height);
  padding: 0 var(--select-pad-right) 0 var(--select-pad-left);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-primary);
  font-size: var(--select-font);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.app-select-trigger:hover:not(:disabled) {
  border-color: var(--border-strong);
}

.app-select.is-open .app-select-trigger,
.app-select-trigger:focus-visible {
  outline: none;
  border-color: var(--accent-color);
  box-shadow: var(--shadow-glow);
}

.app-select.is-disabled .app-select-trigger {
  cursor: not-allowed;
  opacity: 0.6;
}

.app-select-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.app-select-lead {
  flex-shrink: 0;
}

.app-select-value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-select-value.placeholder {
  color: var(--text-tertiary);
}

.app-select-chevron {
  position: absolute;
  right: 9px;
  top: 50%;
  width: var(--select-chevron);
  height: var(--select-chevron);
  transform: translateY(-50%);
  color: var(--text-tertiary);
  transition: transform 0.15s ease;
}

.app-select-chevron.open {
  transform: translateY(-50%) rotate(180deg);
}

.app-select-panel {
  --panel-option-pad-y: 7px;
  --panel-option-pad-x: 8px;
  --panel-option-font: var(--font-size-sm);
  --panel-hint-font: var(--font-size-xs);
  --panel-chevron: var(--icon-size-2xs);
  position: fixed;
  z-index: 1200;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow: hidden;
  padding: 4px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  overscroll-behavior: contain;
}

.app-select-panel.is-xl {
  --panel-option-pad-y: 9px;
  --panel-option-pad-x: 10px;
  --panel-option-font: var(--font-size-base);
  --panel-hint-font: var(--font-size-sm);
  --panel-chevron: var(--icon-size-sm);
}

.app-select-panel.is-lg {
  --panel-option-pad-y: 8px;
  --panel-option-pad-x: 9px;
  --panel-option-font: var(--font-size-base);
  --panel-hint-font: var(--font-size-sm);
  --panel-chevron: var(--icon-size-xs);
}

.app-select-panel.is-sm {
  --panel-option-pad-y: 6px;
}

.app-select-panel.is-xs {
  --panel-option-pad-y: 5px;
  --panel-option-pad-x: 6px;
  --panel-option-font: var(--font-size-xs);
}

.app-select-search {
  flex-shrink: 0;
}

.app-select-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.app-select-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: var(--panel-option-pad-y) var(--panel-option-pad-x);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-primary);
  font-size: var(--panel-option-font);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.app-select-option.is-highlighted {
  background: var(--surface-hover);
}

.app-select-option.is-active {
  color: var(--accent-color);
}

.app-select-option:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.app-select-option-icon {
  flex-shrink: 0;
  color: var(--text-tertiary);
}

.app-select-option-icon.is-empty {
  flex-shrink: 0;
}

.app-select-option-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.app-select-option-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-select-option-desc {
  font-size: var(--panel-hint-font);
  color: var(--text-tertiary);
  line-height: 1.35;
  white-space: normal;
}

.app-select-check {
  width: var(--panel-chevron);
  height: var(--panel-chevron);
  flex-shrink: 0;
  color: var(--accent-color);
}

.app-select-empty {
  padding: 10px 8px;
  font-size: var(--font-size-xs);
  color: var(--text-tertiary);
}
</style>
