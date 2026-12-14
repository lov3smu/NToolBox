<template>
  <div class="runs-panel">
    <div class="runs-toolbar">
      <label class="runs-search">
        <AppIcon name="search" size="14" />
        <AppInput v-model="keyword" plain type="text" :placeholder="t('筛选目标、模型、工作区或终止原因')" />
      </label>
      <span class="runs-count">{{ runs.length }} / {{ runsTotal }}</span>
      <div v-if="conversationId" class="runs-scope" role="group" :aria-label="t('轨迹范围')">
        <button type="button" class="runs-chip" :class="{ active: scope === 'session' }" @click="setScope('session')">
          {{ t('当前会话') }}
        </button>
        <button type="button" class="runs-chip" :class="{ active: scope === 'all' }" @click="setScope('all')">
          {{ t('全部') }}
        </button>
      </div>
      <div class="runs-toolbar-actions">
        <AppButton size="sm" :disabled="loading" @click="loadRuns()">{{ t('刷新') }}</AppButton>
        <AppButton size="sm" :disabled="!selectedId || evaluating" @click="handleEvaluate">
          {{ evaluating ? t('评测中…') : t('评测') }}
        </AppButton>
        <AppButton size="sm" :disabled="evaluating || importingEval" @click="handleImportEval">
          {{ importingEval ? t('导入中…') : t('导入评测') }}
        </AppButton>
        <AppButton size="sm" :disabled="!selectedId || exporting" @click="handleExport">
          {{ exporting ? t('导出中…') : t('导出 JSON') }}
        </AppButton>
      </div>
    </div>

    <div class="runs-status-filter" role="group" :aria-label="t('按状态筛选')">
      <button
        v-for="item in STATUS_FILTERS"
        :key="item.value"
        type="button"
        class="runs-chip"
        :class="{ active: statusFilter === item.value }"
        @click="setStatusFilter(item.value)"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="runs-body">
      <div class="runs-list">
        <div class="runs-list-body">
          <div v-if="loading" class="runs-hint">{{ t('加载中…') }}</div>
          <div v-else-if="listError" class="runs-hint error">{{ listError }}</div>
          <div v-else-if="!filteredRuns.length" class="runs-hint">
            <p v-if="keyword || statusFilter !== 'all'">{{ t('暂无匹配的运行轨迹') }}</p>
            <p v-else-if="scope === 'session' && conversationId">{{ t('当前会话暂无运行轨迹') }}</p>
            <p v-else>{{ t('暂无运行轨迹，在 AI 助手中执行一次任务后再查看') }}</p>
            <button
              v-if="!keyword && statusFilter === 'all' && scope === 'session' && conversationId"
              type="button"
              class="runs-link"
              @click="setScope('all')"
            >
              {{ t('查看全部轨迹') }}
            </button>
          </div>
          <div v-for="group in groupedRuns" :key="group.key" class="runs-group">
            <div class="runs-group-label">{{ group.label }}</div>
            <button
              v-for="run in group.runs"
              :key="run.id"
              type="button"
              class="run-item"
              :class="{ active: run.id === selectedId }"
              @click="selectRun(run.id)"
            >
              <div class="run-item-top">
                <span class="run-item-time">{{ formatTime(run.startedAt) }}</span>
                <span class="run-badge" :class="run.termination || run.status">
                  {{ terminationLabel(run.termination || run.status) }}
                </span>
              </div>
              <div class="run-item-goal">{{ run.goal || t('未记录目标') }}</div>
              <div v-if="run.error" class="run-item-error" :title="run.error">{{ run.error }}</div>
              <div class="run-item-meta">
                <span>{{ formatDurationMs(run.durationMs) }}</span>
                <span>{{ t('{count} 次工具', { count: run.toolCalls }) }}</span>
                <span v-if="workspaceName(run.workspace)" :title="run.workspace">{{
                  workspaceName(run.workspace)
                }}</span>
                <span v-if="run.model">{{ run.model }}</span>
              </div>
            </button>
          </div>
          <button
            v-if="runsHasMore"
            type="button"
            class="runs-btn runs-more"
            :disabled="loadingMore"
            @click="loadMoreRuns"
          >
            {{ loadingMore ? t('加载中…') : t('加载更多') }}
          </button>
        </div>
      </div>

      <section class="runs-detail">
        <div v-if="exportNote" class="runs-note">{{ exportNote }}</div>
        <div v-if="detailLoading" class="runs-hint">{{ t('读取中…') }}</div>
        <div v-else-if="detailError" class="runs-hint error">{{ detailError }}</div>
        <div v-else-if="!trace" class="runs-hint">{{ t('选择左侧的运行记录查看详情') }}</div>
        <div v-else class="runs-detail-body">
          <header class="run-detail-head">
            <div class="run-detail-title">
              <h2>{{ trace.plan?.goal || trace.goal || trace.summary?.goal || t('未记录目标') }}</h2>
              <span class="run-badge" :class="trace.termination || trace.status">
                {{ terminationLabel(trace.termination || trace.status) }}
              </span>
            </div>
            <div class="run-detail-meta">
              <span>{{ trace.meta?.provider || t('未知平台') }} · {{ trace.meta?.model || t('默认模型') }}</span>
              <span v-if="trace.meta?.workspacePath" class="run-detail-workspace" :title="trace.meta.workspacePath">
                {{ t('工作区：{path}', { path: trace.meta.workspacePath }) }}
              </span>
              <span>{{ t('审批：{policy}', { policy: approvalLabel(trace.meta?.approvalPolicy) }) }}</span>
              <span>{{ formatTime(trace.startedAt) }}</span>
              <span>{{
                t('耗时 {duration}', { duration: trace.durationMs != null ? formatDurationMs(trace.durationMs) : '—' })
              }}</span>
            </div>
          </header>

          <div class="run-stats">
            <div class="run-stat">
              <span class="run-stat-label">{{ t('轮次') }}</span>
              <strong>{{ trace.summary?.iterations ?? '—' }}</strong>
            </div>
            <div class="run-stat">
              <span class="run-stat-label">{{ t('工具调用') }}</span>
              <strong>{{ trace.summary?.toolCalls ?? trace.steps?.length ?? 0 }}</strong>
            </div>
            <div class="run-stat">
              <span class="run-stat-label">{{ t('成功 / 失败') }}</span>
              <strong>{{ successCount }} / {{ failCount }}</strong>
            </div>
            <div class="run-stat">
              <span class="run-stat-label">Token</span>
              <strong>{{ trace.usage?.total_tokens ?? '—' }}</strong>
            </div>
            <div class="run-stat">
              <span class="run-stat-label">{{ t('步骤耗时峰值') }}</span>
              <strong>{{ longestStep ? formatDurationMs(longestStep) : '—' }}</strong>
            </div>
          </div>

          <section v-if="trace.timings?.length" class="run-section">
            <div class="run-section-title">{{ t('阶段耗时') }}</div>
            <ul class="run-phase-timings">
              <li v-for="(item, index) in trace.timings" :key="index">
                <span>{{ phaseTimingLabel(item.phase) }}</span>
                <strong>{{ formatDurationMs(item.durationMs) }}</strong>
              </li>
            </ul>
          </section>

          <section v-if="trace.plan?.steps?.length" class="run-section">
            <div class="run-section-title">{{ t('执行计划') }}</div>
            <ol class="run-plan">
              <li v-for="(step, index) in trace.plan.steps" :key="index" :class="planState(step)">
                <span class="run-plan-index">{{ Number(index) + 1 }}</span>
                <span class="run-plan-text">{{ planText(step) }}</span>
                <span class="run-plan-state">{{ planStateLabel(step) }}</span>
              </li>
            </ol>
          </section>

          <section class="run-section">
            <div class="run-section-title">{{ t('工具时间线（{count}）', { count: trace.steps?.length || 0 }) }}</div>
            <ol v-if="trace.steps?.length" class="run-timeline">
              <li
                v-for="step in trace.steps"
                :key="step.index"
                class="run-step"
                :class="{ fail: step.success === false }"
              >
                <div class="run-step-rail">
                  <span class="run-step-dot" :class="step.success ? 'ok' : 'fail'">{{ step.index }}</span>
                </div>
                <div class="run-step-main">
                  <div class="run-step-head">
                    <strong class="run-step-tool">{{ step.tool || t('未知工具') }}</strong>
                    <span class="run-step-args" :title="step.arguments">{{ step.arguments || '—' }}</span>
                    <span class="run-step-duration">{{ formatDurationMs(step.duration) }}</span>
                  </div>
                  <div class="run-step-bar">
                    <span class="run-step-bar-fill" :style="{ width: stepBarWidth(step) }" />
                  </div>
                  <div class="run-step-tags">
                    <span v-if="step.risk && step.risk !== 'read'" class="run-tag" :class="step.risk">
                      {{ riskLabel(step.risk) }}
                    </span>
                    <span v-if="step.approval === 'denied'" class="run-tag denied">{{ t('已拒绝') }}</span>
                    <span v-else-if="step.approval === 'remembered'" class="run-tag">{{ t('白名单') }}</span>
                    <span class="run-tag" :class="step.success ? 'ok' : 'fail'">{{
                      step.success ? t('成功') : t('失败')
                    }}</span>
                    <span v-if="step.approvalMs" class="run-tag">
                      {{
                        t('审批 {duration}', {
                          duration: step.approvalMs != null ? formatDurationMs(step.approvalMs) : '—'
                        })
                      }}
                    </span>
                    <span v-if="step.truncated" class="run-tag">{{ t('结果已截断') }}</span>
                    <span v-if="step.untrusted" class="run-tag">{{ t('不可信来源') }}</span>
                    <span v-if="step.injectionSuspected" class="run-tag fail">{{ t('疑似提示注入') }}</span>
                    <span class="run-tag muted">{{ formatTime(step.at) }}</span>
                  </div>
                  <details v-if="step.result" class="run-step-result">
                    <summary>{{ t('结果摘要') }}</summary>
                    <pre>{{ step.result }}</pre>
                    <p v-if="step.injectionSnippet" class="run-injection">
                      {{ t('注入特征：{snippet}', { snippet: step.injectionSnippet }) }}
                    </p>
                  </details>
                </div>
              </li>
            </ol>
            <div v-else class="runs-hint">{{ t('本次运行未调用工具') }}</div>
          </section>

          <section v-if="trace.reflections?.length" class="run-section">
            <div class="run-section-title">{{ t('反思记录') }}</div>
            <ul class="run-reflections">
              <li v-for="(item, index) in trace.reflections" :key="index" :class="item.status">
                <strong>{{ item.name }}</strong>
                <span>{{ item.text }}</span>
              </li>
            </ul>
          </section>

          <section v-if="trace.summary?.limitations?.length" class="run-section">
            <div class="run-section-title">{{ t('执行限制') }}</div>
            <ul class="run-limitations">
              <li v-for="(item, index) in trace.summary.limitations" :key="index">{{ item }}</li>
            </ul>
          </section>

          <section v-if="trace.contentPreview" class="run-section">
            <details class="run-preview">
              <summary>{{ t('最终输出（前 2000 字）') }}</summary>
              <pre>{{ trace.contentPreview }}</pre>
            </details>
          </section>

          <p v-if="trace.error" class="run-error">{{ t('终止原因：{reason}', { reason: trace.error }) }}</p>
        </div>
      </section>
    </div>

    <Teleport to="body">
      <div v-if="evalOpen" v-modal-shell="closeEval" class="runs-eval-overlay">
        <section class="runs-eval-dialog" role="dialog" aria-modal="true" aria-labelledby="runs-eval-title">
          <header class="runs-eval-head">
            <div class="runs-eval-head-text">
              <h2 id="runs-eval-title">{{ t('轨迹评测') }}</h2>
              <span v-if="evalSource" class="runs-eval-source">{{ evalSource }}</span>
            </div>
            <AppButton type="button" icon :title="t('关闭')" @click="closeEval">
              <AppIcon name="close" :size="14" />
            </AppButton>
          </header>

          <div v-if="evalError" class="runs-eval-error">{{ evalError }}</div>
          <div v-else-if="evaluation" class="runs-eval-body">
            <div class="runs-eval-score">
              <div class="runs-eval-score-value" :class="`grade-${evaluation.grade.toLowerCase()}`">
                {{ evaluation.score }}
              </div>
              <div class="runs-eval-score-meta">
                <strong>{{ t('等级 {grade}', { grade: evaluation.grade }) }}</strong>
                <span>{{ evaluation.metrics.goal || t('未记录目标') }}</span>
              </div>
            </div>

            <ul class="runs-eval-checks">
              <li v-for="check in evaluation.checks" :key="check.id" :class="check.level">
                <span class="runs-eval-dot" aria-hidden="true" />
                <div class="runs-eval-check-main">
                  <strong>{{ evalCheckLabel(check) }}</strong>
                  <span>{{ evalCheckDetail(check) }}</span>
                </div>
                <span class="runs-eval-level">{{ evalLevelLabel(check.level) }}</span>
              </li>
            </ul>

            <div class="runs-eval-metrics">
              <span>{{ t('工具调用') }}：{{ evaluation.metrics.steps.tools }}</span>
              <span>{{ t('失败率') }}：{{ Math.round(evaluation.metrics.steps.failureRate * 100) }}%</span>
              <span>{{ t('审批等待') }}：{{ formatDurationMs(evaluation.metrics.approvals.waitMs) }}</span>
              <span>Token：{{ evaluation.metrics.usage.totalTokens || '—' }}</span>
            </div>
          </div>

          <footer class="runs-eval-footer">
            <AppButton type="button" variant="primary" @click="closeEval">{{ t('关闭') }}</AppButton>
          </footer>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { AppButton, AppIcon, AppInput } from '@/components'
