import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import { listRunTraces, readRunTrace } from '@/ipc'
import {
  formatTime,
  groupRunsByDay,
  planState,
  planText,
  stepBarWidth as stepBarWidthOf,
  workspaceName
} from './runTraceFormat'
import { useRunTraceExport } from './useRunTraceExport'

const TERMINATION_LABELS = {
  get goal_reached() {
    return t('目标完成')
  },
  get cancelled() {
    return t('用户停止')
  },
  get max_steps() {
    return t('达到最大轮次')
  },
  get timeout() {
    return t('执行超时')
  },
  get error() {
    return t('执行异常')
  },
  get running() {
    return t('进行中')
  },
  get ended() {
    return t('已结束')
  }
}
const APPROVAL_LABELS = {
  get ask() {
    return t('写操作前询问')
  },
  get auto() {
    return t('自动执行')
  },
  get chat() {
    return t('仅对话')
  }
}
const RISK_LABELS = {
  get read() {
    return t('只读')
  },
  get write() {
    return t('写入')
  },
  get destructive() {
    return t('破坏性')
  }
}
const PLAN_STATE_LABELS = {
  get pending() {
    return t('未开始')
  },
  get running() {
    return t('进行中')
  },
  get done() {
    return t('已完成')
  },
  get failed() {
    return t('失败')
  },
  get skipped() {
    return t('未执行')
  }
}

const STATUS_FILTERS = [
  {
    value: 'all',
    get label() {
      return t('全部')
    }
  },
  {
    value: 'done',
    get label() {
      return t('完成')
    }
  },
  {
    value: 'error',
    get label() {
      return t('异常')
    }
  },
  {
    value: 'stopped',
    get label() {
      return t('停止')
    }
  }
]

