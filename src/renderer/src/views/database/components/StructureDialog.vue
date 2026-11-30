<template>
  <div
    v-if="structureDialog.show"
    v-modal-shell="{ onClose: closeStructureDialog, closeOnOutside: false }"
    class="dialog-overlay"
  >
    <div class="dialog dialog-wide">
      <div class="dialog-header">
        <h3>{{ t('表结构 ·') }} {{ structureDialog.tab?.tableName }}</h3>
        <div class="structure-header-actions">
          <AppButton v-if="structureEditable" size="sm" @click="renameTable">
            {{ t('重命名表') }}
          </AppButton>
          <AppButton icon size="sm" :title="t('关闭')" @click="closeStructureDialog">
            <AppIcon name="close" />
          </AppButton>
        </div>
      </div>
      <div class="dialog-tabs">
        <div
          v-for="section in sections"
          :key="section.key"
          :class="['dialog-tab', { active: structureDialog.section === section.key }]"
          @click="structureDialog.section = section.key"
        >
          {{ section.label }}
        </div>
      </div>
      <div class="dialog-content structure-content">
        <div v-if="structureDialog.loading" class="structure-loading">{{ t('加载中...') }}</div>
        <template v-else-if="structureDialog.meta">
          <template v-if="structureDialog.section === 'columns'">
            <div class="structure-scroll">
              <table class="result-table structure-table">
                <thead>
                  <tr>
                    <th>{{ t('字段') }}</th>
                    <th>{{ t('类型') }}</th>
                    <th>{{ t('允许空') }}</th>
                    <th>{{ t('键') }}</th>
                    <th>{{ t('默认值') }}</th>
                    <th>{{ t('额外') }}</th>
                    <th>{{ t('注释') }}</th>
                    <th>{{ t('操作') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="column in structureDialog.meta.columns" :key="column.name">
                    <td>{{ column.name }}</td>
                    <td>{{ column.columnType || column.dataType }}</td>
                    <td>{{ column.nullable ? 'YES' : 'NO' }}</td>
                    <td>{{ column.columnKey || '-' }}</td>
                    <td>{{ column.defaultValue ?? '-' }}</td>
                    <td>{{ column.extra || '-' }}</td>
                    <td>{{ column.comment || '-' }}</td>
                    <td class="structure-actions">
                      <template v-if="structureEditable">
                        <AppButton size="xs" @click="startEditColumn(column)">
                          {{ t('修改') }}
                        </AppButton>
                        <AppButton size="xs" class="danger" @click="dropColumn(column)">
                          {{ t('删除') }}
                        </AppButton>
                      </template>
                      <span v-else class="structure-muted">-</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div v-if="structureEditable && editingColumn" class="structure-form">
              <div class="structure-form-title">{{ t('修改字段') }} {{ editingColumn.name }}</div>
              <div class="structure-form-grid">
                <label class="structure-field">
                  <span>{{ t('类型') }}</span>
                  <AppInput v-model="editingColumn.type" :placeholder="t('如 VARCHAR(255)')" />
                </label>
                <label class="structure-field">
                  <span>{{ t('默认值') }}</span>
                  <AppInput v-model="editingColumn.defaultValue" :placeholder="t('留空表示不设置')" />
                </label>
                <label class="structure-field">
                  <span>{{ t('注释') }}</span>
                  <AppInput v-model="editingColumn.comment" />
                </label>
                <div class="structure-checkboxes">
                  <label class="checkbox-label-inline">
                    <AppCheckbox v-model="editingColumn.nullable" />
                    <span>{{ t('允许空') }}</span>
                  </label>
                  <label class="checkbox-label-inline">
                    <AppCheckbox v-model="editingColumn.autoIncrement" />
                    <span>{{ t('自增') }}</span>
                  </label>
                </div>
              </div>
              <div class="structure-form-actions">
                <AppButton size="sm" @click="editingColumn = null">{{ t('取消') }}</AppButton>
                <AppButton variant="primary" size="sm" @click="submitEditColumn">{{ t('保存修改') }}</AppButton>
              </div>
            </div>

            <div v-else-if="structureEditable" class="structure-form">
              <div class="structure-form-title">{{ t('新增字段') }}</div>
              <div class="structure-form-grid">
                <label class="structure-field">
                  <span>{{ t('字段名') }}</span>
                  <AppInput v-model="newColumn.name" :placeholder="t('字段名')" />
                </label>
                <label class="structure-field">
                  <span>{{ t('类型') }}</span>
                  <AppInput v-model="newColumn.type" :placeholder="t('如 INT / VARCHAR(255)')" />
                </label>
                <label class="structure-field">
                  <span>{{ t('默认值') }}</span>
                  <AppInput v-model="newColumn.defaultValue" :placeholder="t('留空表示不设置')" />
                </label>
                <label class="structure-field">
                  <span>{{ t('注释') }}</span>
                  <AppInput v-model="newColumn.comment" />
                </label>
                <label class="structure-field">
                  <span>{{ t('位于字段之后') }}</span>
                  <AppSelect
                    v-model="newColumn.after"
                    block
                    size="sm"
                    :options="[
                      { value: '', label: t('末尾') },
                      ...structureDialog.meta.columns.map((column) => column.name)
                    ]"
                  />
                </label>
                <div class="structure-checkboxes">
                  <label class="checkbox-label-inline">
                    <AppCheckbox v-model="newColumn.nullable" />
                    <span>{{ t('允许空') }}</span>
                  </label>
                  <label class="checkbox-label-inline">
                    <AppCheckbox v-model="newColumn.autoIncrement" />
                    <span>{{ t('自增') }}</span>
                  </label>
                </div>
              </div>
              <div class="structure-form-actions">
                <AppButton variant="primary" size="sm" @click="submitAddColumn">{{ t('添加字段') }}</AppButton>
              </div>
            </div>
          </template>

          <template v-else-if="structureDialog.section === 'indexes'">
            <div class="structure-scroll">
              <table class="result-table structure-table">
                <thead>
                  <tr>
                    <th>{{ t('索引名') }}</th>
                    <th>{{ t('类型') }}</th>
                    <th>{{ t('唯一') }}</th>
                    <th>{{ t('字段') }}</th>
                    <th>{{ t('基数') }}</th>
                    <th>{{ t('操作') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="index in structureDialog.meta.indexes" :key="index.name">
                    <td>{{ index.name }}</td>
                    <td>{{ index.primary ? 'PRIMARY' : index.type }}</td>
                    <td>{{ index.unique ? 'YES' : 'NO' }}</td>
                    <td>{{ index.columns.join(', ') }}</td>
                    <td>{{ index.cardinality ?? '-' }}</td>
                    <td class="structure-actions">
                      <AppButton
                        v-if="structureEditable && !index.primary"
                        size="xs"
                        class="danger"
                        @click="dropIndex(index)"
                      >
                        {{ t('删除') }}
                      </AppButton>
                      <span v-else class="structure-muted">-</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-if="structureEditable" class="structure-form">
              <div class="structure-form-title">{{ t('新增索引') }}</div>
              <div class="structure-form-grid">
                <label class="structure-field">
                  <span>{{ t('索引名') }}</span>
                  <AppInput v-model="newIndex.name" :placeholder="t('留空自动生成')" />
                </label>
                <div class="structure-checkboxes">
                  <label class="checkbox-label-inline">
                    <AppCheckbox v-model="newIndex.unique" />
                    <span>{{ t('唯一索引') }}</span>
                  </label>
                </div>
              </div>
              <div class="structure-column-picker">
                <label v-for="column in structureDialog.meta.columns" :key="column.name" class="checkbox-label-inline">
                  <AppCheckbox
                    :model-value="newIndex.columns.includes(column.name)"
                    @update:model-value="toggleIndexColumn(column.name)"
                  />
                  <span>{{ column.name }}</span>
                </label>
              </div>
              <div class="structure-form-actions">
                <AppButton
                  variant="primary"
                  size="sm"
                  :disabled="newIndex.columns.length === 0"
                  @click="submitAddIndex"
                >
                  {{ t('添加索引') }}
                </AppButton>
              </div>
            </div>
          </template>

          <template v-else-if="structureDialog.section === 'foreignKeys'">
            <div class="structure-scroll">
              <table class="result-table structure-table">
                <thead>
                  <tr>
                    <th>{{ t('约束名') }}</th>
                    <th>{{ t('字段') }}</th>
                    <th>{{ t('引用表') }}</th>
                    <th>{{ t('引用字段') }}</th>
                    <th>{{ t('更新规则') }}</th>
                    <th>{{ t('删除规则') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="foreignKey in structureDialog.meta.foreignKeys" :key="foreignKey.name">
                    <td>{{ foreignKey.name }}</td>
                    <td>{{ foreignKey.columns.map((item) => item.column).join(', ') }}</td>
                    <td>{{ foreignKey.refTable }}</td>
                    <td>{{ foreignKey.columns.map((item) => item.refColumn).join(', ') }}</td>
                    <td>{{ foreignKey.updateRule || '-' }}</td>
                    <td>{{ foreignKey.deleteRule || '-' }}</td>
                  </tr>
                  <tr v-if="structureDialog.meta.foreignKeys.length === 0">
                    <td colspan="6" class="structure-muted">{{ t('没有外键') }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <template v-else-if="structureDialog.section === 'triggers'">
            <div class="structure-scroll">
              <table class="result-table structure-table">
                <thead>
                  <tr>
                    <th>{{ t('触发器') }}</th>
                    <th>{{ t('时机') }}</th>
                    <th>{{ t('事件') }}</th>
                    <th>{{ t('语句') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="trigger in structureDialog.meta.triggers" :key="trigger.name">
                    <td>{{ trigger.name }}</td>
                    <td>{{ trigger.timing }}</td>
                    <td>{{ trigger.event }}</td>
                    <td class="structure-statement" :title="trigger.statement">{{ trigger.statement }}</td>
                  </tr>
                  <tr v-if="structureDialog.meta.triggers.length === 0">
                    <td colspan="4" class="structure-muted">{{ t('没有触发器') }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <template v-else>
            <div class="structure-ddl-actions">
              <AppButton size="sm" @click="copySql(structureDialog.meta.ddl)">
                {{ t('复制 DDL') }}
              </AppButton>
            </div>
            <SqlHighlight class="sql-preview-block" :code="structureDialog.meta.ddl" :placeholder="t('无法获取 DDL')" />
          </template>
        </template>
      </div>
      <div class="dialog-footer">
        <div class="dialog-footer-left">
          <AppButton @click="refreshMeta">{{ t('刷新') }}</AppButton>
        </div>
        <AppButton variant="primary" @click="closeStructureDialog">{{ t('关闭') }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { t } from '@/i18n'
import { getEngineCapabilities } from '@shared/databaseEngines'
import { computed, inject, ref, watch } from 'vue'
import SqlHighlight from '@/components/SqlHighlight.vue'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppCheckbox from '@/components/AppCheckbox.vue'
const databaseStore = inject('database')
const {
  applyStructureChanges,
  closeStructureDialog,
  connections,
  copySql,
  loadStructureMeta,
  showConfirm,
  showMessage,
  showPrompt,
  structureDialog
} = databaseStore

const structureEditable = computed(() => {
  const tab = structureDialog.value.tab
  const engine = connections.value?.find((conn) => conn.name === tab?.connectionName)?.engine
  return (
    Boolean(structureDialog.value.meta) &&
    !structureDialog.value.meta.isView &&
    getEngineCapabilities(engine).tableDesigner
  )
})

const sections = [
  { key: 'columns', label: t('字段') },
  { key: 'indexes', label: t('索引') },
  { key: 'foreignKeys', label: t('外键') },
  { key: 'triggers', label: t('触发器') },
  { key: 'ddl', label: 'DDL' }
]

function defaultColumn() {
  return {
    name: '',
    type: 'VARCHAR(255)',
    nullable: true,
    autoIncrement: false,
    defaultValue: '',
    comment: '',
    after: ''
  }
}

const newColumn = ref(defaultColumn())
const editingColumn = ref(null)
const newIndex = ref({ name: '', unique: false, columns: [] })

watch(
  () => structureDialog.value.show,
  (show) => {
    if (!show) return
    newColumn.value = defaultColumn()
    editingColumn.value = null
    newIndex.value = { name: '', unique: false, columns: [] }
    structureDialog.value.section = 'columns'
  }
)

function buildColumnPayload(column) {
  const payload = {
    name: column.name,
    type: column.type,
    nullable: Boolean(column.nullable),
    autoIncrement: Boolean(column.autoIncrement)
  }
  if (column.defaultValue !== '') payload.defaultValue = column.defaultValue
  if (column.comment) payload.comment = column.comment
  if (column.after) payload.after = column.after
  return payload
}

function startEditColumn(column) {
  editingColumn.value = {
    name: column.name,
    type: column.columnType || column.dataType,
    nullable: Boolean(column.nullable),
    autoIncrement: /auto_increment/i.test(String(column.extra || '')),
    defaultValue: column.defaultValue === null || column.defaultValue === undefined ? '' : column.defaultValue,
    comment: column.comment || ''
  }
}

async function submitAddColumn() {
  const tab = structureDialog.value.tab
  if (!newColumn.value.name.trim()) {
    await showMessage(t('请输入字段名'), 'warning')
    return
  }
  if (!newColumn.value.type.trim()) {
    await showMessage(t('请输入字段类型'), 'warning')
    return
  }
  const ok = await applyStructureChanges(tab, { addColumns: [buildColumnPayload(newColumn.value)] })
  if (ok) newColumn.value = defaultColumn()
}

async function submitEditColumn() {
  const tab = structureDialog.value.tab
  const ok = await applyStructureChanges(tab, { modifyColumns: [buildColumnPayload(editingColumn.value)] })
  if (ok) editingColumn.value = null
}

async function dropColumn(column) {
  const confirmed = await showConfirm(t('确定删除字段 "{p0}" 吗？此操作可能丢失数据。', { p0: column.name }))
  if (!confirmed) return
  await applyStructureChanges(structureDialog.value.tab, { dropColumns: [column.name] })
}

function toggleIndexColumn(name) {
  const columns = newIndex.value.columns
  const index = columns.indexOf(name)
  if (index === -1) {
    columns.push(name)
  } else {
    columns.splice(index, 1)
  }
}

async function submitAddIndex() {
  if (newIndex.value.columns.length === 0) return
  const ok = await applyStructureChanges(structureDialog.value.tab, {
    addIndexes: [
      {
        name: newIndex.value.name.trim(),
        unique: newIndex.value.unique,
        columns: [...newIndex.value.columns]
      }
    ]
  })
  if (ok) newIndex.value = { name: '', unique: false, columns: [] }
}

async function dropIndex(index) {
  const confirmed = await showConfirm(t('确定删除索引 "{p0}" 吗？', { p0: index.name }))
  if (!confirmed) return
  await applyStructureChanges(structureDialog.value.tab, { dropIndexes: [index.name] })
}

async function renameTable() {
  const tab = structureDialog.value.tab
  if (!tab) return
  const name = await showPrompt('请输入新的表名：', tab.tableName)
  if (!name || name === tab.tableName) return
  await applyStructureChanges(tab, { renameTable: name })
}

function refreshMeta() {
  if (structureDialog.value.tab) {
    loadStructureMeta(structureDialog.value.tab)
  }
}
</script>
