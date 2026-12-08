<template>
  <div
    v-if="tableDesignerDialog.show"
    v-modal-shell="{ onClose: closeTableDesigner, closeOnOutside: false }"
    class="dialog-overlay"
  >
    <div class="dialog dialog-wide table-designer-dialog">
      <div class="dialog-header">
        <h3>
          {{ t('表设计器 ·') }}
          <span class="table-designer-title-ref"
            >{{ tableDesignerDialog.tab?.database }}.{{ tableDesignerDialog.tab?.tableName }}</span
          >
        </h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="closeTableDesigner">
          <AppIcon name="close" />
        </AppButton>
      </div>
      <div class="dialog-content create-table-body" @input="invalidatePreview" @change="invalidatePreview">
        <div v-if="tableDesignerDialog.loading" class="structure-loading">{{ t('正在读取表结构…') }}</div>
        <template v-else-if="draft">
          <div class="create-table-meta">
            <div class="form-group">
              <label>{{ t('表注释') }}</label>
              <AppInput v-model="draft.comment" type="text" maxlength="120" />
            </div>
            <div v-if="!isPostgres" class="form-group">
              <label>{{ t('默认字符集') }}</label>
              <AppSelect v-model="draft.charset" block :options="charsets" />
            </div>
          </div>

          <div class="create-table-section">
            <div class="create-table-section-head">
              <span class="create-table-section-title">{{ t('字段') }}</span>
              <div class="table-designer-section-actions">
                <span class="table-designer-hint">{{
                  t('重命名主键字段时主键会自动跟随；新字段不支持直接设为主键')
                }}</span>
                <AppButton size="sm" @click="addColumn">{{ t('+ 添加字段') }}</AppButton>
              </div>
            </div>
            <div class="create-column-grid create-column-head">
              <span>{{ t('字段名') }}</span>
              <span>{{ t('类型') }}</span>
              <span :title="t('非空')">{{ t('非空') }}</span>
              <span :title="t('主键')">{{ t('主键') }}</span>
              <span :title="t('自增')">{{ t('自增') }}</span>
              <span>{{ t('默认值') }}</span>
              <span>{{ t('注释') }}</span>
              <span :title="t('删除')">{{ t('删除') }}</span>
            </div>
            <div
              v-for="(column, index) in draft.columns"
              :key="index"
              :class="['create-column-grid', { 'table-designer-row-deleted': column.deleted }]"
            >
              <AppInput v-model="column.name" type="text" :placeholder="t('字段名')" />
              <AppInput v-model="column.type" type="text" list="table-designer-types" placeholder="INT" />
              <label class="create-column-check">
                <AppCheckbox v-model="column.nullable" :disabled="column.primaryKey || column.autoIncrement" />
              </label>
              <label class="create-column-check">
                <AppCheckbox
                  v-model="column.primaryKey"
                  :disabled="!column.existed || column.deleted"
                  :title="column.existed ? '' : t('新字段不能直接设为主键')"
                  @change="onPrimaryKeyChange(column)"
                />
              </label>
              <label
                class="create-column-check"
                :title="isPostgres ? t('PostgreSQL 请使用 SERIAL 或 IDENTITY 维护自增') : ''"
              >
                <AppCheckbox
                  v-model="column.autoIncrement"
                  :disabled="isPostgres"
                  @change="onAutoIncrementChange(column)"
                />
              </label>
              <AppInput v-model="column.defaultValue" type="text" :placeholder="t('无')" />
              <AppInput v-model="column.comment" type="text" :placeholder="t('可选')" />
              <label class="create-column-check" :title="t('删除字段')">
                <AppCheckbox v-model="column.deleted" />
              </label>
            </div>
            <datalist id="table-designer-types">
              <option v-for="type in columnTypes" :key="type" :value="type" />
            </datalist>
          </div>

          <div class="create-table-section">
            <div class="create-table-section-head">
              <span class="create-table-section-title">{{ t('索引') }}</span>
              <AppButton size="sm" @click="addIndex">{{ t('+ 添加索引') }}</AppButton>
            </div>
            <div v-if="!draft.indexes.length" class="create-table-empty">{{ t('主键无需在此维护') }}</div>
            <div class="create-index-row create-column-head">
              <span>{{ t('索引名') }}</span>
              <span>{{ t('字段（逗号分隔）') }}</span>
              <span>{{ t('唯一') }}</span>
              <span />
            </div>
            <div
              v-for="(indexItem, index) in draft.indexes"
              :key="index"
              :class="['create-index-row', { 'table-designer-row-deleted': indexItem.deleted }]"
            >
              <AppInput v-model="indexItem.name" type="text" :placeholder="t('留空自动生成')" />
              <AppInput v-model="indexItem.columns" type="text" :placeholder="t('字段，逗号分隔')" />
              <label class="create-column-check create-index-unique">
                <AppCheckbox v-model="indexItem.unique" />
                <span>{{ t('唯一') }}</span>
              </label>
              <label class="create-column-check" :title="t('删除索引')">
                <AppCheckbox v-model="indexItem.deleted" />
              </label>
            </div>
          </div>

          <div class="create-table-section">
            <div class="create-table-section-head">
              <span class="create-table-section-title">{{ t('外键') }}</span>
              <div class="table-designer-section-actions">
                <span class="table-designer-hint">{{ t('已创建的外键可删除，新外键仅支持单字段引用') }}</span>
                <AppButton size="sm" @click="addForeignKey">{{ t('+ 添加外键') }}</AppButton>
              </div>
            </div>
            <div v-if="!draft.foreignKeys.length" class="create-table-empty">{{ t('没有外键') }}</div>
            <div v-for="foreignKey in draft.foreignKeys" :key="foreignKey.name" class="table-designer-fk-existing">
              <span class="table-designer-fk-name">{{ foreignKey.name }}</span>
              <span class="table-designer-fk-detail">
                ({{ foreignKey.columns }}) → {{ foreignKey.refTable }}({{ foreignKey.refColumns }})
              </span>
              <span class="table-designer-fk-detail"
                >{{ foreignKey.deleteRule || '-' }} / {{ foreignKey.updateRule || '-' }}</span
              >
              <label class="create-column-check" :title="t('删除外键')">
                <AppCheckbox v-model="foreignKey.drop" />
              </label>
            </div>
            <div
              v-for="(foreignKey, index) in draft.newForeignKeys"
              :key="`new-fk-${index}`"
              class="table-designer-fk-row"
            >
              <AppInput v-model="foreignKey.name" type="text" :placeholder="t('约束名（可留空）')" />
              <AppSelect
                v-model="foreignKey.column"
                block
                :options="[{ value: '', label: t('本表字段') }, ...activeColumnNames]"
              />
              <AppInput v-model="foreignKey.refTable" type="text" :placeholder="t('引用表 / 库.表')" />
              <AppInput v-model="foreignKey.refColumns" type="text" :placeholder="t('引用字段')" />
              <AppSelect v-model="foreignKey.onDelete" block :options="fkRules" />
              <AppSelect v-model="foreignKey.onUpdate" block :options="fkRules" />
              <AppButton icon size="sm" :title="t('移除')" @click="draft.newForeignKeys.splice(index, 1)">
                <AppIcon name="close" />
              </AppButton>
            </div>
          </div>

          <p v-if="tableDesignerDialog.error" class="create-table-error">{{ tableDesignerDialog.error }}</p>

          <div v-if="tableDesignerDialog.sql" class="table-designer-preview">
            <div class="table-designer-preview-head">
              <span class="create-table-section-title">{{ t('变更 SQL 预览') }}</span>
              <AppButton size="xs" @click="copyPreviewSql">{{ t('复制 SQL') }}</AppButton>
            </div>
            <SqlHighlight class="sql-preview-block" :code="tableDesignerDialog.sql" />
          </div>
        </template>
      </div>
      <div class="dialog-footer">
        <AppButton :disabled="tableDesignerDialog.applying" @click="closeTableDesigner">
          {{ t('关闭') }}
        </AppButton>
        <AppButton
          :disabled="tableDesignerDialog.loading || tableDesignerDialog.previewing || tableDesignerDialog.applying"
          @click="handlePreview"
        >
          {{ tableDesignerDialog.previewing ? t('生成中...') : t('预览 SQL') }}
        </AppButton>
        <AppButton
          variant="primary"
          :disabled="!tableDesignerDialog.sql || tableDesignerDialog.applying || tableDesignerDialog.previewing"
          @click="handleApply"
        >
          {{ tableDesignerDialog.applying ? t('执行中...') : t('执行变更') }}
        </AppButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import {
  FK_ACTION_OPTIONS,
  TABLE_CHARSETS,
  applyAutoIncrementRule,
  applyPrimaryKeyRule,
  buildTableDesignOperations,
  columnTypeOptions,
  createDesignColumn,
  createDesignForeignKey,
  createDesignIndex,
  createTableDesignDraft,
  designColumnNames,
  formatTableDesignError
} from '@shared/databaseTableDesign'
import { computed, inject, ref, watch } from 'vue'
import SqlHighlight from '@/components/business/SqlHighlight/SqlHighlight.vue'

