<template>
  <button
    ref="triggerRef"
    v-bind="$attrs"
    type="button"
    :class="[$style.appColorTrigger, 'app-color-trigger', $style[styleKey('is', sizeClass)], { [$style.isOpen]: open }]"
    :style="{ '--swatch-color': currentColor }"
    :aria-label="t('选择颜色')"
    aria-haspopup="dialog"
    :aria-expanded="open"
    @click="toggle"
  >
    <span :class="$style.appColorSwatch" aria-hidden="true" />
  </button>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panelRef"
      :class="$style.appColorPanel"
      :style="panelStyle"
      role="dialog"
      :aria-label="t('选择颜色')"
      data-floating-layer
      @keydown="onPanelKeydown"
    >
      <div v-if="fullMode" :class="$style.appColorSpectrum">
        <div ref="svRef" :class="$style.appColorSv" :style="{ '--hue': hue }" @pointerdown="onSvPointerDown">
          <span :class="$style.appColorSvCursor" :style="{ left: `${sat * 100}%`, top: `${(1 - val) * 100}%` }" />
        </div>
        <div ref="hueRef" :class="$style.appColorHue" @pointerdown="onHuePointerDown">
          <span :class="$style.appColorHueCursor" :style="{ left: `${(hue / 360) * 100}%` }" />
        </div>
      </div>
      <div v-else :class="$style.appColorGrid">
        <button
          v-for="color in PRESET_COLORS"
          :key="color"
          type="button"
          :class="[$style.appColorChip, { [$style.isActive]: color === currentColor }]"
          :style="{ '--chip-color': color }"
          :title="color"
          :aria-label="color"
          @mousedown.prevent
          @click="pick(color)"
        />
      </div>
      <div :class="$style.appColorCustom">
        <span :class="$style.appColorPreview" :style="{ '--preview-color': draftColor }" aria-hidden="true" />
        <AppInput
          ref="hexRef"
          :class="$style.appColorHex"
          :model-value="hexValue"
          size="xs"
          mono
          maxlength="7"
          :placeholder="t('十六进制颜色值')"
          @update:model-value="onHexInput"
          @keydown.enter.prevent="applyHex"
        />
      </div>
      <div :class="$style.appColorActions">
        <AppButton size="xs" @click="closePanel()">{{ t('取消') }}</AppButton>
        <AppButton size="xs" variant="primary" :disabled="!fullMode && !hexValid" @click="applyHex">
          {{ t('确定') }}
        </AppButton>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { normalizeComponentSize } from '@/constants/ui'
import { styleKey } from '@/utils/css'
import type { AppColorPickerProps, AppColorPickerEmits } from './types'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { t } from '@/i18n'

import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'

defineOptions({ inheritAttrs: false })

// 颜色选择器的预设色板必须使用真实色值，不属于主题 token
const PRESET_COLORS = [
  '#596bd4',
  '#4f7cff',
  '#2f80ed',
  '#1a73e8',
  '#6a5acd',
  '#8b5cf6',
  '#a855f7',
  '#c026d3',
  '#0ea5e9',
  '#06b6d4',
  '#14b8a6',
  '#10b981',
  '#22c55e',
  '#84cc16',
  '#eab308',
  '#f59e0b',
  '#f97316',
  '#ef4444',
  '#e11d48',
  '#ec4899',
  '#64748b',
  '#475569',
  '#1e293b',
  '#000000'
]
const DEFAULT_COLOR = '#596bd4'
const PANEL_WIDTH = 240

const props = withDefaults(defineProps<AppColorPickerProps>(), {
  modelValue: '',
  size: 'md',
  mode: 'preset'
})

const emit = defineEmits<AppColorPickerEmits>()

const triggerRef = ref(null)
const panelRef = ref(null)
const hexRef = ref(null)
const svRef = ref(null)
const hueRef = ref(null)
const open = ref(false)
const hexValue = ref('')
const panelStyle = ref({})
const hue = ref(0)
const sat = ref(1)
const val = ref(1)
let stopDrag = null
let panelGeneration = 0

const sizeClass = computed(() => normalizeComponentSize(props.size))
const fullMode = computed(() => props.mode === 'full')
const currentColor = computed(() => normalizeHex(props.modelValue) || DEFAULT_COLOR)
const hexValid = computed(() => Boolean(normalizeHex(hexValue.value)))
const draftColor = computed(() =>
  fullMode.value ? hsvToHex(hue.value, sat.value, val.value) : normalizeHex(hexValue.value) || currentColor.value
)

function normalizeHex(value) {
  const text = String(value || '')
    .trim()
    .replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(text)) {
    return `#${text
      .split('')
      .map((char) => char + char)
      .join('')
      .toLowerCase()}`
  }
  if (/^[0-9a-f]{6}$/i.test(text)) return `#${text.toLowerCase()}`
  return ''
}

