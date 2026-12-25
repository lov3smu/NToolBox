<template>
  <section class="cost-panel">
    <div class="cost-toolbar">
      <div class="cost-segment" role="tablist" :aria-label="t('成本统计范围')">
        <button
          v-for="item in rangeOptions"
          :key="item.value"
          type="button"
          role="tab"
          class="cost-segment-btn"
          :class="{ active: range === item.value }"
          :aria-selected="range === item.value"
          @click="range = item.value"
        >
          {{ item.label }}
        </button>
      </div>
      <AppButton size="sm" :disabled="loading" @click="load">
        <AppIcon name="refresh" />
        {{ loading ? t('加载中...') : t('刷新') }}
      </AppButton>
    </div>

    <div class="cost-body">
      <div v-if="loading && !report" class="cost-empty">{{ t('正在读取成本数据...') }}</div>
      <div v-else-if="errorText" class="cost-empty is-error">{{ errorText }}</div>
      <div v-else-if="!report || !hasUsage" class="cost-empty">
        <AppIcon name="sparkles" :stroke-width="1.6" />
        <p>{{ t('暂无成本数据') }}</p>
        <span>{{ t('完成 AI 对话或使用其他 AI 功能后，会按入口、会话与工作区汇总用量与花费') }}</span>
      </div>
      <template v-else>
        <div class="cost-cards">
          <div class="cost-card">
            <span class="cost-card-label">{{ t('总花费') }}</span>
            <strong class="cost-card-value">{{ formatCostUSD(report.total.costUSD) }}</strong>
          </div>
          <div class="cost-card">
            <span class="cost-card-label">{{ t('总 Tokens') }}</span>
            <strong class="cost-card-value">{{ formatTokens(report.total.totalTokens) }}</strong>
          </div>
          <div class="cost-card">
            <span class="cost-card-label">{{ t('调用次数') }}</span>
            <strong class="cost-card-value">{{ report.total.calls }}</strong>
          </div>
          <div class="cost-card">
            <span class="cost-card-label">{{ t('会话数') }}</span>
            <strong class="cost-card-value">{{ report.total.sessions }}</strong>
          </div>
        </div>

        <div v-if="budget" class="cost-budget">
          <div class="cost-budget-head">
            <span>
              {{
                budget.limitUSD > 0
                  ? t('本月已花费 {spent} / {limit}（{percent}%）', {
                      spent: formatCostUSD(budget.spentUSD),
                      limit: formatCostUSD(budget.limitUSD),
                      percent: budgetPercent
                    })
                  : t('未设置月度预算')
              }}
            </span>
            <button v-if="!budget.limitUSD" type="button" class="cost-link" @click="openSettings">
              {{ t('去设置') }}
            </button>
          </div>
          <div v-if="budget.limitUSD > 0" class="cost-budget-bar" role="progressbar" :aria-valuenow="budgetPercent">
            <span :class="{ warn: budget.level >= 80 }" :style="{ width: `${budgetPercent}%` }" />
          </div>
        </div>

        <section v-if="report.sources?.length" class="cost-block">
          <div class="cost-block-head">
            <span class="cost-block-title">{{ t('按入口') }}</span>
            <span class="cost-block-hint">{{ t('对话 + 其他 AI 入口') }}</span>
          </div>
          <div class="cost-table">
            <div class="cost-row is-head">
              <span>{{ t('入口') }}</span>
              <span>{{ t('调用') }}</span>
              <span>{{ t('Tokens') }}</span>
              <span>{{ t('花费') }}</span>
            </div>
            <component
              :is="sourceRoutes[item.source] ? 'button' : 'div'"
              v-for="item in report.sources"
              :key="item.source"
              class="cost-row"
              :class="{ 'is-clickable': sourceRoutes[item.source] }"
              :type="sourceRoutes[item.source] ? 'button' : undefined"
              :title="sourceRoutes[item.source] ? t('前往对应页面') : undefined"
              @click="openSource(item.source)"
            >
              <span class="cost-cell-main">{{ t(aiUsageSourceLabel(item.source)) }}</span>
              <span>{{ item.calls }}</span>
              <span>{{ formatTokens(item.totalTokens) }}</span>
              <span class="cost-money">{{ formatCostUSD(item.costUSD) }}</span>
            </component>
          </div>
        </section>

        <div class="cost-grid">
          <section class="cost-block">
            <div class="cost-block-head">
              <span class="cost-block-title">{{ t('按工作区') }}</span>
              <span class="cost-block-hint">{{ report.workspaces.length }}</span>
            </div>
            <div class="cost-table">
              <div class="cost-row is-head">
                <span>{{ t('工作区') }}</span>
                <span>{{ t('会话数') }}</span>
                <span>{{ t('Tokens') }}</span>
                <span>{{ t('花费') }}</span>
              </div>
              <div v-for="item in report.workspaces" :key="item.workspace || '__none'" class="cost-row">
                <span class="cost-cell-main" :title="item.workspace || t('未绑定工作区')">
                  {{ item.workspace || t('未绑定工作区') }}
                </span>
                <span>{{ item.sessions }}</span>
                <span>{{ formatTokens(item.totalTokens) }}</span>
                <span class="cost-money">{{ formatCostUSD(item.costUSD) }}</span>
              </div>
            </div>
          </section>

          <section class="cost-block">
            <div class="cost-block-head">
              <span class="cost-block-title">{{ t('按会话') }}</span>
              <span v-if="report.truncated" class="cost-block-hint">
                {{ t('仅显示花费最高的 {p0} 个会话', { p0: report.sessions.length }) }}
              </span>
            </div>
            <div class="cost-table">
              <div class="cost-row is-head">
                <span>{{ t('会话') }}</span>
                <span>{{ t('调用') }}</span>
                <span>{{ t('Tokens') }}</span>
                <span>{{ t('花费') }}</span>
              </div>
              <component
                :is="item.id ? 'button' : 'div'"
                v-for="item in report.sessions"
                :key="item.id"
                class="cost-row"
                :class="{ 'is-clickable': item.id }"
                :type="item.id ? 'button' : undefined"
                :title="item.id ? t('打开会话') : undefined"
                @click="item.id && openSession(item.id)"
              >
                <span class="cost-cell-main" :title="item.title || t('未命名会话')">
                  {{ item.title || t('未命名会话') }}
                  <em v-if="item.workspace" class="cost-cell-sub">{{ item.workspace }}</em>
                </span>
                <span>{{ item.calls }}</span>
                <span>{{ formatTokens(item.totalTokens) }}</span>
                <span class="cost-money">{{ formatCostUSD(item.costUSD) }}</span>
              </component>
            </div>
          </section>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { AppButton, AppIcon } from '@/components'
