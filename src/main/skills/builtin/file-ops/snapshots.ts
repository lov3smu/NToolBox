// 回滚快照：写/移/删等修改操作在落盘前按原顺序记录，供 agent 快照恢复使用。

export async function recordSnapshots(context, targets) {
  if (!context.snapshots) return []
  const records = []
  for (const target of targets) {
    records.push(await context.snapshots.record(target))
  }
  return records
}
