<template>
  <div ref="barRef" :class="[$style.tabBar, $style[styleKey('is', sizeClass)]]" role="tablist" :aria-label="ariaLabel">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      :data-key="tab.key"
      type="button"
      role="tab"
      :class="[$style.tabBarItem, { [$style.active]: tab.key === modelValue }]"
      :aria-selected="tab.key === modelValue"
      :tabindex="tab.key === modelValue ? 0 : -1"
      @click="select(tab.key)"
      @keydown="onKeydown($event, tab.key)"
    >
      <slot name="tab" :tab="tab" :active="tab.key === modelValue">{{ tab.label }}</slot>
    </button>
    <span :class="$style.tabBarIndicator" :style="indicatorStyle" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
import { normalizeComponentSize } from '@/constants/ui'
import { styleKey } from '@/utils/css'
import type { TabBarProps, TabBarEmits } from './types'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useCssModule, watch } from 'vue'

const props = withDefaults(defineProps<TabBarProps>(), {
  size: 'md',
  ariaLabel: ''
})

const emit = defineEmits<TabBarEmits>()

const sizeClass = computed(() => normalizeComponentSize(props.size))

const css = useCssModule()
const barRef = ref(null)
const indicatorStyle = ref({ width: '0px', transform: 'translateX(0)', opacity: 0 })
let observer = null

function updateIndicator() {
  const bar = barRef.value
  const active = bar?.querySelector(`.${css.tabBarItem}.${css.active}`)
  if (!bar || !active) return
  indicatorStyle.value = {
    width: `${active.offsetWidth}px`,
    transform: `translateX(${active.offsetLeft}px)`,
    opacity: 1
  }
}

function select(key: string) {
  if (key !== props.modelValue) emit('update:modelValue', key)
}

function onKeydown(event: KeyboardEvent, key: string) {
  const keys = props.tabs.map((tab) => tab.key)
  const index = keys.indexOf(key)
  let target = null
  if (event.key === 'ArrowRight') target = keys[(index + 1) % keys.length]
  else if (event.key === 'ArrowLeft') target = keys[(index - 1 + keys.length) % keys.length]
  else if (event.key === 'Home') target = keys[0]
  else if (event.key === 'End') target = keys[keys.length - 1]
  if (!target || target === key) return
  event.preventDefault()
  emit('update:modelValue', target)
  nextTick(() => barRef.value?.querySelector(`[data-key="${target}"]`)?.focus())
}

onMounted(() => {
  updateIndicator()
  const ResizeObserverImpl = globalThis.ResizeObserver
  if (typeof ResizeObserverImpl === 'undefined' || !barRef.value) return
  observer = new ResizeObserverImpl(updateIndicator)
  observer.observe(barRef.value)
  barRef.value.querySelectorAll(`.${css.tabBarItem}`).forEach((item) => observer.observe(item))
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

watch(
  () => props.modelValue,
  () => nextTick(updateIndicator)
)

watch(
  () => props.tabs.map((tab) => tab.label).join('|'),
  () => nextTick(updateIndicator)
)
</script>

<style module lang="scss" src="./style.module.scss"></style>