import { t } from '@/i18n'
import { getAiCostReport, openSettings as openSettingsWindow } from '@/ipc'
import { formatCostUSD } from '@shared/aiCost'
import { aiUsageSourceLabel, COST_REPORT_RANGES, normalizeCostRange } from '@shared/costReport'

const router = useRouter()
const range = ref('all')
const report = ref(null)
const loading = ref(false)
const errorText = ref('')

const rangeOptions = computed(() => COST_REPORT_RANGES.map((item) => ({ value: item.value, label: t(item.label) })))
const budget = computed(() => report.value?.budget || null)
const hasUsage = computed(() => {
  const total = report.value?.total
  return Boolean(total && (total.calls || total.totalTokens || total.costUSD))
})
const budgetPercent = computed(() => Math.min(100, Math.max(0, Math.round((Number(budget.value?.ratio) || 0) * 100))))

function formatTokens(value) {
  const amount = Math.max(0, Number(value) || 0)
  if (amount >= 1000000) return `${(amount / 1000000).toFixed(1)}M`
  if (amount >= 1000) return `${(amount / 1000).toFixed(1)}k`
  return String(Math.round(amount))
}

let loadSeq = 0
async function load() {
  const seq = ++loadSeq
  loading.value = true
  errorText.value = ''
  try {
    const result = await getAiCostReport({ range: normalizeCostRange(range.value) })
    if (seq !== loadSeq) return
    if (!result?.success) {
      errorText.value = result?.error || t('读取成本数据失败')
      return
    }
    report.value = result
  } catch {
    if (seq !== loadSeq) return
    errorText.value = t('读取成本数据失败')
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function openSettings() {
  openSettingsWindow('assistant')
}

const sourceRoutes = Object.freeze({
  chat: '/chat?tab=chat',
  recipe: '/recipes',
  automation: '/automation',
  scheduled: '/scheduled-tasks',
  sql: '/sql-generator'
})

function openSource(source) {
  const target = sourceRoutes[source]
  if (target) router.push(target)
}

function openSession(id) {
  router.push({ path: '/chat', query: { session: id, tab: 'chat' } })
}

watch(range, load)
onMounted(load)
</script>

<style scoped lang="scss">
.cost-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.cost-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-color);
}

.cost-segment {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
}

.cost-segment-btn {
  height: var(--control-height-sm);
  padding: 0 12px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.cost-segment-btn.active {
  background: var(--accent-color);
  color: var(--btn-primary-text);
}

.cost-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cost-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
  text-align: center;
}

.cost-empty p {
  margin: 0;
  color: var(--text-secondary);
}

.cost-empty.is-error {
  color: var(--error-color);
}

.cost-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  flex-shrink: 0;
}

.cost-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.cost-card-label {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.cost-card-value {
  color: var(--text-primary);
  font-size: var(--font-size-lg);
  font-weight: 600;
}

.cost-budget {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
  flex-shrink: 0;
}

.cost-budget-head {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-dense);
}

.cost-budget-bar {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--surface-muted);
  overflow: hidden;
}

.cost-budget-bar > span {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--accent-color);
}

.cost-budget-bar > span.warn {
  background: var(--warning-color);
}

.cost-link {
  padding: 0;
  border: none;
  background: none;
  color: var(--accent-color);
  font-size: inherit;
  cursor: pointer;
}

.cost-link:hover {
  text-decoration: underline;
}

.cost-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.cost-block {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
  overflow: hidden;
  flex-shrink: 0;
}

.cost-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-color);
}

.cost-block-title {
  color: var(--text-primary);
  font-size: var(--font-size-dense);
  font-weight: 600;
}

.cost-block-hint {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.cost-table {
  display: flex;
  flex-direction: column;
}

.cost-row {
  display: grid;
  grid-template-columns: minmax(0, 2.2fr) 0.7fr 0.9fr 0.9fr;
  gap: 8px;
  align-items: center;
  padding: 8px 14px;
  border-bottom: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.cost-row:last-child {
  border-bottom: none;
}

.cost-row.is-clickable {
  width: 100%;
  border: none;
  border-bottom: 1px solid var(--border-color);
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-xs);
  text-align: left;
  cursor: pointer;
}

.cost-row.is-clickable:last-child {
  border-bottom: none;
}

.cost-row.is-clickable:hover {
  background: var(--surface-muted);
}

.cost-row.is-clickable:focus-visible {
  outline: 2px solid var(--accent-color);
  outline-offset: -2px;
}

.cost-row.is-head {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  background: var(--surface-muted);
}

.cost-cell-main {
  min-width: 0;
  overflow: hidden;
  color: var(--text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cost-cell-sub {
  margin-left: 6px;
  color: var(--text-tertiary);
  font-style: normal;
  font-size: var(--font-size-xs);
}

.cost-money {
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 900px) {
  .cost-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cost-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
