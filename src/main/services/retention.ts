import fs from 'node:fs'
import path from 'node:path'
import { log } from '../utils'
import { getDataDir } from '../utils/path'
import { getConfig } from './config'
import { normalizeRetentionConfig } from '../../shared/retention'
import { pruneChatSessions } from './sqlite/chatRepository'
import { pruneAiUsageEvents } from './sqlite/aiUsageRepository'
import { pruneClipboardEntriesBefore } from './sqlite/clipboardRepository'
import { pruneAuditRecordsBefore } from './sqlite/auditRepository'
import { pruneRunTraces } from './sqlite/runTraceRepository'
import { pruneArtifacts } from './sqlite/artifactRepository'
import { pruneWorkOutputs } from './sqlite/workOutputRepository'
import { pruneActivityEventsBefore } from './activity'

const DAY_MS = 24 * 60 * 60 * 1000

async function pruneDirectory(root, cutoff, { directories = false } = {}) {
  let count = 0
  const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (directories ? !entry.isDirectory() : !entry.isFile()) continue
    const target = path.join(root, entry.name)
    const stat = await fs.promises.stat(target).catch(() => null)
    if (!stat || stat.mtimeMs >= cutoff) continue
    await fs.promises.rm(target, { recursive: directories, force: true }).catch(() => {})
    count += 1
  }
  return count
}

// 智能体运行轨迹/工具结果/文件快照：清理过期文件并同步索引表
async function pruneAgentArtifacts(cutoff) {
  const root = getDataDir()
  const [traces, results, snapshots] = await Promise.all([
    pruneDirectory(path.join(root, 'agent', 'runs'), cutoff),
    pruneDirectory(path.join(root, 'agent', 'results'), cutoff),
    pruneDirectory(path.join(root, 'agent', 'snapshots'), cutoff, { directories: true })
  ])
  await Promise.all([pruneRunTraces(cutoff), pruneArtifacts(cutoff)])
  return traces + results + snapshots
}

export async function applyRetentionPolicy({ now = Date.now() } = {}) {
  const retention = normalizeRetentionConfig(getConfig().app?.retention)
  const report: any = {
    chatSessions: 0,
    activityEvents: 0,
    usageEvents: 0,
    clipboardEntries: 0,
    agentArtifacts: 0,
    auditRecords: 0,
    workOutputs: 0,
    settings: retention
  }

  if (retention.chat_days > 0) {
    report.chatSessions = await pruneChatSessions(now - retention.chat_days * DAY_MS).catch((error) => {
      log.warn('清理过期会话失败:', error.message)
      return 0
    })
  }

  if (retention.activity_days > 0) {
    report.activityEvents = await pruneActivityEventsBefore(now - retention.activity_days * DAY_MS).catch((error) => {
      log.warn('清理过期活动记录失败:', error.message)
      return 0
    })
  }

  report.usageEvents = await pruneAiUsageEvents({ retentionDays: retention.usage_days, now }).catch((error) => {
    log.warn('清理过期 AI 用量记录失败:', error.message)
    return 0
  })

  if (retention.clipboard_days > 0) {
    report.clipboardEntries = await pruneClipboardEntriesBefore(now - retention.clipboard_days * DAY_MS).catch(
      (error) => {
        log.warn('清理过期剪贴板历史失败:', error.message)
        return 0
      }
    )
  }

  if (retention.agent_days > 0) {
    report.agentArtifacts = await pruneAgentArtifacts(now - retention.agent_days * DAY_MS).catch((error) => {
      log.warn('清理过期智能体运行数据失败:', error.message)
      return 0
    })
  }

  if (retention.audit_days > 0) {
    report.auditRecords = await pruneAuditRecordsBefore(now - retention.audit_days * DAY_MS).catch((error) => {
      log.warn('清理过期数据库审计记录失败:', error.message)
      return 0
    })
  }

  report.workOutputs = await pruneWorkOutputs({ now }).catch((error) => {
    log.warn('清理过期运行产物失败:', error.message)
    return 0
  })

  return report
}
