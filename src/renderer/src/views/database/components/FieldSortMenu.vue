<template>
  <div
    v-if="fieldSortMenu.show"
    ref="menuRef"
    v-clamp-viewport
    class="context-menu"
    role="menu"
    :style="{ left: fieldSortMenu.x + 'px', top: fieldSortMenu.y + 'px' }"
    @click.stop
    @keydown="onMenuKeydown"
  >
    <div class="menu-title">
      <span class="menu-title-field">{{ fieldSortMenu.fieldName }}</span>
      <span v-if="sortRank >= 0" class="menu-title-value">
        {{ sortOrder === 'ASC' ? t('升序') : t('降序') }} · {{ t('排序优先级 {p0}', { p0: sortRank + 1 }) }}
      </span>
    </div>
    <div role="menuitem" class="menu-item" @click="sortFieldAsc()">
      <AppIcon name="chevron-up" />
      {{ t('升序排序') }}
    </div>
    <div role="menuitem" class="menu-item" @click="sortFieldDesc()">
      <AppIcon name="chevron-down" />
      {{ t('降序排序') }}
    </div>
    <div class="menu-divider" role="separator" />
    <div role="menuitem" class="menu-item" @click="appendFieldSortAsc()">
      <AppIcon name="sort-ascending" />
      {{ t('追加升序排序') }}
    </div>
    <div role="menuitem" class="menu-item" @click="appendFieldSortDesc()">
      <AppIcon name="sort-descending" />
      {{ t('追加降序排序') }}
    </div>
    <div class="menu-divider" role="separator" />
    <div role="menuitem" class="menu-item" @click="filterField()">
      <AppIcon name="filter" />
      {{ t('筛选此列…') }}
    </div>
    <div v-if="fieldFilterCount > 0" role="menuitem" class="menu-item" @click="clearFieldFilter()">
      <AppIcon name="close" />
      {{ t('清除此列筛选') }}
    </div>
    <div class="menu-divider" role="separator" />
    <div role="menuitem" class="menu-item" @click="clearFieldSort()">
      <AppIcon name="close" />
      {{ t('移除所有排序') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { computed, inject, nextTick, ref, watch } from 'vue'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import { fieldFilterCount as countFieldConditions } from '../filterTree'

import { AppIcon } from '@/components'
const databaseStore: any = inject('database')
const {
  appendFieldSortAsc,
  appendFieldSortDesc,
  clearFieldFilter,
  clearFieldSort,
  fieldSortMenu,
  filterField,
  hideFieldSortMenu,
  sortFieldAsc,
  sortFieldDesc
} = databaseStore

const menuRef = ref(null)

const sortRank = computed(() => {
  const { tab, fieldName } = fieldSortMenu.value
  if (!tab || !fieldName) return -1
  return (tab.sorts || []).findIndex((item) => item.field === fieldName)
})

const sortOrder = computed(() => {
  const { tab, fieldName } = fieldSortMenu.value
  return (tab.sorts || []).find((item) => item.field === fieldName)?.order || ''
})

const fieldFilterCount = computed(() => {
  const { tab, fieldName } = fieldSortMenu.value
  if (!tab || !fieldName) return 0
  return countFieldConditions(tab.filters, fieldName)
})

watch(
  () => fieldSortMenu.value.show,
  (show) => {
    if (show) nextTick(() => focusFirstMenuItem(menuRef.value))
  }
)

function onMenuKeydown(event) {
  handleMenuKeydown(event, menuRef.value, hideFieldSortMenu)
}
</script>
