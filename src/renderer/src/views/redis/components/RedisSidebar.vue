<template>
  <aside class="redis-sidebar" :style="{ width: sidebar.sidebarWidth + 'px' }">
    <div class="sidebar-header" @contextmenu.prevent="sidebar.showContextMenu($event, 'header')">
      <h3>
        <AppIcon name="redis" class="title-icon" />
        {{ t('我的连接') }}
      </h3>
      <div class="sidebar-header-actions" @click.stop>
        <button class="sidebar-icon-btn" :title="t('新建连接')" @click="page.connectionsApi.startCreate()">
          <AppIcon name="plus" />
        </button>
        <button class="sidebar-icon-btn" :title="t('刷新')" @click="sidebar.refreshSidebar()">
          <AppIcon name="refresh" />
        </button>
      </div>
    </div>

    <div class="connection-list">
      <div v-for="section in sidebar.groupSections" :key="section.group || '__ungrouped__'" class="connection-group">
        <div
          v-if="sidebar.showGroupHeaders"
          class="group-header-row"
          role="button"
          tabindex="0"
          :aria-expanded="!sidebar.isGroupCollapsed(section.group)"
          @click="sidebar.toggleGroup(section.group)"
          @keydown.enter.prevent="sidebar.toggleGroup(section.group)"
          @keydown.space.prevent="sidebar.toggleGroup(section.group)"
          @contextmenu.prevent.stop="
            section.group && sidebar.showContextMenu($event, 'group', { group: section.group })
          "
        >
          <AppIcon
            name="chevron-right"
            class="group-expand-icon"
            :class="{ expanded: !sidebar.isGroupCollapsed(section.group) }"
          />
          <AppIcon name="folder" class="group-icon" />
          <span class="group-name">{{ section.group || t('未分组') }}</span>
          <span class="group-count">{{ section.connections.length }}</span>
        </div>

        <div v-if="!sidebar.isGroupCollapsed(section.group)" class="connection-group-body">
          <div v-for="connection in section.connections" :key="connection.name" class="connection-wrapper">
            <div
              class="connection-item"
              :class="{ active: connection.name === page.selectedName }"
              :title="connectionTitle(connection)"
              @click="sidebar.openConnection(connection)"
              @dblclick="sidebar.toggleConnection(connection)"
              @contextmenu.prevent.stop="sidebar.showContextMenu($event, 'connection', connection)"
            >
              <AppIcon
                v-if="expandable(connection)"
                name="chevron-right"
                class="connection-expand-icon"
                :class="{ expanded: sidebar.isExpanded(connection.name) }"
                @click.stop="sidebar.toggleExpand(connection)"
              />
              <span v-else class="connection-expand-placeholder" />
              <AppIcon name="redis" class="connection-type-icon" :class="{ online: connection.active }" />
              <span class="connection-name">{{ connection.name }}</span>
              <span v-if="connection.readOnly" class="connection-readonly-badge">{{ t('只读') }}</span>
              <span class="connection-status-dot" :class="{ active: connection.active }" />
            </div>

            <div v-if="sidebar.isExpanded(connection.name)" class="connection-databases">
              <template v-if="showDbNodes(connection)">
                <div
                  v-for="node in sidebar.dbNodes"
                  :key="node.db"
                  class="database-item"
                  :class="{ active: node.db === page.activeDb }"
                  role="button"
                  tabindex="0"
                  :aria-label="`DB ${node.db}`"
                  @click.stop="sidebar.selectDb(node.db)"
                  @dblclick="sidebar.openDb(node.db)"
                  @keydown.enter.prevent="sidebar.openDb(node.db)"
                  @keydown.space.prevent="sidebar.selectDb(node.db)"
                  @contextmenu.prevent.stop="sidebar.showContextMenu($event, 'database', node)"
                >
                  <AppIcon name="database" class="db-icon" :class="{ active: node.db === page.activeDb }" />
                  <span class="db-name">DB {{ node.db }}</span>
                </div>
              </template>
              <div v-else class="database-hint">
                {{ connection.active ? t('选中该连接后可浏览数据库') : t('连接后可浏览数据库') }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <EmptyState v-if="sidebar.searchActive && !sidebar.hasSearchMatches" size="sm" :title="sidebar.searchHint" />
      <EmptyState
        v-else-if="!page.connections.length"
        size="sm"
        icon="redis"
        :title="t('暂无 Redis 连接')"
        :description="t('添加一个 Redis 连接开始使用')"
      >
        <template #actions>
          <AppButton size="sm" @click="page.connectionsApi.startCreate()">{{ t('新建连接') }}</AppButton>
        </template>
      </EmptyState>
    </div>

    <div class="sidebar-footer">
      <div class="sidebar-search" :class="{ 'is-active': sidebar.searchActive }">
        <AppIcon name="search" />
        <AppInput
          v-model="sidebar.searchKeyword"
          size="sm"
          plain
          :placeholder="t('搜索连接')"
          @keydown.esc="sidebar.searchKeyword = ''"
        />
        <button
          v-if="sidebar.searchKeyword"
          type="button"
          class="sidebar-search-clear"
          :title="t('清除搜索')"
          @click="sidebar.searchKeyword = ''"
        >
          <AppIcon name="close" />
        </button>
      </div>
    </div>

    <div
      class="sidebar-resize-handle"
      role="separator"
      aria-orientation="vertical"
      :aria-label="t('调整侧栏宽度')"
      tabindex="0"
      @mousedown="sidebar.startResize"
      @keydown="sidebar.onResizeKeydown"
    />

    <ConfirmDialog
      :show="Boolean(sidebar.pendingDelete)"
      :title="t('删除连接')"
      :message="t('确定删除连接 {name}？该操作不可撤销。', { name: sidebar.pendingDelete?.name || '' })"
      :confirm-text="t('删除')"
      danger
      @confirm="sidebar.confirmDelete"
      @close="sidebar.pendingDelete = null"
    />

    <ConfirmDialog
      :show="Boolean(sidebar.pendingGroupDelete)"
      :title="t('删除分组')"
      :message="t('删除分组 {name}？组内连接会移动到未分组。', { name: sidebar.pendingGroupDelete })"
      :confirm-text="t('删除')"
      danger
      @confirm="sidebar.confirmDeleteGroup"
      @close="sidebar.pendingGroupDelete = ''"
    />

    <GroupDialog />
  </aside>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, EmptyState } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'
import ConfirmDialog from './ConfirmDialog.vue'
import GroupDialog from './GroupDialog.vue'

const page: any = inject(REDIS_PAGE_KEY)
const sidebar = page.sidebar

function showDbNodes(connection) {
  return connection.name === page.selectedName && connection.active
}

function expandable(connection) {
  return Boolean(page.connections.length) && (connection.active || sidebar.searchActive)
}

function connectionTitle(connection) {
  const base = `${connection.name} · ${connection.host}:${connection.port}`
  return connection.active ? `${base} · DB ${page.activeDb}` : base
}
</script>
