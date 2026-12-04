import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { log } from '../utils/index.js'
import { getLogDir } from '../utils/path.js'
import { getConfig, getLastConfigError } from './config.js'
import { getStorageStats } from './storageStats.js'
import { getStorage } from './sqlite/index.js'
import { getMcpServerStatus } from './mcpServer.js'
import { getCliServerStatus } from './cliServer.js'
import { listScheduledTasks } from './scheduledTasks.js'
import { initSkills, getSkills } from './extensions/skills.js'
import { getInstalledPlugins } from './extensions/plugins.js'
import { buildCredentialOverview } from '../../shared/credentialOverview.js'
import { buildDiagnosticsReport, formatDiagnosticsText, tailLogLines } from '../../shared/diagnostics.js'
import { t } from './i18n.js'

function pad(value) {
  return String(value).padStart(2, '0')
}

export function defaultDiagnosticsFileName(date = new Date()) {
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `ntoolbox-diagnostics-${stamp}.txt`
}

async function readLogTail() {
  try {
    const content = await fs.promises.readFile(path.join(getLogDir(), 'main.log'), 'utf8')
    return tailLogLines(content)
  } catch {
    return ''
  }
}

async function collectExtensionCounts(config) {
  let skills = 0
  let plugins = 0
  try {
    await initSkills()
    skills = getSkills().length
  } catch (error) {
    log.warn('诊断：读取技能列表失败:', error.message)
  }
  try {
    plugins = (await getInstalledPlugins()).length
  } catch (error) {
    log.warn('诊断：读取插件列表失败:', error.message)
  }
  const servers = Array.isArray(config.extensions?.mcp_servers) ? config.extensions.mcp_servers : []
  const disabledSkills = Array.isArray(config.extensions?.disabled_skills) ? config.extensions.disabled_skills : []
  const aiGroup = buildCredentialOverview(config).groups.find((group) => group.id === 'ai')
  return {
    skills,
    plugins,
    connectors: servers.length,
    disabledSkills: disabledSkills.length,
    configuredProviders: aiGroup ? aiGroup.items.length : 0
  }
}

async function readDatabaseIntegrity() {
  try {
    const db = await getStorage()
    const rows = await db.all('PRAGMA quick_check')
    const value = rows?.[0] ? String(Object.values(rows[0])[0] || '') : ''
    return value || 'unknown'
  } catch (error) {
    log.warn('诊断：数据库完整性检查失败:', error.message)
    return 'unavailable'
  }
}

async function collectSelfChecks(config) {
  const proxy = config?.network?.proxy || {}
  const marketSources = config?.network?.market_sources || {}
  const checks = {
    databaseIntegrity: await readDatabaseIntegrity(),
    proxyMode: typeof proxy.mode === 'string' ? proxy.mode : 'system',
    marketSources: Object.values(marketSources).filter((value) => typeof value === 'string' && value.trim().length > 0)
      .length,
    mcpServer: 'disabled',
    mcpPort: 0,
    cliServer: 'stopped',
    scheduledTasks: 0
  }

  try {
    const status = getMcpServerStatus()
    checks.mcpPort = Number(status?.port) || 0
    if (!status?.enabled) checks.mcpServer = 'disabled'
    else if (status.running) checks.mcpServer = 'running'
    else if (status.error) checks.mcpServer = 'error'
    else checks.mcpServer = 'stopped'
  } catch (error) {
    log.warn('诊断：读取 MCP Server 状态失败:', error.message)
    checks.mcpServer = 'unavailable'
  }

  try {
    checks.cliServer = getCliServerStatus().running ? 'running' : 'stopped'
  } catch (error) {
    log.warn('诊断：读取 CLI 服务状态失败:', error.message)
    checks.cliServer = 'unavailable'
  }

  try {
    const result = await listScheduledTasks()
    checks.scheduledTasks = Array.isArray(result?.tasks) ? result.tasks.length : 0
  } catch (error) {
    log.warn('诊断：读取计划任务失败:', error.message)
  }

  return checks
}

export async function collectDiagnostics() {
  const config = getConfig()
  const [storage, logTail, extensionCounts, checks] = await Promise.all([
    getStorageStats(),
    readLogTail(),
    collectExtensionCounts(config),
    collectSelfChecks(config)
  ])
  return buildDiagnosticsReport({
    app: {
      version: app.getVersion(),
      electron: process.versions.electron || '',
      node: process.versions.node || '',
      chrome: process.versions.chrome || '',
      platform: process.platform,
      arch: process.arch
    },
    config,
    configError: getLastConfigError(),
    storage,
    extensions: extensionCounts,
    checks,
    logTail,
    homeDir: app.getPath('home')
  })
}

export async function exportDiagnostics(filePath) {
  try {
    const report = await collectDiagnostics()
    await fs.promises.writeFile(filePath, formatDiagnosticsText(report), 'utf8')
    return { success: true, filePath }
  } catch (error) {
    log.error('导出诊断信息失败:', error)
    return { success: false, error: t('导出诊断信息失败：{p0}', { p0: error.message }) }
  }
}
