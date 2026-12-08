// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import fs from 'node:fs'
import path from 'node:path'
import { dialog } from 'electron'
import { t } from '../i18n'
import { evaluateRunTrace as evaluateShared } from '../../../shared/traceEval'
import { readRunTrace } from './runTrace'

const MAX_TRACE_FILE_BYTES = 5 * 1024 * 1024

function evaluateTraceObject(trace, source = '') {
  const result = evaluateShared(trace)
  if (!result.success) return { success: false, error: t('不是有效的运行轨迹文件') }
  return {
    success: true,
    source,
    evaluation: result.evaluation
  }
}

export async function evaluateStoredRunTrace(runId) {
  const loaded = await readRunTrace(runId)
  if (!loaded.success) return loaded
  return evaluateTraceObject(loaded.trace, String(runId || ''))
}

export async function evaluateRunTraceFile(targetPath) {
  try {
    const stat = await fs.promises.stat(targetPath)
    if (stat.size > MAX_TRACE_FILE_BYTES) return { success: false, error: t('轨迹文件超过 5 MB，无法评测') }
    const raw = await fs.promises.readFile(targetPath, 'utf8')
    let trace
    try {
      trace = JSON.parse(raw)
    } catch {
      return { success: false, error: t('轨迹文件不是有效的 JSON') }
    }
    return evaluateTraceObject(trace, path.basename(targetPath))
  } catch (error) {
    return { success: false, error: t('读取轨迹文件失败：{p0}', { p0: error.message }) }
  }
}

export async function pickAndEvaluateRunTrace(parentWindow = null) {
  const options = {
    title: t('导入运行轨迹 JSON 评测'),
    properties: ['openFile'],
    filters: [{ name: t('运行轨迹 JSON'), extensions: ['json'] }]
  }
  const result = parentWindow
    ? await dialog.showOpenDialog(parentWindow, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths?.length) return { canceled: true }
  return evaluateRunTraceFile(result.filePaths[0])
}
