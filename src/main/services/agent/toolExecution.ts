// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { toolWriteScope } from './toolPolicy'

const READ_PARALLEL_MAX = 8

export function toolConcurrencyLimit(scopes, configured) {
  const base = Math.max(1, Math.floor(Number(configured)) || 1)
  const readOnly = scopes.length > 0 && scopes.every((scope) => scope.level === 'read')
  return readOnly ? Math.min(READ_PARALLEL_MAX, Math.max(base, base * 2)) : base
}

export async function runToolCalls(tasks, configuredLimit, worker) {
  if (!Array.isArray(tasks) || tasks.length === 0) return

  const scopes = tasks.map((task) => toolWriteScope(task.name, task.args || {}))
  const limit = toolConcurrencyLimit(scopes, configuredLimit)
  const pending = new Set(tasks.map((_, index) => index))
  const locks = new Map<any, any>()
  let running = 0
  let settled = 0
  let failure = null

  const hold = (key, scope) => {
    const entry = locks.get(key) || { read: 0, write: 0 }
    if (scope.level === 'read') entry.read += 1
    else entry.write += 1
    locks.set(key, entry)
  }

  const release = (scope) => {
    for (const key of scope.keys) {
      const entry = locks.get(key)
      if (!entry) continue
      if (scope.level === 'read') entry.read -= 1
      else entry.write -= 1
      if (entry.read <= 0 && entry.write <= 0) locks.delete(key)
    }
  }

  const canRun = (scope) => {
    const wildcard = locks.get('*')
    if (wildcard && wildcard.write > 0) return false
    if (scope.wildcard) return running === 0
    for (const key of scope.keys) {
      const held = locks.get(key)
      if (!held) continue
      if (held.write > 0) return false
      if (scope.level !== 'read' && held.read > 0) return false
    }
    return true
  }

  const findNext = () => {
    for (const index of pending) {
      if (canRun(scopes[index])) return index
    }
    return -1
  }

  await new Promise((resolve) => {
    const pump = () => {
      while (running < limit) {
        const index = findNext()
        if (index === -1) break
        pending.delete(index)
        running += 1
        const scope = scopes[index]
        for (const key of scope.keys) hold(key, scope)
        Promise.resolve()
          .then(() => worker(tasks[index], index))
          .catch((error) => {
            failure = failure || error
          })
          .finally(() => {
            release(scope)
            running -= 1
            settled += 1
            if (settled === tasks.length) resolve()
            else pump()
          })
      }
    }
    pump()
  })

  if (failure) throw failure
}
