<template>
  <div v-if="activeTabId === 'object'" class="object-panel">
    <div v-if="selectedObject" class="object-content">
      <div class="object-header">
        <div class="object-title">
          <svg
            class="object-type-icon"
            :class="selectedObject.type"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <template v-if="selectedObject.type === 'database'">
              <ellipse cx="12" cy="5" rx="9" ry="3" />
              <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
              <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
            </template>
            <template v-else-if="selectedObject.type === 'table'">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="3" y1="9" x2="21" y2="9" />
              <line x1="9" y1="21" x2="9" y2="9" />
            </template>
            <template v-else-if="selectedObject.type === 'view'">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </template>
            <template v-else-if="selectedObject.type === 'function'">
              <path
                d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"
              />
            </template>
            <template v-else-if="selectedObject.type === 'procedure'">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <polygon points="10 9 15 12 10 15" />
            </template>
            <template v-else-if="selectedObject.type === 'trigger'">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </template>
            <template v-else-if="selectedObject.type === 'event'">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </template>
          </svg>
          <span>{{ selectedObject.name }}</span>
          <span class="object-type-label">{{ objectTypeLabel }}</span>
        </div>
        <div class="object-search">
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
      <div v-if="selectedObject.type === 'database'" class="object-tables">
        <div v-if="objectTableDetails.length === 0" class="object-loading">
          <p>{{ t('加载中...') }}</p>
        </div>
        <div v-else-if="filteredTableDetails.length === 0" class="object-empty-list">
          <p>{{ objectSearchKeyword ? t('没有匹配的结果') : t('暂无表') }}</p>
        </div>
        <div v-else class="tables-list">
          <div class="tables-header">
            <span class="col-name">{{ t('名称') }}</span>
            <span class="col-rows">{{ t('行数') }}</span>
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
      <div v-else-if="selectedObject.type === 'table'" class="object-detail">
        <div v-if="tableStructure.length === 0" class="object-loading">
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
      <div v-else-if="selectedObject.type === 'view'" class="object-detail">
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
      <div v-else-if="selectedObject.type === 'function'" class="object-detail">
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
      <div v-else-if="['procedure', 'trigger', 'event'].includes(selectedObject.type)" class="object-detail">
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

<script setup>
import { t } from '@/i18n'
import { inject } from 'vue'
import SqlHighlight from '@/components/SqlHighlight.vue'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
import EmptyState from '@/components/EmptyState.vue'
const databaseStore = inject('database')
const {
  activeTabId,
  filteredTableDetails,
  filteredTableStructure,
  formatDate,
  formatSize,
  functionDefinition,
  objectDefinition,
  objectSearchKeyword,
  objectTableDetails,
  objectTypeLabel,
  openSelectedDefinitionInQuery,
  selectTableObject,
  selectedObject,
  tableStructure,
  viewDefinition
} = databaseStore
</script>