function hexToHsv(hex) {
  const value = normalizeHex(hex)
  if (!value) return { h: 0, s: 0, v: 0 }
  const r = parseInt(value.slice(1, 3), 16)
  const g = parseInt(value.slice(3, 5), 16)
  const b = parseInt(value.slice(5, 7), 16)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  let h = 0
  if (delta) {
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max ? delta / max : 0, v: max / 255 }
}

function hsvToHex(h, s, v) {
  const channel = (n) => {
    const k = (n + h / 60) % 6
    const level = v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
    return Math.round(level * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}

function setHsvFromHex(hex) {
  const { h, s, v } = hexToHsv(hex)
  hue.value = h
  sat.value = s
  val.value = v
}

function onHexInput(value) {
  hexValue.value = value
  if (!fullMode.value) return
  const color = normalizeHex(value)
  if (color) setHsvFromHex(color)
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value))
}

function trackPointer(update) {
  stopDrag?.()
  const move = (event) => update(event)
  const stop = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    stopDrag = null
  }
  stopDrag = stop
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
}

function updateSv(event) {
  const rect = svRef.value?.getBoundingClientRect()
  if (!rect?.width || !rect.height) return
  sat.value = clamp01((event.clientX - rect.left) / rect.width)
  val.value = 1 - clamp01((event.clientY - rect.top) / rect.height)
  hexValue.value = hsvToHex(hue.value, sat.value, val.value)
}

function updateHue(event) {
  const rect = hueRef.value?.getBoundingClientRect()
  if (!rect?.width) return
  hue.value = clamp01((event.clientX - rect.left) / rect.width) * 360
  hexValue.value = hsvToHex(hue.value, sat.value, val.value)
}

function onSvPointerDown(event) {
  event.preventDefault()
  updateSv(event)
  trackPointer(updateSv)
}

function onHuePointerDown(event) {
  event.preventDefault()
  updateHue(event)
  trackPointer(updateHue)
}

function measure() {
  const trigger = triggerRef.value?.getBoundingClientRect()
  const panel = panelRef.value?.getBoundingClientRect()
  if (!trigger || !panel) return
  const gap = 6
  const margin = 8
  const width = Math.min(PANEL_WIDTH, window.innerWidth - margin * 2)
  const left = Math.min(Math.max(margin, trigger.left), window.innerWidth - width - margin)
  const spaceBelow = window.innerHeight - trigger.bottom - gap - margin
  const spaceAbove = trigger.top - gap - margin
  const flipUp = spaceBelow < panel.height && spaceAbove > spaceBelow
  const top = flipUp ? Math.max(margin, trigger.top - panel.height - gap) : trigger.bottom + gap
  panelStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(Math.max(160, Math.min(panel.height, flipUp ? spaceAbove : spaceBelow)))}px`
  }
}

async function openPanel() {
  if (open.value) return
  const generation = ++panelGeneration
  open.value = true
  hexValue.value = currentColor.value
  if (fullMode.value) setHsvFromHex(currentColor.value)
  await nextTick()
  if (!open.value || generation !== panelGeneration) return
  measure()
  hexRef.value?.focus()
  window.addEventListener('pointerdown', onWindowPointerdown, true)
  window.addEventListener('scroll', onWindowScroll, { capture: true, passive: true })
  window.addEventListener('resize', onWindowResize)
}

function onWindowResize() {
  closePanel()
}

function closePanel({ restoreFocus = false }: { restoreFocus?: boolean } = {}) {
  panelGeneration += 1
  if (!open.value) return
  open.value = false
  panelStyle.value = {}
  stopDrag?.()
  window.removeEventListener('pointerdown', onWindowPointerdown, true)
  window.removeEventListener('scroll', onWindowScroll, true)
  window.removeEventListener('resize', onWindowResize)
  if (restoreFocus) triggerRef.value?.focus()
}

function toggle() {
  if (open.value) closePanel()
  else openPanel()
}

function onWindowPointerdown(event) {
  if (triggerRef.value?.contains(event.target)) return
  if (panelRef.value?.contains(event.target)) return
  closePanel()
}

function onWindowScroll(event) {
  const target = event.target
  if (target && target.nodeType && panelRef.value?.contains(target)) return
  closePanel()
}

function onPanelKeydown(event) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  // 浮层属于最内层，Esc 只关闭面板，不触发外层弹窗的 Esc 处理
  event.stopPropagation()
  closePanel({ restoreFocus: true })
}

function pick(color) {
  emit('update:modelValue', color)
  closePanel({ restoreFocus: true })
}

function applyHex() {
  const color = normalizeHex(hexValue.value) || (fullMode.value ? draftColor.value : '')
  if (!color) return
  emit('update:modelValue', color)
  closePanel({ restoreFocus: true })
}

onBeforeUnmount(closePanel)

defineExpose({
  click: () => openPanel(),
  focus: () => triggerRef.value?.focus(),
  el: triggerRef
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
