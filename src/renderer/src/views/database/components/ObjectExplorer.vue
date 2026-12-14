<template>
  <div v-if="activeTabId === 'object'" class="object-panel">
    <div v-if="selectedInfoType" class="object-content">
      <div class="object-header">
        <div class="object-title">
          <AppIcon :name="panelIconName" class="object-type-icon" :class="panelIconClass" />
          <span>{{ infoHeaderName }}</span>
          <span class="object-type-label">{{ infoHeaderDesc }}</span>
        </div>
        <div v-if="selectedInfoType === 'database' || selectedInfoType === 'table'" class="object-search">
          <AppInput
            v-model="objectSearchKeyword"
            type="text"
            :placeholder="t('搜索...')"
            class="search-input"
            size="sm"
            plain
          />
        </div>
      </div>

      <div v-if="selectedInfoType === 'connection'" class="object-detail">
        <div class="info-content">
          <div class="info-item">
            <span class="info-label">{{ t('主机') }}</span>
            <span class="info-value">{{ selectedConnection?.host || '--' }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">{{ t('端口') }}</span>
            <span class="info-value">{{ selectedConnection?.port || '--' }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">{{ t('用户名') }}</span>
            <span class="info-value">{{ selectedConnection?.user || '--' }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">{{ t('状态') }}</span>
            <span :class="['info-value', selectedConnection?.active ? 'connected' : 'disconnected']">
              {{ selectedConnection?.active ? t('已连接') : t('未连接') }}
            </span>
          </div>
          <template v-if="connectionInfo">
            <div class="info-item">
              <span class="info-label">{{ t('服务器版本') }}</span>
              <span class="info-value">{{ connectionInfo.version || '--' }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('字符集') }}</span>
              <span class="info-value">{{ connectionInfo.charset || '--' }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('排序规则') }}</span>
              <span class="info-value">{{ connectionInfo.collation || '--' }}</span>
            </div>
          </template>
        </div>
      </div>

      <div v-else-if="selectedInfoType === 'group'" class="object-detail">
        <div class="info-content">
          <div class="info-item">
            <span class="info-label">{{ t('连接数量') }}</span>
            <span class="info-value">{{ selectedGroup?.connections?.length || 0 }}</span>
          </div>
        </div>
      </div>

      <div v-else-if="selectedInfoType === 'category'" class="object-detail">
        <div class="info-content">
          <div
            v-for="item in categoryList"
            :key="item"
            class="info-category-item"
            @click="handleCategoryItemClick(item)"
          >
            <AppIcon v-if="selectedCategory?.type === 'tables'" name="table" class="category-item-icon" />
            <AppIcon v-else-if="selectedCategory?.type === 'views'" name="eye" class="category-item-icon" />
            <AppIcon
              v-else-if="selectedCategory?.type === 'functions'"
              name="function"
              class="category-item-icon function-icon"
            />
            <AppIcon
              v-else-if="selectedCategory?.type === 'procedures'"
              name="procedure"
              class="category-item-icon procedure-icon"
            />
            <AppIcon
              v-else-if="selectedCategory?.type === 'triggers'"
              name="zap"
              class="category-item-icon trigger-icon"
            />
            <AppIcon
              v-else-if="selectedCategory?.type === 'events'"
              name="history"
              class="category-item-icon event-icon"
            />
            <span class="category-item-name">{{ item }}</span>
          </div>
        </div>
      </div>

      <div v-else-if="selectedInfoType === 'database'" class="object-tables">
        <div v-if="!selectedConnection?.active" class="object-loading">
          <p>{{ t('请先连接数据库') }}</p>
        </div>
        <div v-else-if="objectTableDetails.length === 0" class="object-loading">
          <p>{{ t('加载中...') }}</p>
        </div>
        <EmptyState
          v-else-if="filteredTableDetails.length === 0"
          size="xs"
          :title="objectSearchKeyword ? t('没有匹配的结果') : t('暂无表')"
        />
        <div v-else class="tables-list">
          <div class="tables-header">
            <span class="col-name">{{ t('名称') }}</span>
            <span class="col-rows">{{ t('记录数') }}</span>
            <span class="col-size">{{ t('数据长度') }}</span>
            <span class="col-engine">{{ t('引擎') }}</span>
            <span class="col-modified">{{ t('修改日期') }}</span>
            <span class="col-comment">{{ t('注释') }}</span>
          </div>
          <div class="tables-body">
            <div
              v-for="table in filteredTableDetails"
              :key="table.name"
              class="table-row"
              @click="selectTableObject(table.name)"
            >
              <span class="col-name">
                <AppIcon name="table" class="table-icon-small" />
                {{ table.name }}
              </span>
              <span class="col-rows">{{ table.rows }}</span>
              <span class="col-size">{{ formatSize(table.dataSize) }}</span>
              <span class="col-engine">{{ table.engine }}</span>
              <span class="col-modified">{{ formatDate(table.modified) }}</span>
              <span class="col-comment">{{ table.comment || '-' }}</span>
            </div>
          </div>
        </div>
      </div>
      <div v-else-if="selectedInfoType === 'table'" class="object-detail">
        <div v-if="!selectedConnection?.active" class="object-loading">
          <p>{{ t('请先连接数据库') }}</p>
        </div>
        <div v-else-if="tableStructure.length === 0" class="object-loading">
          <p>{{ t('加载中...') }}</p>
        </div>
        <div v-else class="structure-list">
          <div class="structure-header">
            <span class="col-field">{{ t('字段') }}</span>
            <span class="col-type">{{ t('类型') }}</span>
            <span class="col-null">{{ t('允许空') }}</span>
            <span class="col-key">{{ t('键') }}</span>
            <span class="col-default">{{ t('默认值') }}</span>
            <span class="col-extra">{{ t('额外') }}</span>
          </div>
          <div class="structure-body">
            <div v-for="field in filteredTableStructure" :key="field.name" class="structure-row">
              <span class="col-field">{{ field.name }}</span>
              <span class="col-type">{{ field.columnType || field.dataType }}</span>
              <span class="col-null">{{ field.nullable ? 'YES' : 'NO' }}</span>
              <span class="col-key">{{ field.columnKey || '-' }}</span>
              <span class="col-default">{{ field.defaultValue ?? '-' }}</span>
              <span class="col-extra">{{ field.extra || '-' }}</span>
            </div>
          </div>
        </div>
      </div>
      <div v-else-if="selectedObject?.type === 'view'" class="object-detail">
        <div class="view-definition">
          <div class="definition-header">
            <p class="definition-label">{{ t('视图定义:') }}</p>
            <AppButton size="sm" @click="openSelectedDefinitionInQuery">
              {{ t('在查询中打开') }}
            </AppButton>
          </div>
          <SqlHighlight class="definition-code" :code="viewDefinition" />
        </div>
      </div>
      <div v-else-if="selectedObject?.type === 'function'" class="object-detail">
        <div class="function-definition">
          <div class="definition-header">
            <p class="definition-label">{{ t('函数定义:') }}</p>
            <AppButton size="sm" @click="openSelectedDefinitionInQuery">
              {{ t('在查询中打开') }}
            </AppButton>
          </div>
          <SqlHighlight class="definition-code" :code="functionDefinition" />
        </div>
      </div>
      <div v-else-if="['procedure', 'trigger', 'event'].includes(selectedObject?.type)" class="object-detail">
        <div class="object-definition">
          <div class="definition-header">
            <p class="definition-label">{{ objectTypeLabel }}{{ t('定义:') }}</p>
            <AppButton size="sm" @click="openSelectedDefinitionInQuery">
              {{ t('在查询中打开') }}
            </AppButton>
          </div>
          <SqlHighlight class="definition-code" :code="objectDefinition" :placeholder="t('加载中...')" />
        </div>
      </div>
    </div>
    <div v-else class="object-empty">
      <EmptyState size="sm" :title="t('从左侧选择连接或对象查看详情')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { computed, inject } from 'vue'
import SqlHighlight from './SqlHighlight/SqlHighlight.vue'

import { AppIcon, AppButton, AppInput, EmptyState } from '@/components'
const databaseStore: any = inject('database')
const {
  activeTabId,
  connectionInfo,
  filteredTableDetails,
  filteredTableStructure,
  formatDate,
  formatSize,
  functionDefinition,
  getCategoryList,
  getInfoHeaderDesc,
  getInfoHeaderName,
  handleCategoryItemClick,
  objectDefinition,
  objectSearchKeyword,
  objectTableDetails,
  objectTypeLabel,
  openSelectedDefinitionInQuery,
  selectTableObject,
  selectedCategory,
  selectedConnection,
  selectedGroup,
  selectedInfoType,
  selectedObject,
  tableStructure,
  viewDefinition
} = databaseStore

const infoHeaderName = computed(() => getInfoHeaderName())
const infoHeaderDesc = computed(() => getInfoHeaderDesc())
const categoryList = computed(() => getCategoryList())

const OBJECT_ICONS: Record<string, string> = {
  database: 'database',
  table: 'table',
  view: 'eye',
  function: 'function',
  procedure: 'procedure',
  trigger: 'zap',
  event: 'history'
}

const panelIconName = computed(() => {
  const type = selectedInfoType.value
  if (type === 'connection') return 'layers'
  if (type === 'group') return 'folder-open'
  if (type === 'category') return 'table'
  if (type === 'database') return 'database'
  if (type === 'table') return 'table'
  return OBJECT_ICONS[selectedObject.value?.type] || 'database'
})

const panelIconClass = computed(() => {
  const type = selectedInfoType.value
  if (type === 'connection' || type === 'group' || type === 'category') return type
  return selectedObject.value?.type || ''
})
</script>
