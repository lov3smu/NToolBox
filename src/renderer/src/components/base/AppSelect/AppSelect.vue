<template>
  <div
    ref="rootRef"
    :class="[
      $style.appSelect,
      'app-select',
      $style[styleKey('is', sizeClass)],
      { [$style.isOpen]: open, [$style.isDisabled]: disabled, [$style.isBlock]: block, [$style.isInvalid]: invalid }
    ]"
  >
    <button
      type="button"
      :class="$style.appSelectTrigger"
      :disabled="disabled"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-invalid="invalid || undefined"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span :class="$style.appSelectMain" :style="optionStyle(selectedOption)">
        <AppIcon
          v-if="selectedOption?.icon"
          :name="selectedOption.icon"
          :size="iconSize"
          :class="$style.appSelectLead"
        />
        <span :class="[$style.appSelectValue, { [$style.placeholder]: !selectedOption }]">
          {{ selectedOption ? optionLabel(selectedOption) : t(placeholderText) }}
        </span>
      </span>
      <AppIcon name="chevron-down" :class="[$style.appSelectChevron, { [$style.open]: open }]" />
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        ref="panelRef"
        :class="[$style.appSelectPanel, $style[styleKey('is', sizeClass)]]"
        role="listbox"
        :style="panelStyle"
        data-floating-layer
      >
        <div v-if="searchEnabled" :class="$style.appSelectSearch">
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
        <div :class="$style.appSelectList">
          <button
            v-for="(option, index) in visibleOptions"
            :key="`${option.value}`"
            type="button"
            :class="[
              $style.appSelectOption,
              { [$style.isActive]: option.value === modelValue, [$style.isHighlighted]: index === highlighted }
            ]"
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
              :class="$style.appSelectOptionIcon"
              :style="optionStyle(option)"
            />
            <span
              v-else-if="hasIcons"
              :class="[$style.appSelectOptionIcon, $style.isEmpty]"
              aria-hidden="true"
              :style="{ width: `${iconSize}px`, height: `${iconSize}px` }"
            />
            <span :class="$style.appSelectOptionText">
              <span :class="$style.appSelectOptionLabel">{{ optionLabel(option) }}</span>
              <span v-if="option.description" :class="$style.appSelectOptionDesc">{{ optionHint(option) }}</span>
            </span>
            <AppIcon
              v-if="option.value === modelValue"
              name="check"
              :stroke-width="2.4"
              :class="$style.appSelectCheck"
              :style="optionStyle(option)"
            />
          </button>
          <div v-if="!visibleOptions.length" :class="$style.appSelectEmpty">
            {{ hasQuery ? t('无匹配选项') : t('没有可选项') }}
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { COMPONENT_ICON_SIZES_COMPACT, normalizeComponentSize } from '@/constants/ui'
import { styleKey } from '@/utils/css'
import type { AppSelectProps, AppSelectEmits } from './types'
import { computed, nextTick, onBeforeUnmount, ref, useCssModule, watch } from 'vue'
import { t } from '@/i18n'

import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'

const TONE_COLORS = {
  danger: 'var(--error-color)',
  warning: 'var(--warning-color)',
  success: 'var(--success-color)',
  accent: 'var(--accent-color)',
  muted: 'var(--text-tertiary)'
}
// 选项超过该数量时默认开启搜索，避免长列表难以定位
const SEARCH_MIN_OPTIONS = 8

const props = withDefaults(defineProps<AppSelectProps>(), {
  modelValue: '',
  options: () => [],
  placeholder: '',
  size: 'md',
  disabled: false,
  block: false,
  invalid: false,
  searchable: 'auto'
})

const emit = defineEmits<AppSelectEmits>()

const css = useCssModule()
const rootRef = ref(null)
const panelRef = ref(null)
const searchRef = ref(null)
const open = ref(false)
const highlighted = ref(-1)
const panelStyle = ref({})
const filterText = ref('')
let anchorRect = null
let positionFrame = 0

const sizeClass = computed(() => normalizeComponentSize(props.size))
const iconSize = computed(() => COMPONENT_ICON_SIZES_COMPACT[sizeClass.value])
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

const PANEL_GAP = 6
const PANEL_MARGIN = 8

