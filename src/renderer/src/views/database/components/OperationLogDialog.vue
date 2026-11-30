<template>
  <div
    v-if="operationLogDialog.show"
    v-modal-shell="closeOperationLog"
    class="dialog-overlay"
    @click.self="closeOperationLog"
  >
    <div class="dialog dialog-wide">
      <div class="dialog-header">
        <h3>{{ t('数据库操作日志') }}</h3>
        <div class="health-toolbar">
          <AppButton size="sm" :disabled="operationLogDialog.loading" @click="loadOperationLog()">
            {{ operationLogDialog.loading ? t('读取中...') : t('刷新') }}
          </AppButton>
          <AppButton icon size="sm" :title="t('关闭')" @click="closeOperationLog">
            <AppIcon name="close" />
          </AppButton>
        </div>
      </div>
      <div class="dialog-content">
        <div class="oplog-toolbar">
          <AppSelect
            v-model="operationLogDialog.connection"
            class="oplog-connection"
            :options="[{ value: '', label: t('全部连接') }, ...connections.map((conn) => conn.name)]"
            @change="loadOperationLog()"
          />
          <AppInput
            v-model="operationLogDialog.keyword"
            class="input-field-inline oplog-search"
            :placeholder="t('搜索 SQL / 数据库 / 表')"
            @keydown.enter="loadOperationLog()"
          />
          <AppButton size="sm" :disabled="operationLogDialog.loading" @click="loadOperationLog()">
            {{ t('查询') }}
          </AppButton>
          <span class="oplog-count">{{ t('最近') }} {{ operationLogDialog.entries.length }} {{ t('条') }}</span>
          <AppButton
            size="sm"
            :disabled="operationLogDialog.clearing || !operationLogDialog.entries.length"
            @click="clearOperationLog"
          >
            {{ operationLogDialog.clearing ? t('清空中...') : t('清空日志') }}
          </AppButton>
        </div>

        <div v-if="operationLogDialog.error" class="health-error">{{ operationLogDialog.error }}</div>
        <div v-else-if="operationLogDialog.loading && !operationLogDialog.entries.length" class="health-loading">
          {{ t('正在读取操作日志...') }}
        </div>
        <div v-else-if="!operationLogDialog.entries.length" class="oplog-empty">
          {{ t('暂无操作日志。执行写入类 SQL（INSERT / UPDATE / DELETE / DDL）后会自动记录。') }}
        </div>
        <div v-else class="oplog-table-wrap">
          <table class="oplog-table">
            <thead>
              <tr>
                <th>{{ t('时间') }}</th>
                <th>{{ t('动作') }}</th>
                <th>{{ t('连接') }}</th>
                <th>{{ t('数据库') }}</th>
                <th>{{ t('表') }}</th>
                <th>{{ t('结果') }}</th>
                <th class="num">{{ t('行数') }}</th>
                <th class="num">{{ t('耗时') }}</th>
                <th>SQL</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(entry, index) in operationLogDialog.entries" :key="index">
                <td class="oplog-time">{{ formatTime(entry.time) }}</td>
                <td class="oplog-action">{{ entry.action || 'SQL' }}</td>
                <td :title="entry.connection">{{ entry.connection || '—' }}</td>
                <td>{{ entry.database || '—' }}</td>
                <td>{{ entry.table || '—' }}</td>
                <td>
                  <span v-if="entry.readonlyBlocked" class="oplog-chip blocked">{{ t('只读拦截') }}</span>
                  <span v-else :class="['oplog-chip', entry.success ? 'ok' : 'fail']">
                    {{ entry.success ? t('成功') : t('失败') }}
                  </span>
                </td>
                <td class="num">{{ entry.rows || '—' }}</td>
                <td class="num">{{ entry.duration ? `${entry.duration} ms` : '—' }}</td>
                <td>
                  <div class="oplog-sql" :title="entry.error ? `${entry.sql}\n${entry.error}` : entry.sql">
                    {{ entry.sql || '—' }}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="dialog-footer">
        <AppButton variant="primary" @click="closeOperationLog">{{ t('关闭') }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { t } from '@/i18n'
import { inject } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
import AppSelect from '@/components/AppSelect.vue'
const databaseStore = inject('database')
const { operationLogDialog, connections, clearOperationLog, closeOperationLog, loadOperationLog } = databaseStore

function formatTime(timestamp) {
  if (!timestamp) return '—'
  const date = new Date(timestamp)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())}`
}
</script>
