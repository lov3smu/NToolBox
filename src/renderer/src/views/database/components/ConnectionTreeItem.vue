<template>
  <div v-if="!filtering || visibleDatabases.length" class="connection-container">
    <div
      :class="[
        'connection-item',
        {
          active: selectedConnection?.name === conn.name,
          dragging: draggingConnection === conn.name
        }
      ]"
      draggable="true"
      role="button"
      tabindex="0"
      :aria-expanded="conn.active ? expandedConnections.includes(conn.name) : undefined"
      @dragstart="onDragStartConnection(conn)"
      @dragend="onDragEndConnection"
      @click="selectConnection(conn)"
      @dblclick="handleConnectionDoubleClick(conn)"
      @keydown.enter.prevent="handleConnectionDoubleClick(conn)"
      @keydown.space.prevent="selectConnection(conn)"
      @keydown="
        handleExpandKeys($event, expandedConnections.includes(conn.name), () => toggleConnectionDatabases(conn.name))
      "
      @contextmenu.prevent.stop="showContextMenu($event, 'connection', conn)"
    >
      <span class="connection-expand-placeholder">
        <AppIcon
          name="chevron-right"
          class="connection-expand-icon"
          :class="{ expanded: expandedConnections.includes(conn.name) }"
          :style="{
            visibility: conn.active ? 'visible' : 'hidden'
          }"
          @click.stop="toggleConnectionDatabases(conn.name)"
        />
      </span>
      <EngineLogo :engine="conn.engine" size="xs" class="connection-type-icon" />
      <span v-if="conn.color" class="connection-color-dot" :style="{ background: conn.color }" />
      <span class="connection-name">{{ conn.name }}</span>
      <span v-if="conn.readOnly" class="connection-readonly-badge" :title="t('只读连接')">{{ t('只读') }}</span>
      <span
        :class="['connection-status-dot', { active: conn.active }]"
        :title="conn.active ? t('已连接') : t('未连接')"
      />
    </div>
    <div v-if="conn.active && (expandedConnections.includes(conn.name) || filtering)" class="connection-databases">
      <div v-for="db in visibleDatabases" :key="db" class="database-wrapper">
        <div
          :class="[
            'database-item',
            {
              active:
                selectedConnection?.name === conn.name &&
                selectedDatabase === db &&
                selectedObject?.type === 'database' &&
                selectedObject?.name === db
            }
          ]"
          role="button"
          tabindex="0"
          :aria-expanded="
            openedDatabases.includes(`${conn.name}_${db}`)
              ? expandedDatabases.includes(`${conn.name}_${db}`)
              : undefined
          "
          @click.stop="handleSelectConnectionDatabase(conn, db)"
          @dblclick="openDatabaseFromSidebar(conn, db)"
          @keydown.enter.prevent="openDatabaseFromSidebar(conn, db)"
          @keydown.space.prevent="handleSelectConnectionDatabase(conn, db)"
          @keydown="
            handleExpandKeys($event, expandedDatabases.includes(`${conn.name}_${db}`), () =>
              toggleDatabaseObjects(conn.name, db)
            )
          "
          @contextmenu.prevent.stop="showContextMenu($event, 'database', { connection: conn, database: db })"
        >
          <span class="db-expand-placeholder">
            <AppIcon
              v-if="openedDatabases.includes(`${conn.name}_${db}`)"
              name="chevron-right"
              class="db-expand-icon"
              :class="{ expanded: filtering || expandedDatabases.includes(`${conn.name}_${db}`) }"
              @click.stop="toggleDatabaseObjects(conn.name, db)"
            />
          </span>
          <AppIcon
            name="database"
            :class="['db-icon', openedDatabases.includes(`${conn.name}_${db}`) ? 'opened' : '']"
          />
          <span class="db-name">{{ db }}</span>
          <span v-if="openedDatabases.includes(`${conn.name}_${db}`)" class="db-status-dot" :title="t('已打开')" />
        </div>
        <div v-if="filtering || expandedDatabases.includes(`${conn.name}_${db}`)" class="database-objects">
          <ObjectCategoryGroup
            v-if="!filtering || tablesFor(db).length"
            type="table"
            :label="t('表')"
            icon="table"
            icon-class="table-icon"
            :items="displayItems(db, 'tables')"
            :count="categoryCount(db, 'tables')"
            :loading="isCategoryLoading(db, 'tables')"
            :expanded="filtering || expandedObjectCategories.includes(`${conn.name}_${db}_tables`)"
            :remaining="remainingFor(db, 'tables')"
            :selected-type="selectedObject?.type"
            :selected-name="selectedObject?.name"
            :selected="isCategorySelected(db, 'tables')"
            enter-opens
            item-context-menu
            @toggle="toggleObjectCategory(conn.name, db, 'tables')"
            @select-category="selectCategory(conn, db, 'tables')"
            @category-contextmenu="
              showContextMenu($event, 'category', { connection: conn, database: db, category: 'tables' })
            "
            @select-item="handleSelectConnectionDatabaseTable(conn, db, $event)"
            @open-item="openTable({ connection: conn, database: db, table: $event })"
            @item-contextmenu="
              (event, table) => showContextMenu(event, 'table', { connection: conn, database: db, table })
            "
            @load-more="loadMore(db, 'tables')"
          />
          <ObjectCategoryGroup
            v-if="!filtering || viewsFor(db).length"
            type="view"
            :label="t('视图')"
            icon="eye"
            icon-class="view-icon"
            :items="displayItems(db, 'views')"
            :count="categoryCount(db, 'views')"
            :loading="isCategoryLoading(db, 'views')"
            :expanded="filtering || expandedObjectCategories.includes(`${conn.name}_${db}_views`)"
            :remaining="remainingFor(db, 'views')"
            :selected-type="selectedObject?.type"
            :selected-name="selectedObject?.name"
            :selected="isCategorySelected(db, 'views')"
            enter-opens
            @toggle="toggleObjectCategory(conn.name, db, 'views')"
            @select-category="selectCategory(conn, db, 'views')"
            @category-contextmenu="
              showContextMenu($event, 'category', { connection: conn, database: db, category: 'views' })
            "
            @select-item="handleSelectConnectionDatabaseView(conn, db, $event)"
            @open-item="openTable({ connection: conn, database: db, table: $event, isView: true })"
            @load-more="loadMore(db, 'views')"
          />
          <ObjectCategoryGroup
            v-if="!filtering && supports('routines')"
            type="function"
            :label="t('函数')"
            icon="function"
            icon-class="function-icon"
            :items="displayItems(db, 'functions')"
            :count="categoryCount(db, 'functions')"
            :loading="isCategoryLoading(db, 'functions')"
            :expanded="expandedObjectCategories.includes(`${conn.name}_${db}_functions`)"
            :remaining="remainingFor(db, 'functions')"
            :selected-type="selectedObject?.type"
            :selected-name="selectedObject?.name"
            :selected="isCategorySelected(db, 'functions')"
            @toggle="toggleObjectCategory(conn.name, db, 'functions')"
            @select-category="selectCategory(conn, db, 'functions')"
            @category-contextmenu="
              showContextMenu($event, 'category', { connection: conn, database: db, category: 'functions' })
            "
            @select-item="handleSelectConnectionDatabaseFunction(conn, db, $event)"
            @load-more="loadMore(db, 'functions')"
          />
          <ObjectCategoryGroup
            v-if="!filtering && supports('routines')"
            type="procedure"
            :label="t('存储过程')"
            icon="procedure"
            icon-class="procedure-icon"
            :items="displayItems(db, 'procedures')"
            :count="categoryCount(db, 'procedures')"
            :loading="isCategoryLoading(db, 'procedures')"
            :expanded="expandedObjectCategories.includes(`${conn.name}_${db}_procedures`)"
            :remaining="remainingFor(db, 'procedures')"
            :selected-type="selectedObject?.type"
            :selected-name="selectedObject?.name"
            :selected="isCategorySelected(db, 'procedures')"
            enter-opens
            @toggle="toggleObjectCategory(conn.name, db, 'procedures')"
            @select-category="selectCategory(conn, db, 'procedures')"
            @category-contextmenu="
              showContextMenu($event, 'category', { connection: conn, database: db, category: 'procedures' })
            "
            @select-item="handleSelectConnectionDatabaseProcedure(conn, db, $event)"
            @open-item="previewProcedureInQuery({ connection: conn, database: db, procedure: $event })"
            @load-more="loadMore(db, 'procedures')"
          />
          <ObjectCategoryGroup
            v-if="!filtering && supports('triggers')"
            type="trigger"
            :label="t('触发器')"
            icon="zap"
            icon-class="trigger-icon"
            :items="displayItems(db, 'triggers')"
            :count="categoryCount(db, 'triggers')"
            :loading="isCategoryLoading(db, 'triggers')"
            :expanded="expandedObjectCategories.includes(`${conn.name}_${db}_triggers`)"
            :remaining="remainingFor(db, 'triggers')"
            :selected-type="selectedObject?.type"
            :selected-name="selectedObject?.name"
            :selected="isCategorySelected(db, 'triggers')"
            @toggle="toggleObjectCategory(conn.name, db, 'triggers')"
            @select-category="selectCategory(conn, db, 'triggers')"
            @category-contextmenu="
              showContextMenu($event, 'category', { connection: conn, database: db, category: 'triggers' })
            "
            @select-item="handleSelectConnectionDatabaseTrigger(conn, db, $event)"
            @load-more="loadMore(db, 'triggers')"
          />
          <ObjectCategoryGroup
            v-if="!filtering && supports('events')"
            type="event"
            :label="t('事件')"
            icon="history"
            icon-class="event-icon"
            :items="displayItems(db, 'events')"
            :count="categoryCount(db, 'events')"
            :loading="isCategoryLoading(db, 'events')"
            :expanded="expandedObjectCategories.includes(`${conn.name}_${db}_events`)"
            :remaining="remainingFor(db, 'events')"
            :selected-type="selectedObject?.type"
            :selected-name="selectedObject?.name"
            :selected="isCategorySelected(db, 'events')"
            enter-opens
            @toggle="toggleObjectCategory(conn.name, db, 'events')"
            @select-category="selectCategory(conn, db, 'events')"
            @category-contextmenu="
              showContextMenu($event, 'category', { connection: conn, database: db, category: 'events' })
            "
            @select-item="handleSelectConnectionDatabaseEvent(conn, db, $event)"
            @open-item="openEventDialog({ connection: conn, database: db, event: $event })"
            @load-more="loadMore(db, 'events')"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { getEngineCapabilities } from '@shared/databaseEngines'
