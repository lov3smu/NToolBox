<template>
  <div ref="rootRef" :class="[$style['split-picker'], $style[`is-${sizeClass}`]]">
    <button
      type="button"
      :class="[$style['split-trigger'], { [$style['is-active']]: splitActive }]"
      :title="t('分屏')"
      aria-haspopup="menu"
      :aria-expanded="menuOpen"
      @click="toggleMenu"
    >
      <AppIcon name="split" />
      <span>{{ t('分屏') }}</span>
    </button>

    <Teleport to="body">
      <Transition name="split-menu-pop">
        <div v-if="menuOpen" ref="menuRef" :class="$style['split-menu']" role="menu" :style="menuStyle" @click.stop>
          <div :class="$style['split-menu-title']">{{ t('选择工具分屏打开') }}</div>
          <div :class="$style['split-menu-list']">
            <template v-for="group in groups" :key="group.id">
              <div :class="$style['split-menu-group']">{{ t(group.label) }}</div>
              <button
                v-for="tool in group.tools"
                :key="tool.path"
                type="button"
                role="menuitem"
                :class="[$style['split-menu-item'], { [$style['is-current']]: secondaryPath === tool.path }]"
                @click="choose(tool)"
              >
                <span :class="$style['split-menu-icon']" v-html="tool.icon" />
                <span :class="$style['split-menu-label']">{{ t(tool.name) }}</span>
                <AppIcon
                  v-if="secondaryPath === tool.path"
                  name="check"
                  :stroke-width="2.4"
                  :class="$style['split-menu-check']"
                />
              </button>
            </template>
          </div>
          <button v-if="splitActive" type="button" :class="$style['split-menu-close']" @click="emit('close-split')">
            {{ t('关闭分屏') }}
          </button>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import type { SplitPickerEmits, SplitPickerProps } from './types'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { MENU_GROUP_LABELS, splitTools } from '@shared/navTools'
import { t } from '@/i18n'

import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = withDefaults(defineProps<SplitPickerProps>(), {
  size: 'md'
})

const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))

const GROUP_ORDER = ['primary', 'file', 'dev', 'content', 'system']
const GROUP_LABELS = MENU_GROUP_LABELS
const MENU_WIDTH = 248
const MENU_GAP = 6
const VIEWPORT_MARGIN = 8

const secondaryPath = computed(() => props.secondaryPath || '')
const splitActive = computed(() => Boolean(secondaryPath.value))
const emit = defineEmits<SplitPickerEmits>()

const rootRef = ref(null)
const menuRef = ref(null)
const menuOpen = ref(false)
const menuStyle = ref({})

const groups = computed(() => {
  const items = splitTools.filter((tool) => tool.path !== props.currentPath)
  return GROUP_ORDER.map((id) => ({
    id,
    label: GROUP_LABELS[id],
    tools: items.filter((tool) => tool.menuGroup === id)
  })).filter((group) => group.tools.length > 0)
})

function measure() {
  const trigger = rootRef.value?.getBoundingClientRect()
  const menu = menuRef.value?.getBoundingClientRect()
  if (!trigger || !menu) return
  const width = Math.min(MENU_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2)
  const left = Math.min(Math.max(VIEWPORT_MARGIN, trigger.right - width), window.innerWidth - width - VIEWPORT_MARGIN)
  const spaceBelow = window.innerHeight - trigger.bottom - MENU_GAP - VIEWPORT_MARGIN
  const spaceAbove = trigger.top - MENU_GAP - VIEWPORT_MARGIN
  const flipUp = spaceBelow < menu.height && spaceAbove > spaceBelow
  const top = flipUp ? Math.max(VIEWPORT_MARGIN, trigger.top - menu.height - MENU_GAP) : trigger.bottom + MENU_GAP
  menuStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(Math.max(180, flipUp ? spaceAbove : spaceBelow))}px`
  }
}

async function openMenu() {
  menuOpen.value = true
  await nextTick()
  measure()
}

function toggleMenu() {
  if (menuOpen.value) closeMenu()
  else openMenu()
}

function choose(tool) {
  menuOpen.value = false
  if (tool.path === props.currentPath) return
  emit('open-split', tool.path)
}

function closeMenu() {
  menuOpen.value = false
}

function onPointerDown(event) {
  if (!menuOpen.value) return
  if (rootRef.value?.contains(event.target) || menuRef.value?.contains(event.target)) return
  closeMenu()
}

function onKeyDown(event) {
  if (event.key === 'Escape' && menuOpen.value) closeMenu()
}

function onScroll(event) {
  if (!menuOpen.value) return
  const target = event.target
  if (target && target.nodeType && (rootRef.value?.contains(target) || menuRef.value?.contains(target))) return
  closeMenu()
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('keydown', onKeyDown)
  window.addEventListener('scroll', onScroll, true)
  window.addEventListener('resize', closeMenu)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', closeMenu)
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
