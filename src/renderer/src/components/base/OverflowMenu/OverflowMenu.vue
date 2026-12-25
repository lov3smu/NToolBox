<template>
  <div ref="rootRef" :class="$style.overflowMenu">
    <slot name="trigger" :open="open" :toggle="toggle" />
    <Teleport to="body">
      <div
        v-if="open"
        ref="panelRef"
        v-clamp-viewport
        :class="[$style.overflowMenuPanel, $style[styleKey('is', sizeClass)]]"
        role="menu"
        :style="{ left: `${position.left}px`, top: `${position.top}px` }"
        @click.stop
        @keydown="onPanelKeydown"
      >
        <button
          v-for="item in items"
          :key="item.key"
          type="button"
          role="menuitem"
          :class="[$style.overflowMenuItem, { [$style.danger]: item.danger }]"
          :disabled="item.disabled"
          @click="select(item)"
        >
          <AppIcon v-if="item.icon" :name="item.icon" />
          <span>{{ item.label }}</span>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { normalizeComponentSize } from '@/constants/ui'
import { styleKey } from '@/utils/css'
import type { OverflowMenuProps, OverflowMenuEmits } from './types'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import AppIcon from '../AppIcon/AppIcon.vue'

const SIZE_METRICS = {
  xl: { width: 220, height: 40 },
  lg: { width: 200, height: 37 },
  md: { width: 180, height: 34 },
  sm: { width: 160, height: 30 },
  xs: { width: 144, height: 26 }
}

interface MenuItem {
  key?: string | number
  label: string
  icon?: string
  danger?: boolean
  disabled?: boolean
}

const props = withDefaults(defineProps<OverflowMenuProps>(), {
  items: () => [],
  align: 'end',
  size: 'md'
})

const emit = defineEmits<OverflowMenuEmits>()

const rootRef = ref(null)
const panelRef = ref(null)
const open = ref(false)
const position = ref({ left: 0, top: 0 })

const sizeClass = computed(() => normalizeComponentSize(props.size))
const metrics = computed(() => SIZE_METRICS[sizeClass.value])

function toggle() {
  if (open.value) close()
  else show()
}

function show() {
  const rect = rootRef.value?.getBoundingClientRect()
  if (!rect) return
  const { width: panelWidth, height: itemHeight } = metrics.value
  const height = props.items.length * itemHeight + 8
  const left = props.align === 'end' ? rect.right - panelWidth : rect.left
  position.value = {
    left: Math.max(8, Math.min(left, window.innerWidth - panelWidth - 8)),
    top: rect.bottom + height + 8 <= window.innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - height - 4)
  }
  open.value = true
  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', onWindowScroll, true)
  window.addEventListener('resize', close)
  nextTick(() => focusFirstMenuItem(panelRef.value))
}

function onPanelKeydown(event) {
  handleMenuKeydown(event, panelRef.value, close)
}

function close() {
  if (!open.value) return
  open.value = false
  window.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('scroll', onWindowScroll, true)
  window.removeEventListener('resize', close)
}

function onWindowScroll(event) {
  if (panelRef.value?.contains(event.target)) return
  close()
}

function onPointerDown(event) {
  if (rootRef.value?.contains(event.target) || panelRef.value?.contains(event.target)) return
  close()
}

function onKeydown(event) {
  if (event.key === 'Escape') close()
}

function select(item: MenuItem) {
  if (item.disabled) return
  close()
  emit('select', item)
}

onBeforeUnmount(close)
</script>

<style module lang="scss" src="./style.module.scss"></style>
