<template>
  <div
    v-if="backupDialog.show"
    v-modal-shell="{ onClose: closeBackupDialog, closeOnOutside: false }"
    class="dialog-overlay"
  >
    <div class="dialog dialog-wide">
      <div class="dialog-header">
        <h3>{{ t('定时备份与导出') }}</h3>
        <div class="health-toolbar">
          <AppButton size="sm" :disabled="backupDialog.loading" @click="loadBackupTasks()">
            {{ backupDialog.loading ? t('加载中...') : t('刷新') }}
          </AppButton>
          <AppButton icon size="sm" :title="t('关闭')" @click="closeBackupDialog">
            <AppIcon name="close" />
          </AppButton>
        </div>
      </div>
      <div class="dialog-content">
        <div v-if="backupDialog.error" class="health-error">{{ backupDialog.error }}</div>
        <div class="backup-layout">
          <section class="backup-task-pane">
            <div class="backup-pane-title">
              {{ t('任务') }}
              <span class="health-count">{{ backupDialog.tasks.length }}</span>
              <AppButton size="sm" @click="resetBackupForm()">{{ t('新建') }}</AppButton>
            </div>
            <div v-if="!backupDialog.tasks.length" class="backup-empty">
              {{ backupDialog.loading ? t('正在加载任务...') : t('暂无定时备份任务，右侧可创建第一个任务') }}
            </div>
            <div
              v-for="task in backupDialog.tasks"
              :key="task.id"
              class="backup-task"
              :class="{ active: backupDialog.form.id === task.id }"
            >
              <div class="backup-task-head">
                <span class="backup-task-name" :title="task.name">{{ task.name }}</span>
                <span :class="['backup-chip', task.enabled ? 'ok' : 'muted']">{{
                  task.enabled ? t('启用') : t('停用')
                }}</span>
              </div>
              <div class="backup-task-meta">
                {{ task.connection }} / {{ task.database }}{{ task.table ? '.' + task.table : '' }} ·
                {{ formatLabel(task.format) }}
              </div>
              <div class="backup-task-meta">
                {{ backupTaskScheduleText(task) }} {{ t('· 下次') }} {{ backupTaskNextText(task) || '—' }}
              </div>
              <div class="backup-task-status">
                <span v-if="!task.lastStatus" class="backup-chip muted">{{ t('未运行') }}</span>
                <span v-else :class="['backup-chip', task.lastStatus === 'success' ? 'ok' : 'warn']">
                  {{ task.lastStatus === 'success' ? t('上次成功') : t('上次失败') }}
                </span>
                <span v-if="task.lastRunAt">{{ formatTime(task.lastRunAt) }}</span>
                <span v-if="task.lastFile" class="backup-task-name" :title="task.lastFile">
                  → {{ baseName(task.lastFile) }}
                </span>
              </div>
              <div v-if="task.lastError" class="backup-task-meta">{{ task.lastError }}</div>
              <div class="backup-task-actions">
                <AppButton @click="editBackupTask(task)">{{ t('编辑') }}</AppButton>
                <AppButton :disabled="!!backupDialog.runningId || !task.enabled" @click="runBackupTask(task)">
                  {{ backupDialog.runningId === task.id ? t('运行中...') : t('立即运行') }}
                </AppButton>
                <AppButton @click="removeBackupTask(task)">{{ t('删除') }}</AppButton>
              </div>
            </div>
          </section>

          <section class="backup-form-pane">
            <div class="health-section-title">
              {{ backupDialog.form.id ? t('编辑任务') : t('新建任务') }}
              <span class="health-count">{{ backupDialog.form.id ? t('修改') : t('新') }}</span>
            </div>
            <div class="backup-form-grid">
              <div class="backup-field">
                <label>{{ t('任务名称') }}</label>
                <AppInput
                  v-model="backupDialog.form.name"
                  class="input-field-inline"
                  :placeholder="t('例如：订单库每日备份')"
                />
              </div>
              <div class="backup-field">
                <label>{{ t('连接') }}</label>
                <AppSelect
                  v-model="backupDialog.form.connection"
                  block
                  :options="[{ value: '', label: t('请选择连接') }, ...connections.map((conn) => conn.name)]"
                />
              </div>
              <div class="backup-field">
                <label>{{ t('数据库') }}</label>
                <AppInput
                  v-model="backupDialog.form.database"
                  class="input-field-inline"
                  :placeholder="t('数据库名')"
                />
              </div>
              <div class="backup-field">
                <label>{{ t('表（可选）') }}</label>
                <AppInput
                  v-model="backupDialog.form.table"
                  class="input-field-inline"
                  :placeholder="t('留空表示整个数据库')"
                />
              </div>
              <div class="backup-field">
                <label>{{ t('导出格式') }}</label>
                <AppSelect v-model="backupDialog.form.format" block :options="BACKUP_FORMATS" />
              </div>
              <div class="backup-field">
                <label>{{ t('调度方式') }}</label>
                <AppSelect v-model="backupDialog.form.mode" block :options="BACKUP_SCHEDULE_MODES" />
              </div>
              <div class="backup-field">
                <label>{{ backupDialog.form.mode === 'interval' ? t('间隔（分钟）') : t('执行时间') }}</label>
                <AppInput
                  v-if="backupDialog.form.mode === 'interval'"
                  v-model.number="backupDialog.form.intervalMinutes"
                  type="number"
                  min="5"
                  max="10080"
                  class="input-field-inline"
                />
                <AppInput v-else v-model="backupDialog.form.time" type="time" class="input-field-inline" />
              </div>
              <div class="backup-field">
                <label>{{ t('单表最大行数') }}</label>
                <AppInput
                  v-model.number="backupDialog.form.maxRows"
                  type="number"
                  min="100"
                  max="1000000"
                  class="input-field-inline"
                />
              </div>
              <div class="backup-field wide">
                <label>{{ t('备份目录') }}</label>
                <div class="backup-field-row">
                  <AppInput
                    v-model="backupDialog.form.directory"
                    class="input-field-inline"
                    :placeholder="backupDialog.defaultDirectory"
                  />
                  <AppButton @click="pickBackupDirectory">{{ t('选择目录') }}</AppButton>
                </div>
              </div>
              <div class="backup-field wide">
                <label class="backup-toggle">
                  <AppCheckbox v-model="backupDialog.form.enabled" />
                  {{ t('启用任务（关闭后不会自动执行）') }}
                </label>
              </div>
            </div>
            <div class="backup-form-actions">
              <AppButton @click="resetBackupForm()">{{ t('清空表单') }}</AppButton>
              <AppButton variant="primary" :disabled="backupDialog.saving" @click="saveBackupForm">
                {{ backupDialog.saving ? t('保存中...') : backupDialog.form.id ? t('保存修改') : t('创建任务') }}
              </AppButton>
            </div>
          </section>
        </div>
      </div>
      <div class="dialog-footer">
        <AppButton variant="primary" @click="closeBackupDialog">{{ t('关闭') }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { t } from '@/i18n'
import { inject } from 'vue'
import { BACKUP_FORMATS, BACKUP_SCHEDULE_MODES } from '@shared/backupTasks'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppCheckbox from '@/components/AppCheckbox.vue'
const databaseStore = inject('database')
const {
  backupDialog,
  connections,
  closeBackupDialog,
  editBackupTask,
  loadBackupTasks,
  pickBackupDirectory,
  removeBackupTask,
  resetBackupForm,
  runBackupTask,
  saveBackupForm,
  backupTaskScheduleText,
  backupTaskNextText
} = databaseStore

function formatLabel(value) {
  return BACKUP_FORMATS.find((item) => item.value === value)?.label || value
}

function formatTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function baseName(filePath) {
  return (
    String(filePath || '')
      .split(/[\\/]/)
      .pop() || filePath
  )
}
</script>