import { t } from '@/i18n'
import { formatDurationMs } from '@shared/format'
import { useRunTrace } from '../composables/useRunTrace'

const PHASE_TIMING_LABELS = {
  preparing: '准备上下文',
  planning: '规划任务',
  model_wait: '等待模型',
  tool_execution: '执行工具',
  progress_review: '检查进度',
  finalizing: '整理回复',
  memory: '整理记忆'
}

function phaseTimingLabel(phase) {
  const label = PHASE_TIMING_LABELS[phase]
  return label ? t(label) : String(phase || '')
}

const props = defineProps({
  focusRunId: {
    type: String,
    default: ''
  },
  conversationId: {
    type: String,
    default: ''
  }
})

const {
  STATUS_FILTERS,
  runs,
  runsTotal,
  runsHasMore,
  loadingMore,
  selectedId,
  trace,
  keyword,
  scope,
  statusFilter,
  loading,
  detailLoading,
  listError,
  detailError,
  exportNote,
  filteredRuns,
  groupedRuns,
  successCount,
  failCount,
  longestStep,
  setScope,
  setStatusFilter,
  terminationLabel,
  approvalLabel,
  riskLabel,
  planText,
  planState,
  planStateLabel,
  formatTime,
  workspaceName,
  stepBarWidth,
  loadRuns,
  loadMoreRuns,
  selectRun,
  exporting,
  evaluating,
  importingEval,
  evalOpen,
  evaluation,
  evalError,
  evalSource,
  handleExport,
  closeEval,
  handleEvaluate,
  handleImportEval,
  evalCheckLabel,
  evalLevelLabel,
  evalCheckDetail
} = useRunTrace(props)
</script>

<style scoped lang="scss" src="../styles/run-trace.scss"></style>