function horizontalLayout(trigger) {
  const minWidth = props.block ? 200 : 140
  const width = Math.min(Math.max(trigger.width, minWidth), window.innerWidth - PANEL_MARGIN * 2)
  const left = Math.min(Math.max(PANEL_MARGIN, trigger.left), window.innerWidth - width - PANEL_MARGIN)
  return {
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`
  }
}

function panelGeometry(trigger, panelHeight) {
  const spaceBelow = window.innerHeight - trigger.bottom - PANEL_GAP - PANEL_MARGIN
  const spaceAbove = trigger.top - PANEL_GAP - PANEL_MARGIN
  const flipUp = spaceBelow < panelHeight && spaceAbove > spaceBelow
  const maxHeight = Math.max(120, Math.min(300, flipUp ? spaceAbove : spaceBelow))
  // 首次打开时面板尚未应用 max-height，必须用压缩后的有效高度计算翻转位置
  const effectiveHeight = Math.min(panelHeight, maxHeight)
  const top = flipUp ? Math.max(PANEL_MARGIN, trigger.top - effectiveHeight - PANEL_GAP) : trigger.bottom + PANEL_GAP
  return {
    ...horizontalLayout(trigger),
    top: `${Math.round(top)}px`,
    maxHeight: `${Math.round(maxHeight)}px`
  }
}

function measure() {
  const trigger = rootRef.value?.getBoundingClientRect()
  const panel = panelRef.value?.getBoundingClientRect()
  if (!trigger || !panel) return
  anchorRect = { left: trigger.left, top: trigger.top, width: trigger.width, height: trigger.height }
  panelStyle.value = panelGeometry(trigger, panel.height)
}

async function openPanel() {
  if (props.disabled || open.value) return
  const trigger = rootRef.value?.getBoundingClientRect()
  if (!trigger) return
  filterText.value = ''
  const current = visibleOptions.value.findIndex((option) => option.value === props.modelValue && !option.disabled)
  highlighted.value = current >= 0 ? current : visibleOptions.value.findIndex((option) => !option.disabled)
  // 先按最终宽度隐藏渲染再测高：未定位时按收缩宽度排版，副说明换行更少、量得的高度偏小，向上翻转会盖住触发器
  panelStyle.value = { top: '0px', visibility: 'hidden', ...horizontalLayout(trigger) }
  open.value = true
  await nextTick()
  if (!open.value) return
  const activeTrigger = rootRef.value?.getBoundingClientRect()
  const panel = panelRef.value?.getBoundingClientRect()
  if (!activeTrigger || !panel) {
    closePanel()
    return
  }
  anchorRect = {
    left: activeTrigger.left,
    top: activeTrigger.top,
    width: activeTrigger.width,
    height: activeTrigger.height
  }
  panelStyle.value = panelGeometry(activeTrigger, panel.height)
  await nextTick()
  if (!open.value) return
  if (searchEnabled.value) searchRef.value?.focus()
  scrollOptionIntoView(highlighted.value)
  startPositionTracking()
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
      scrollOptionIntoView(index)
      return
    }
  }
}

function scrollOptionIntoView(index: number): void {
  const option = panelRef.value?.querySelectorAll('.' + css.appSelectOption)?.[index]
  const list = option?.closest('.' + css.appSelectList)
  if (!option || !list) return
  const optionRect = option.getBoundingClientRect()
  const listRect = list.getBoundingClientRect()
  if (optionRect.top < listRect.top) list.scrollTop -= listRect.top - optionRect.top
  else if (optionRect.bottom > listRect.bottom) list.scrollTop += optionRect.bottom - listRect.bottom
}

function stopPositionTracking(): void {
  if (positionFrame) {
    cancelAnimationFrame(positionFrame)
    positionFrame = 0
  }
}

function startPositionTracking(): void {
  stopPositionTracking()
  if (typeof requestAnimationFrame !== 'function') return

  const tick = () => {
    positionFrame = 0
    if (!open.value) return
    const rect = rootRef.value?.getBoundingClientRect()
    if (!rect) {
      closePanel()
      return
    }
    if (
      !anchorRect ||
      Math.abs(rect.left - anchorRect.left) > 0.5 ||
      Math.abs(rect.top - anchorRect.top) > 0.5 ||
      Math.abs(rect.width - anchorRect.width) > 0.5 ||
      Math.abs(rect.height - anchorRect.height) > 0.5
    ) {
      measure()
    }
    positionFrame = requestAnimationFrame(tick)
  }

  positionFrame = requestAnimationFrame(tick)
}

function closePanel() {
  if (!open.value) return
  stopPositionTracking()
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
  rootRef.value?.querySelector(`.${css.appSelectTrigger}`)?.focus()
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
    rootRef.value?.querySelector(`.${css.appSelectTrigger}`)?.focus()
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

<style module lang="scss" src="./style.module.scss"></style>
