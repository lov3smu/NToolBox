<template>
  <div
    v-if="sessionDialog.show"
    v-modal-shell="closeSessionDialog"
    class="dialog-overlay"
    @click.self="closeSessionDialog"
  >
    <div class="dialog dialog-wide session-dialog">
      <div class="dialog-header">
        <h3>
          {{ t('会话与锁 ·') }}
          <span class="session-connection">{{ sessionDialog.connectionName }}</span>
        </h3>
        <div class="session-header-meta">
          <span v-if="sessionDialog.version" class="session-version">MySQL {{ sessionDialog.version }}</span>
          <AppButton icon size="sm" :title="t('关闭')" @click="closeSessionDialog">
            <AppIcon name="close" />
          </AppButton>
        </div>
      </div>
      <div class="dialog-tabs">
        <div
          :class="['dialog-tab', { active: sessionDialog.tab === 'sessions' }]"
          @click="sessionDialog.tab = 'sessions'"
        >
          {{ t('会话') }}
          <span class="session-tab-count">{{ sessionDialog.sessions.length }}</span>
        </div>
        <div :class="['dialog-tab', { active: sessionDialog.tab === 'locks' }]" @click="sessionDialog.tab = 'locks'">
          {{ t('锁与等待') }}
          <span v-if="sessionDialog.waits.length" class="session-tab-count danger">{{
            sessionDialog.waits.length
          }}</span>
        </div>
      </div>

      <div class="dialog-content session-body">
        <div class="session-toolbar">
          <template v-if="sessionDialog.tab === 'sessions'">
            <AppInput
              v-model="sessionDialog.keyword"
              type="text"
              class="session-search"
              :placeholder="t('搜索用户 / 来源 / 数据库 / 语句')"
            />
            <AppSelect
              v-model="sessionDialog.command"
              class="session-command"
              :options="[{ value: '', label: t('全部命令') }, ...sessionCommands]"
            />
            <label class="checkbox-label-inline">
              <AppCheckbox v-model="sessionDialog.activeOnly" />
              <span>{{ t('仅活跃会话') }}</span>
            </label>
          </template>
          <span v-else class="session-hint">{{ t('锁信息展示 InnoDB 事务、锁等待与最近一次死锁记录') }}</span>
          <div class="session-toolbar-right">
            <span v-if="sessionDialog.loading" class="session-hint">{{ t('刷新中…') }}</span>
            <AppButton
              size="sm"
              :variant="sessionDialog.autoRefresh ? 'primary' : 'secondary'"
              @click="toggleAutoRefresh"
            >
              {{ sessionDialog.autoRefresh ? t('自动刷新中') : t('自动刷新') }}
            </AppButton>
            <AppButton size="sm" :disabled="sessionDialog.loading" @click="loadSessions">
              {{ t('刷新') }}
            </AppButton>
          </div>
        </div>

        <p v-if="sessionDialog.error" class="create-table-error">{{ sessionDialog.error }}</p>

        <template v-if="sessionDialog.tab === 'sessions'">
          <div class="session-table-scroll">
            <table class="result-table session-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{{ t('用户') }}</th>
                  <th>{{ t('来源') }}</th>
                  <th>{{ t('数据库') }}</th>
                  <th>{{ t('命令') }}</th>
                  <th>{{ t('时间') }}</th>
                  <th>{{ t('状态') }}</th>
                  <th>{{ t('当前语句') }}</th>
                  <th>{{ t('操作') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="session in filteredSessions"
                  :key="session.id"
                  :class="{ 'session-self-row': session.isSelf }"
                >
                  <td class="session-mono">
                    {{ session.id }}
                    <span v-if="session.isSelf" class="session-self-badge">{{ t('当前') }}</span>
                  </td>
                  <td>{{ session.user }}</td>
                  <td class="session-mono">{{ session.host }}</td>
                  <td>{{ session.db || '-' }}</td>
                  <td>
                    <span :class="['session-command-chip', session.command === 'Sleep' ? 'idle' : 'active']">
                      {{ session.command }}
                    </span>
                  </td>
                  <td class="session-mono">{{ formatSessionTime(session.time) }}</td>
                  <td>{{ session.state || '-' }}</td>
                  <td class="session-query" :title="session.info">{{ session.info || '-' }}</td>
                  <td class="session-actions">
                    <AppButton
                      v-if="session.command !== 'Sleep'"
                      size="xs"
                      :disabled="session.isSelf || sessionDialog.killingId === session.id"
                      @click="killSessionById(session, 'query')"
                    >
                      {{ t('取消查询') }}
                    </AppButton>
                    <AppButton
                      size="xs"
                      class="danger"
                      :disabled="session.isSelf || sessionDialog.killingId === session.id"
                      @click="killSessionById(session, 'connection')"
                    >
                      {{ t('终止') }}
                    </AppButton>
                  </td>
                </tr>
                <tr v-if="!filteredSessions.length">
                  <td colspan="9" class="session-empty">{{ t('没有匹配的会话') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <template v-else>
          <div class="session-summary">
            <span class="session-summary-chip">{{ t('事务') }} {{ sessionDialog.transactions.length }}</span>
            <span :class="['session-summary-chip', { danger: waitingTransactions.length }]">
              {{ t('锁等待') }} {{ waitingTransactions.length }}
            </span>
            <span class="session-summary-chip">{{ t('锁') }} {{ sessionDialog.locks.length }}</span>
          </div>

          <div class="lock-section">
            <div class="lock-section-title">{{ t('锁等待') }}</div>
            <div class="session-table-scroll">
              <table class="result-table session-table">
                <thead>
                  <tr>
                    <th>{{ t('等待会话') }}</th>
                    <th>{{ t('阻塞会话') }}</th>
                    <th>{{ t('库表') }}</th>
                    <th>{{ t('等待锁') }}</th>
                    <th>{{ t('阻塞锁') }}</th>
                    <th>{{ t('等待语句') }}</th>
                    <th>{{ t('阻塞语句') }}</th>
                    <th>{{ t('操作') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(wait, index) in sessionDialog.waits" :key="`wait-${index}`">
                    <td class="session-mono">{{ wait.waitingThreadId || wait.waitingTrxId }}</td>
                    <td class="session-mono">{{ wait.blockingThreadId || wait.blockingTrxId }}</td>
                    <td>{{ wait.db ? `${wait.db}.${wait.tableName}` : wait.tableName || '-' }}</td>
                    <td class="session-mono">{{ wait.waitingLockMode || '-' }}</td>
                    <td class="session-mono">{{ wait.blockingLockMode || '-' }}</td>
                    <td class="session-query" :title="wait.waitingQuery">{{ wait.waitingQuery || '-' }}</td>
                    <td class="session-query" :title="wait.blockingQuery">{{ wait.blockingQuery || '-' }}</td>
                    <td class="session-actions">
                      <AppButton
                        v-if="wait.blockingThreadId"
                        size="xs"
                        class="danger"
                        :disabled="sessionDialog.killingId === wait.blockingThreadId"
                        @click="killBlockingSession(wait)"
                      >
                        {{ t('终止阻塞会话') }}
                      </AppButton>
                      <span v-else class="session-hint">-</span>
                    </td>
                  </tr>
                  <tr v-if="!sessionDialog.waits.length">
                    <td colspan="8" class="session-empty">{{ t('当前没有锁等待') }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="lock-section">
            <div class="lock-section-title">{{ t('事务') }}</div>
            <div class="session-table-scroll">
              <table class="result-table session-table">
                <thead>
                  <tr>
                    <th>{{ t('事务 ID') }}</th>
                    <th>{{ t('状态') }}</th>
                    <th>{{ t('会话') }}</th>
                    <th>{{ t('开始时间') }}</th>
                    <th>{{ t('等待开始') }}</th>
                    <th>{{ t('锁定行') }}</th>
                    <th>{{ t('修改行') }}</th>
                    <th>{{ t('当前语句') }}</th>
                    <th>{{ t('操作') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="trx in sessionDialog.transactions" :key="trx.trxId">
                    <td class="session-mono">{{ trx.trxId }}</td>
                    <td>
                      <span :class="['session-command-chip', trx.state === 'LOCK WAIT' ? 'danger' : 'active']">
                        {{ trx.state || '-' }}
                      </span>
                    </td>
                    <td class="session-mono">{{ trx.threadId || '-' }}</td>
                    <td class="session-mono">{{ formatDateTime(trx.started) }}</td>
                    <td class="session-mono">{{ trx.waitStarted ? formatDateTime(trx.waitStarted) : '-' }}</td>
                    <td class="session-mono">{{ trx.rowsLocked }}</td>
                    <td class="session-mono">{{ trx.rowsModified }}</td>
                    <td class="session-query" :title="trx.query">{{ trx.query || '-' }}</td>
                    <td class="session-actions">
                      <AppButton
                        v-if="trx.threadId"
                        size="xs"
                        class="danger"
                        :disabled="trx.threadId === sessionDialog.selfId || sessionDialog.killingId === trx.threadId"
                        @click="killTrxSession(trx)"
                      >
                        {{ t('终止会话') }}
                      </AppButton>
                      <span v-else class="session-hint">-</span>
                    </td>
                  </tr>
                  <tr v-if="!sessionDialog.transactions.length">
                    <td colspan="9" class="session-empty">{{ t('当前没有运行中的事务') }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="lock-section">
            <div class="lock-section-title">{{ t('InnoDB 锁') }}</div>
            <div class="session-table-scroll">
              <table class="result-table session-table">
                <thead>
                  <tr>
                    <th>{{ t('事务 ID') }}</th>
                    <th>{{ t('会话') }}</th>
                    <th>{{ t('库') }}</th>
                    <th>{{ t('表') }}</th>
                    <th>{{ t('索引') }}</th>
                    <th>{{ t('类型') }}</th>
                    <th>{{ t('模式') }}</th>
                    <th>{{ t('状态') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(lock, index) in sessionDialog.locks" :key="`lock-${index}`">
                    <td class="session-mono">{{ lock.trxId || '-' }}</td>
                    <td class="session-mono">{{ lock.processId || '-' }}</td>
                    <td>{{ lock.db || '-' }}</td>
                    <td>{{ lock.tableName || '-' }}</td>
                    <td>{{ lock.indexName || '-' }}</td>
                    <td>{{ lock.lockType || '-' }}</td>
                    <td class="session-mono">{{ lock.lockMode || '-' }}</td>
                    <td>
                      <span :class="['session-command-chip', lock.lockStatus === 'WAITING' ? 'danger' : 'active']">
                        {{ lock.lockStatus }}
                      </span>
                    </td>
                  </tr>
                  <tr v-if="!sessionDialog.locks.length">
                    <td colspan="8" class="session-empty">{{ t('当前没有 InnoDB 锁记录') }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="lock-section">
            <div class="lock-section-title">{{ t('最近一次死锁') }}</div>
            <pre v-if="sessionDialog.deadlockText" class="deadlock-block">{{ sessionDialog.deadlockText }}</pre>
            <div v-else class="session-empty deadlock-empty">{{ t('未检测到死锁记录') }}</div>
          </div>
        </template>
      </div>

      <div class="dialog-footer">
        <span class="session-hint">{{ t('终止会话会断开目标连接，请确认不是自身使用的连接') }}</span>
        <AppButton variant="primary" @click="closeSessionDialog">{{ t('关闭') }}</AppButton>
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
import AppCheckbox from '@/components/AppCheckbox.vue'
const databaseStore = inject('database')
const {
  closeSessionDialog,
  filteredSessions,
  killSessionById,
  loadSessions,
  sessionCommands,
  sessionDialog,
  toggleAutoRefresh,
  waitingTransactions
} = databaseStore

function formatSessionTime(seconds) {
  const total = Number(seconds) || 0
  if (total < 60) return `${total}s`
  if (total < 3600) return `${Math.floor(total / 60)}m${total % 60}s`
  return `${Math.floor(total / 3600)}h${Math.floor((total % 3600) / 60)}m`
}

function formatDateTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())}`
}

function killBlockingSession(wait) {
  killSessionById({ id: wait.blockingThreadId, isSelf: false }, 'connection')
}

function killTrxSession(trx) {
  killSessionById({ id: trx.threadId, isSelf: trx.threadId === sessionDialog.value.selfId }, 'connection')
}
</script>
