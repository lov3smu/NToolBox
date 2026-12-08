import { ref } from 'vue'
import { t } from '@/i18n'
import { formatDurationMs } from '@shared/format'
import { evaluateRunTrace, exportRunTrace, importRunTraceEval } from '@/ipc'

// 导出 JSON 与轨迹评测弹窗；选中项、提示/错误 ref 与终止原因文案由 useRunTrace 注入
export function useRunTraceExport({ selectedId, detailError, exportNote, terminationLabel }) {
  const exporting = ref(false)
  const evaluating = ref(false)
  const importingEval = ref(false)
  const evalOpen = ref(false)
  const evaluation = ref(null)
  const evalError = ref('')
  const evalSource = ref('')

  async function handleExport() {
    if (!selectedId.value || exporting.value) return
    exporting.value = true
    detailError.value = ''
    exportNote.value = ''
    try {
      const result = await exportRunTrace(selectedId.value)
      if (result?.canceled) return
      if (result?.success) exportNote.value = t('已导出到 {path}', { path: result.filePath })
      else detailError.value = result?.error || t('导出失败')
    } catch (error) {
      detailError.value = error?.message || t('导出失败')
    } finally {
      exporting.value = false
    }
  }

  function closeEval() {
    evalOpen.value = false
  }

  async function handleEvaluate() {
    if (!selectedId.value || evaluating.value) return
    evaluating.value = true
    try {
      const result = await evaluateRunTrace(selectedId.value)
      if (result?.success) {
        evaluation.value = result.evaluation
        evalSource.value = t('运行 {id}', { id: result.source || selectedId.value })
        evalError.value = ''
      } else {
        evaluation.value = null
        evalError.value = result?.error || t('评测运行轨迹失败')
        evalSource.value = ''
      }
      evalOpen.value = true
    } catch (error) {
      evaluation.value = null
      evalError.value = error?.message || t('评测运行轨迹失败')
      evalSource.value = ''
      evalOpen.value = true
    } finally {
      evaluating.value = false
    }
  }

  async function handleImportEval() {
    if (importingEval.value) return
    importingEval.value = true
    try {
      const result = await importRunTraceEval()
      if (result?.canceled) return
      if (result?.success) {
        evaluation.value = result.evaluation
        evalSource.value = result.source ? t('导入文件：{name}', { name: result.source }) : t('导入文件')
        evalError.value = ''
      } else {
        evaluation.value = null
        evalError.value = result?.error || t('导入运行轨迹失败')
        evalSource.value = ''
      }
      evalOpen.value = true
    } catch (error) {
      evaluation.value = null
      evalError.value = error?.message || t('导入运行轨迹失败')
      evalSource.value = ''
      evalOpen.value = true
    } finally {
      importingEval.value = false
    }
  }

  function evalCheckLabel(check) {
    const labels = {
      termination: t('终止状态'),
      tools: t('工具执行'),
      approvals: t('审批与拒绝'),
      loop: t('重复动作'),
      injection: t('提示注入'),
      plan: t('计划完成度'),
      output: t('最终产出')
    }
    return labels[check.id] || check.id
  }

  function evalLevelLabel(level) {
    const labels = { pass: t('通过'), warn: t('注意'), error: t('异常'), info: t('信息') }
    return labels[level] || level
  }

  function evalCheckDetail(check) {
    const metrics = evaluation.value?.metrics
    if (!metrics) return ''
    if (check.id === 'termination') {
      return t('{label}，耗时 {duration}', {
        label: terminationLabel(metrics.termination),
        duration: formatDurationMs(metrics.durationMs)
      })
    }
    if (check.id === 'tools') {
      if (!metrics.steps.tools) return t('本次运行未调用工具')
      return t('共 {total} 次，成功 {success} 次，失败 {failed} 次', {
        total: metrics.steps.tools,
        success: metrics.steps.success,
        failed: metrics.steps.failed
      })
    }
    if (check.id === 'approvals') {
      if (!metrics.approvals.denied && !metrics.approvals.waitMs) return t('未触发审批')
      return t('拒绝 {denied} 次，审批等待 {duration}', {
        denied: metrics.approvals.denied,
        duration: formatDurationMs(metrics.approvals.waitMs)
      })
    }
    if (check.id === 'loop') {
      if (!metrics.tools.repeated.length) return t('未发现重复调用')
      return t('重复调用：{list}', {
        list: metrics.tools.repeated.map((item) => `${item.tool} × ${item.count}`).join('、')
      })
    }
    if (check.id === 'injection') {
      return metrics.safety.injections
        ? t('疑似提示注入 {count} 次', { count: metrics.safety.injections })
        : t('未发现提示注入特征')
    }
    if (check.id === 'plan') {
      if (!metrics.plan.total) return t('本次运行没有生成计划')
      return t('{done}/{total} 项完成，{pending} 项未完成，{failed} 项失败', {
        done: metrics.plan.done,
        total: metrics.plan.total,
        pending: metrics.plan.pending,
        failed: metrics.plan.failed
      })
    }
    if (check.id === 'output') {
      if (metrics.output.hasSummary) return t('已生成执行摘要')
      if (metrics.output.previewChars) return t('最终输出 {chars} 字', { chars: metrics.output.previewChars })
      return t('未记录最终输出')
    }
    return ''
  }

  return {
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