import { computed, inject, ref } from 'vue'

import { AppIcon } from '@/components'
import EngineLogo from './EngineLogo.vue'
import ObjectCategoryGroup from './ObjectCategoryGroup.vue'
const databaseStore: any = inject('database')
const {
  connectionDatabases,
  databaseObjectsMap,
  draggingConnection,
  expandedConnections,
  expandedDatabases,
  expandedObjectCategories,
  handleConnectionDoubleClick,
  handleSelectConnectionDatabase,
  handleSelectConnectionDatabaseEvent,
  handleSelectConnectionDatabaseFunction,
  handleSelectConnectionDatabaseProcedure,
  handleSelectConnectionDatabaseTable,
  handleSelectConnectionDatabaseTrigger,
  handleSelectConnectionDatabaseView,
  objectCategoryLoading,
  onDragEndConnection,
  onDragStartConnection,
  openDatabaseFromSidebar,
  openEventDialog,
  openTable,
  openedDatabases,
  previewProcedureInQuery,
  selectCategory,
  selectConnection,
  selectedCategory,
  selectedConnection,
  selectedDatabase,
  selectedInfoType,
  selectedObject,
  showContextMenu,
  toggleConnectionDatabases,
  toggleDatabaseObjects,
  toggleObjectCategory
} = databaseStore

