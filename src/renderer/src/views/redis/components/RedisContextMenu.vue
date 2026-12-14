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
    <template v-if="menu.type === 'header'">
      <div role="menuitem" class="menu-item" @click="act(page.connectionsApi.startCreate)">
        <AppIcon name="plus" />
        {{ t('新建连接') }}
      </div>
      <div role="menuitem" class="menu-item" @click="act(sidebar.handleCloseAll)">
        <AppIcon name="power" />
        {{ t('关闭所有连接') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div role="menuitem" class="menu-item" @click="act(sidebar.refreshSidebar)">
        <AppIcon name="refresh" />
        {{ t('刷新') }}
      </div>
    </template>

    <template v-else-if="menu.type === 'connection'">
      <div role="menuitem" class="menu-item" @click="act(sidebar.openConnection, menu.target)">
        <AppIcon name="database" />
        {{ t('设为当前连接') }}
      </div>
      <div role="menuitem" class="menu-item" @click="act(sidebar.toggleConnection, menu.target)">
        <AppIcon name="power" />
        {{ menu.target?.active ? t('断开连接') : t('连接') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div role="menuitem" class="menu-item" @click="act(page.connectionsApi.startEdit, menu.target)">
        <AppIcon name="edit" />
        {{ t('编辑连接') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div class="menu-label">{{ t('移动到分组') }}</div>
      <div
        v-for="group in sidebar.moveTargets(menu.target)"
        :key="group"
        role="menuitem"
        class="menu-item"
        @click="act(sidebar.moveConnectionToGroup, menu.target, group)"
      >
        <AppIcon name="folder" />
        {{ group }}
      </div>
      <div
        v-if="sidebar.canMoveToUngrouped(menu.target)"
        role="menuitem"
        class="menu-item"
        @click="act(sidebar.moveConnectionToGroup, menu.target, '')"
      >
        <AppIcon name="folder-open" />
        {{ t('未分组') }}
      </div>
      <div role="menuitem" class="menu-item" @click="act(sidebar.openGroupMoveNew, menu.target)">
        <AppIcon name="folder-plus" />
        {{ t('新建分组…') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div role="menuitem" class="menu-item danger" @click="act(sidebar.askDelete, menu.target)">
        <AppIcon name="trash" />
        {{ t('删除连接') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div role="menuitem" class="menu-item" @click="act(sidebar.refreshSidebar)">
        <AppIcon name="refresh" />
        {{ t('刷新') }}
      </div>
    </template>

    <template v-else-if="menu.type === 'group'">
      <div role="menuitem" class="menu-item" @click="act(page.connectionsApi.startCreate, menu.target?.group)">
        <AppIcon name="plus" />
        {{ t('新建连接到此分组') }}
      </div>
      <div role="menuitem" class="menu-item" @click="act(sidebar.openGroupRename, menu.target?.group)">
        <AppIcon name="edit" />
        {{ t('重命名分组') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div role="menuitem" class="menu-item danger" @click="act(sidebar.askDeleteGroup, menu.target?.group)">
        <AppIcon name="trash" />
        {{ t('删除分组') }}
      </div>
    </template>

    <template v-else-if="menu.type === 'database'">
      <div role="menuitem" class="menu-item" @click="act(sidebar.selectDb, menu.target?.db)">
        <AppIcon name="database" />
        {{ t('切换数据库') }}
      </div>
      <div role="menuitem" class="menu-item" @click="act(browseDb, menu.target?.db)">
        <AppIcon name="key" />
        {{ t('浏览键') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div role="menuitem" class="menu-item" @click="act(sidebar.refreshSidebar)">
        <AppIcon name="refresh" />
        {{ t('刷新数据库列表') }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'
import { AppIcon } from '@/components'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)
const sidebar = page.sidebar
const menu = computed(() => sidebar.contextMenu)
const menuRef = ref(null)

watch(
  () => menu.value.show,
  (show) => {
    if (show) nextTick(() => focusFirstMenuItem(menuRef.value))
  }
)

function act(handler, ...args) {
  sidebar.hideContextMenu()
  if (typeof handler === 'function') void handler(...args)
}

function browseDb(db) {
  page.activeTab = 'browser'
  return sidebar.selectDb(db)
}

function onMenuKeydown(event) {
  handleMenuKeydown(event, menuRef.value, sidebar.hideContextMenu)
}
</script>