// 运行轨迹列表与详情：筛选、按日分组、时间线几何与选中项加载；导出/评测委托 useRunTraceExport
export function useRunTrace(props) {
  const runs = ref<any[]>([])
  const runsTotal = ref(0)
  const runsHasMore = ref(false)
  const loadingMore = ref(false)
  const selectedId = ref('')
  const trace = ref(null)
  const keyword = ref('')
  const scope = ref('session')
  const statusFilter = ref('all')
  const loading = ref(false)
  const detailLoading = ref(false)
  const listError = ref('')
  const detailError = ref('')
  const exportNote = ref('')

  const filteredRuns = computed(() => runs.value)

  const groupedRuns = computed(() =>
    groupRunsByDay(filteredRuns.value, { today: t('今天'), yesterday: t('昨天'), earlier: t('更早') })
  )

  const successCount = computed(() => (trace.value?.steps || []).filter((step) => step.success).length)
  const failCount = computed(() => (trace.value?.steps || []).filter((step) => step.success === false).length)
  const longestStep = computed(() =>
    Math.max(0, ...(trace.value?.steps || []).map((step) => Number(step.duration) || 0))
  )

  let keywordTimer = null
  let listSeq = 0
  let detailSeq = 0
  let moreSeq = 0

  function resetTraceSelection() {
    selectedId.value = ''
    trace.value = null
    detailSeq += 1
    detailLoading.value = false
    detailError.value = ''
    exportNote.value = ''
    moreSeq += 1
    loadingMore.value = false
  }

  watch(keyword, () => {
    clearTimeout(keywordTimer)
    keywordTimer = setTimeout(() => {
      loadRuns(selectedId.value)
    }, 250)
  })

  onUnmounted(() => {
    clearTimeout(keywordTimer)
    listSeq += 1
    detailSeq += 1
    moreSeq += 1
  })

  async function setScope(value) {
    const next = value === 'all' ? 'all' : 'session'
    if (scope.value === next) return
    scope.value = next
    resetTraceSelection()
    await loadRuns()
  }

  function setStatusFilter(value) {
    if (statusFilter.value === value) return
    statusFilter.value = value
    loadRuns(selectedId.value)
  }

  function terminationLabel(value) {
    return t(TERMINATION_LABELS[value] || t('已结束'))
  }

  function approvalLabel(value) {
    return t(APPROVAL_LABELS[value] || t('未记录'))
  }

  function riskLabel(value) {
    return RISK_LABELS[value] ? t(RISK_LABELS[value]) : value
  }

  function planStateLabel(step) {
    const state = planState(step)
    return PLAN_STATE_LABELS[state] ? t(PLAN_STATE_LABELS[state]) : state
  }

  function stepBarWidth(step) {
    return stepBarWidthOf(step, longestStep.value)
  }

  async function loadTrace(id) {
    const seq = ++detailSeq
    if (!id) {
      trace.value = null
      detailLoading.value = false
      detailError.value = ''
      exportNote.value = ''
      return
    }
    detailLoading.value = true
    detailError.value = ''
    exportNote.value = ''
    try {
      const result = await readRunTrace(id)
      if (seq !== detailSeq) return
      if (result?.success) {
        trace.value = result.trace
      } else {
        trace.value = null
        detailError.value = result?.error || t('读取运行轨迹失败')
      }
    } catch (error) {
      if (seq !== detailSeq) return
      trace.value = null
      detailError.value = error?.message || t('读取运行轨迹失败')
    } finally {
      if (seq === detailSeq) detailLoading.value = false
    }
  }

  function runQuery({ offset = 0 } = {}) {
    const requestedScope = scope.value === 'session' && props.conversationId ? 'session' : 'all'
    return {
      limit: 30,
      offset,
      keyword: keyword.value.trim(),
      status: statusFilter.value,
      conversationId: requestedScope === 'session' ? props.conversationId : ''
    }
  }

  async function loadRuns(preferredId?: string) {
    const seq = ++listSeq
    moreSeq += 1
    loadingMore.value = false
    detailSeq += 1
    detailLoading.value = false
    detailError.value = ''
    exportNote.value = ''
    loading.value = true
    listError.value = ''
    let succeeded = false
    try {
      const requestedScope = scope.value === 'session' && props.conversationId ? 'session' : 'all'
      const query = runQuery()
      let page = await listRunTraces(query)
      if (seq !== listSeq) return
      let list = Array.isArray(page?.items) ? page.items : []
      if (preferredId && requestedScope === 'session' && !list.some((item) => item.id === preferredId)) {
        page = await listRunTraces({ ...query, conversationId: '' })
        if (seq !== listSeq) return
        list = Array.isArray(page?.items) ? page.items : []
        if (list.some((item) => item.id === preferredId)) scope.value = 'all'
      }
      runs.value = list
      runsTotal.value = Number(page?.total) || list.length
      runsHasMore.value = page?.hasMore === true
      const preferred = runs.value.find((item) => item.id === (preferredId || selectedId.value))
      const visible = filteredRuns.value
      const target = visible.some((item) => item.id === preferred?.id) ? preferred.id : visible[0]?.id || ''
      selectedId.value = target
      if (!target) trace.value = null
      succeeded = true
    } catch (error) {
      if (seq !== listSeq) return
      runs.value = []
      runsTotal.value = 0
      runsHasMore.value = false
      listError.value = error?.message || t('加载运行轨迹失败')
    } finally {
      if (seq === listSeq) loading.value = false
    }
    if (seq === listSeq && succeeded && selectedId.value) await loadTrace(selectedId.value)
  }

  async function loadMoreRuns() {
    if (loadingMore.value || !runsHasMore.value) return
    const seq = ++moreSeq
    const query = runQuery({ offset: runs.value.length })
    loadingMore.value = true
    listError.value = ''
    try {
      const page = await listRunTraces(query)
      if (seq !== moreSeq) return
      const list = Array.isArray(page?.items) ? page.items : []
      const seen = new Set(runs.value.map((item) => item.id))
      runs.value = [...runs.value, ...list.filter((item) => !seen.has(item.id))]
      runsTotal.value = Number(page?.total) || runsTotal.value
      runsHasMore.value = page?.hasMore === true
    } catch (error) {
      if (seq !== moreSeq) return
      listError.value = error?.message || t('加载运行轨迹失败')
    } finally {
      if (seq === moreSeq) loadingMore.value = false
    }
  }

  function selectRun(id) {
    selectedId.value = id
    void loadTrace(id)
  }

  const {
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
  } = useRunTraceExport({ selectedId, detailError, exportNote, terminationLabel })

  watch(
    () => props.conversationId,
    (next, prev) => {
      if (next === prev || scope.value !== 'session') return
      resetTraceSelection()
      loadRuns()
    }
  )

  onMounted(() => {
    loadRuns(props.focusRunId)
  })

  return {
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
  }
}
