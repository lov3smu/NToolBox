<template>
  <div
    v-if="createTableDialog.show"
    v-modal-shell="{ onClose: closeCreateTableDialog, closeOnOutside: false }"
    class="dialog-overlay"
  >
    <div class="dialog dialog-wide create-table-dialog">
      <div class="dialog-header">
        <h3>{{ t('新建表 ·') }} {{ createTableDialog.database }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="closeCreateTableDialog">
          <AppIcon name="close" />
        </AppButton>
      </div>
      <div class="dialog-content create-table-body">
        <div class="create-table-meta">
          <div class="form-group">
            <label>{{ t('表名') }}</label>
            <AppInput v-model="form.tableName" type="text" maxlength="64" :placeholder="t('例如 user_profile')" />
          </div>
          <div class="form-group">
            <label>{{ t('字符集') }}</label>
            <AppSelect v-model="form.charset" block :options="charsets" />
          </div>
        </div>
        <div class="form-group">
          <label>{{ t('表注释') }}</label>
          <AppInput v-model="form.comment" type="text" maxlength="120" :placeholder="t('可选')" />
        </div>

        <div class="create-table-section">
          <div class="create-table-section-head">
            <span class="create-table-section-title">{{ t('字段') }}</span>
            <AppButton size="sm" @click="addColumn">{{ t('+ 添加字段') }}</AppButton>
          </div>
          <div class="create-column-grid create-column-head">
            <span>{{ t('字段名') }}</span>
            <span>{{ t('类型') }}</span>
            <span :title="t('非空')">{{ t('非空') }}</span>
            <span :title="t('主键')">{{ t('主键') }}</span>
            <span :title="t('自增')">{{ t('自增') }}</span>
            <span>{{ t('默认值') }}</span>
            <span>{{ t('注释') }}</span>
            <span />
          </div>
          <div v-for="(column, index) in form.columns" :key="index" class="create-column-grid">
            <AppInput v-model="column.name" type="text" :placeholder="t('字段名')" />
            <AppInput v-model="column.type" type="text" list="create-table-types" placeholder="INT" />
            <label class="create-column-check">
              <AppCheckbox v-model="column.nullable" :disabled="column.primaryKey" />
            </label>
            <label class="create-column-check">
              <AppCheckbox v-model="column.primaryKey" @change="onPrimaryKeyChange(column)" />
            </label>
            <label class="create-column-check">
              <AppCheckbox v-model="column.autoIncrement" @change="onAutoIncrementChange(column)" />
            </label>
            <AppInput v-model="column.defaultValue" type="text" :placeholder="t('无')" />
            <AppInput v-model="column.comment" type="text" :placeholder="t('可选')" />
            <AppButton icon size="sm" :title="t('删除字段')" @click="removeColumn(index)">
              <AppIcon name="close" />
            </AppButton>
          </div>
          <datalist id="create-table-types">
            <option v-for="type in columnTypes" :key="type" :value="type" />
          </datalist>
        </div>

        <div class="create-table-section">
          <div class="create-table-section-head">
            <span class="create-table-section-title">{{ t('索引') }}</span>
            <AppButton size="sm" @click="addIndex">{{ t('+ 添加索引') }}</AppButton>
          </div>
          <div v-if="!form.indexes.length" class="create-table-empty">{{ t('可选，主键无需重复添加') }}</div>
          <div v-for="(index, indexPosition) in form.indexes" :key="indexPosition" class="create-index-row">
            <AppInput v-model="index.name" type="text" :placeholder="t('索引名（留空自动生成）')" />
            <AppInput v-model="index.columns" type="text" :placeholder="t('字段，逗号分隔')" />
            <label class="create-column-check create-index-unique">
              <AppCheckbox v-model="index.unique" />
              <span>{{ t('唯一') }}</span>
            </label>
            <AppButton icon size="sm" :title="t('删除索引')" @click="form.indexes.splice(indexPosition, 1)">
              <AppIcon name="close" />
            </AppButton>
          </div>
        </div>

        <p v-if="error" class="create-table-error">{{ error }}</p>
      </div>
      <div class="dialog-footer">
        <AppButton :disabled="creating" @click="closeCreateTableDialog">{{ t('取消') }}</AppButton>
        <AppButton variant="primary" :disabled="creating" @click="submit">
          {{ creating ? t('创建中...') : t('创建表') }}
        </AppButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import {
  MYSQL_COLUMN_TYPES,
  TABLE_CHARSETS,
  applyAutoIncrementRule,
  applyPrimaryKeyRule,
  buildCreateTablePayload,
  createCreateTableColumn,
  createCreateTableForm,
  formatTableDesignError,
  validateCreateTablePayload
} from '@shared/databaseTableDesign'
import { inject, ref, watch } from 'vue'

import { AppIcon, AppButton, AppInput, AppSelect, AppCheckbox } from '@/components'
const databaseStore: any = inject('database')
const { closeCreateTableDialog, createTableDialog, submitCreateTable } = databaseStore

const charsets = TABLE_CHARSETS
const columnTypes = MYSQL_COLUMN_TYPES

const form = ref(createCreateTableForm())
const error = ref('')
const creating = ref(false)

watch(
  () => createTableDialog.value.show,
  (show) => {
    if (show) {
      form.value = createCreateTableForm()
      error.value = ''
      creating.value = false
    }
  }
)

function addColumn() {
  form.value.columns.push(createCreateTableColumn())
}

function removeColumn(index) {
  form.value.columns.splice(index, 1)
}

function onPrimaryKeyChange(column) {
  applyPrimaryKeyRule(column)
}

function onAutoIncrementChange(column) {
  applyAutoIncrementRule(column, 'mysql')
}

function addIndex() {
  form.value.indexes.push({ name: '', columns: '', unique: false })
}

async function submit() {
  error.value = ''
  const payload = buildCreateTablePayload(form.value)
  try {
    validateCreateTablePayload(payload)
  } catch (validationError) {
    error.value = formatTableDesignError(validationError, t)
    return
  }

  creating.value = true
  try {
    const result = await submitCreateTable(payload)
    if (!result.success) error.value = result.error || t('创建表失败')
  } finally {
    creating.value = false
  }
}
</script>
