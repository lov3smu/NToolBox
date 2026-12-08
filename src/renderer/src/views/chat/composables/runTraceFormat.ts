// 运行轨迹的纯格式化辅助：按日分组、时间/工作区展示与步骤进度条几何，不依赖 Vue 与组件状态
export function dayStart(offset = 0) {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - offset)
  return date.getTime()
}

export function groupFor(timestamp) {
  const value = Number(timestamp) || 0
  if (!value) return 'earlier'
  if (value >= dayStart(0)) return 'today'
  if (value >= dayStart(1)) return 'yesterday'
  return 'earlier'
}

export function groupRunsByDay(runs, labels) {
  const order = ['today', 'yesterday', 'earlier']
  const buckets = new Map(order.map((key) => [key, []]))
  for (const run of runs) buckets.get(groupFor(run.startedAt)).push(run)
  return order
    .filter((key) => buckets.get(key).length)
    .map((key) => ({ key, label: labels[key], runs: buckets.get(key) }))
}

export function formatTime(timestamp) {
  const value = Number(timestamp) || 0
  if (!value) return '—'
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

export function workspaceName(value) {
  const parts = String(value || '')
    .split(/[\\/]/)
    .filter(Boolean)
  return parts[parts.length - 1] || ''
}

export function planText(step) {
  return typeof step === 'string' ? step : step?.text || ''
}

export function planState(step) {
  return (step && typeof step === 'object' && step.state) || 'pending'
}

export function stepBarWidth(step, longest) {
  const value = Number(step.duration) || 0
  if (!longest || !value) return '4px'
  return `${Math.max(4, Math.round((value / longest) * 100))}%`
}