import { AppIcon, AppButton, AppInput, AppSelect, AppCheckbox } from '@/components'
const databaseStore: any = inject('database')
const {
  applyTableDesigner,
  closeTableDesigner,
  copySql,
  previewTableDesigner,
  showConfirm,
  showMessage,
  tableDesignerDialog
} = databaseStore

const charsets = TABLE_CHARSETS
const fkRules = FK_ACTION_OPTIONS

const draft = ref(null)

const engine = computed(() => tableDesignerDialog.value.engine || 'mysql')
const isPostgres = computed(() => engine.value === 'postgres')
const columnTypes = computed(() => columnTypeOptions(engine.value))

const activeColumnNames = computed(() => designColumnNames(draft.value))

watch(
  () => tableDesignerDialog.value.meta,
  (meta) => {
    if (meta) initDraft(meta)
  }
)

function initDraft(meta) {
  draft.value = createTableDesignDraft(meta, engine.value)
  tableDesignerDialog.value.sql = ''
  tableDesignerDialog.value.error = ''
}

function invalidatePreview() {
  tableDesignerDialog.value.sql = ''
}

function addColumn() {
  draft.value.columns.push(createDesignColumn(engine.value))
}

function addIndex() {
  draft.value.indexes.push(createDesignIndex())
}

function addForeignKey() {
  draft.value.newForeignKeys.push(createDesignForeignKey())
}

function onPrimaryKeyChange(column) {
  applyPrimaryKeyRule(column)
}

function onAutoIncrementChange(column) {
  applyAutoIncrementRule(column, engine.value)
}

function buildOperations() {
  return buildTableDesignOperations({
    draft: draft.value,
    meta: tableDesignerDialog.value.meta,
    engine: engine.value,
    database: tableDesignerDialog.value.tab?.database || ''
  })
}

async function prepareOperations() {
  tableDesignerDialog.value.error = ''
  try {
    return buildOperations()
  } catch (error) {
    const message = formatTableDesignError(error, t)
    tableDesignerDialog.value.error = message
    await showMessage(message, 'warning')
    return null
  }
}

async function handlePreview() {
  const operations = await prepareOperations()
  if (!operations) return
  await previewTableDesigner(tableDesignerDialog.value.tab, operations)
}

async function handleApply() {
  const operations = await prepareOperations()
  if (!operations) return
  const confirmed = await showConfirm(t('将执行上述结构变更语句，确定继续吗？'))
  if (!confirmed) return
  await applyTableDesigner(tableDesignerDialog.value.tab, operations)
}

function copyPreviewSql() {
  copySql(tableDesignerDialog.value.sql)
}
</script>