const props = defineProps({
  conn: { type: Object as any, required: true },
  filterKeyword: { type: String, default: '' }
})

const filtering = computed(() => props.filterKeyword.length > 0)
const keyword = computed(() => props.filterKeyword.toLowerCase())
const engineCapabilities = computed(() => getEngineCapabilities(props.conn.engine))

function supports(feature) {
  return engineCapabilities.value[feature] === true
}

function matches(name) {
  return String(name || '')
    .toLowerCase()
    .includes(keyword.value)
}

function isCategorySelected(db, category) {
  return (
    selectedInfoType.value === 'category' &&
    selectedCategory.value?.connectionName === props.conn.name &&
    selectedCategory.value?.database === db &&
    selectedCategory.value?.type === category
  )
}

function objectsFor(db) {
  const objectsKey = `${props.conn.name}_${db}`
  if (!openedDatabases.value.includes(objectsKey)) return null
  return databaseObjectsMap.value[objectsKey] || null
}

const visibleDatabases = computed(() => {
  const databases = connectionDatabases.value[props.conn.name] || []
  if (!filtering.value) return databases

  return databases.filter((db) => {
    if (matches(db)) return true
    const objects = objectsFor(db)
    if (!objects) return false
    return [...(objects.tables || []), ...(objects.views || [])].some(matches)
  })
})

function tablesFor(db) {
  const tables = objectsFor(db)?.tables || []
  return filtering.value ? tables.filter(matches) : tables
}

function viewsFor(db) {
  const views = objectsFor(db)?.views || []
  return filtering.value ? views.filter(matches) : views
}

const OBJECT_RENDER_LIMIT = 200
const OBJECT_RENDER_STEP = 300
const renderLimits = ref({})

function categoryItems(db, category) {
  if (category === 'tables') return tablesFor(db)
  if (category === 'views') return viewsFor(db)
  const items = objectsFor(db)?.[category] || []
  return filtering.value ? items.filter(matches) : items
}

function isCategoryLoading(db, category) {
  return Boolean(objectCategoryLoading.value[`${props.conn.name}_${db}_${category}`])
}

function categoryCount(db, category) {
  if (isCategoryLoading(db, category)) return '…'
  const objects = objectsFor(db)
  if (!objects || !Array.isArray(objects[category])) return ''
  return categoryItems(db, category).length
}

function renderLimitKey(db, category) {
  return `${props.conn.name}_${db}_${category}`
}

function renderLimit(db, category) {
  return renderLimits.value[renderLimitKey(db, category)] || OBJECT_RENDER_LIMIT
}

function displayItems(db, category) {
  return categoryItems(db, category).slice(0, renderLimit(db, category))
}

function remainingFor(db, category) {
  return Math.max(0, categoryItems(db, category).length - renderLimit(db, category))
}

function loadMore(db, category) {
  renderLimits.value = {
    ...renderLimits.value,
    [renderLimitKey(db, category)]: renderLimit(db, category) + OBJECT_RENDER_STEP
  }
}

function handleExpandKeys(event, expanded, toggle) {
  if ((event.key === 'ArrowRight' && !expanded) || (event.key === 'ArrowLeft' && expanded)) {
    event.preventDefault()
    toggle()
  }
}
</script>
