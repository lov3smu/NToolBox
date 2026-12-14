<template>
  <div
    v-if="menu.show"
    ref="menuRef"
    v-clamp-viewport
    class="context-menu"
    role="menu"
    :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
    @click.stop
    @keydown="onMenuKeydown"
  >
    <div role="menuitem" class="menu-item" @click="act(page.browser.selectKey, menu.key)">
      <AppIcon name="key" />
      {{ t('打开') }}
    </div>
    <div role="menuitem" class="menu-item" @click="act(page.browser.copyKeyName, menu.key)">
      <AppIcon name="copy" />
      {{ t('复制键名') }}
    </div>
    <div class="menu-divider" role="separator" />
    <div
      role="menuitem"
      class="menu-item"
      :class="{ disabled: page.readOnly }"
      @click="act(page.browser.openRenameDialog, menu.key)"
    >
      <AppIcon name="edit" />
      {{ t('重命名键') }}
    </div>
    <div
      role="menuitem"
      class="menu-item"
      :class="{ disabled: page.readOnly }"
      @click="act(page.browser.openTtlDialog, menu.key)"
    >
      <AppIcon name="clock" />
      {{ t('设置过期时间') }}
    </div>
    <div
      role="menuitem"
      class="menu-item"
      :class="{ disabled: page.readOnly || !canPersist }"
      @click="act(page.browser.persistKey, menu.key)"
    >
      <AppIcon name="zap" />
      {{ t('移除过期时间') }}
    </div>
    <div class="menu-divider" role="separator" />
    <div
      role="menuitem"
      class="menu-item danger"
      :class="{ disabled: page.readOnly }"
      @click="act(page.browser.askDeleteKey, menu.key)"
    >
      <AppIcon name="trash" />
      {{ t('删除键') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'
import { AppIcon } from '@/components'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)
const menu = computed(() => page.browser.keyMenu)
const menuRef = ref(null)

const canPersist = computed(() => {
  if (menu.value.key !== page.browser.selectedKey) return true
  const ttl = page.browser.keyInfo?.ttl
  return typeof ttl === 'number' && ttl >= 0
})

watch(
  () => menu.value.show,
  (show) => {
    if (show) nextTick(() => focusFirstMenuItem(menuRef.value))
  }
)

function act(handler, ...args) {
  page.browser.hideKeyMenu()
  if (typeof handler === 'function') void handler(...args)
}

function onMenuKeydown(event) {
  handleMenuKeydown(event, menuRef.value, page.browser.hideKeyMenu)
}
</script>
