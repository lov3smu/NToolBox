import fs from 'fs'
import path from 'path'
import crypto from 'node:crypto'
import { t } from '../i18n'
import { log } from '../../utils'
import { getDataDir } from '../../utils/path'
import { writeFileAtomic } from '../../utils/atomicFile'
import { isPathWithinBase } from '../../utils/sanitize'
import { getConfig, saveConfig } from '../config'
import { getSkills, getUserSkillsDirectory, initSkills, installSkill, uninstallSkill } from './skills'
import { reloadMcpFromConfig } from './mcp'
import { clearPluginSandboxStorage } from './pluginSandbox'
import { normalizeDisabledSkills } from '../../../shared/skillOverrides'
import {
  normalizePluginCommand,
  normalizePluginManifest,
  normalizePluginModule,
  normalizePluginPanel,
  normalizePluginProvider,
  normalizePluginTemplate,
  PLUGIN_API_VERSION,
  PLUGIN_NAME_PATTERN,
  PLUGIN_PERMISSIONS
} from '../../../shared/pluginBundle'
import { normalizeSandbox } from '../../../shared/pluginSandbox'

const MAX_MCP_SERVERS = 16
const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/

export function getSandboxHash(sandbox, version = '') {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        version: typeof version === 'string' ? version : '',
        sandbox: sandbox || { actions: [], permissions: [] }
      })
    )
    .digest('hex')
}

function normalizeSandboxRecord(raw) {
  const result = normalizeSandbox(raw)
  return result.sandbox || { actions: [], permissions: [] }
}

function getPluginDirectory() {
  return path.join(getDataDir(), 'plugins')
}

function getRegistryPath() {
  return path.join(getDataDir(), 'plugins.json')
}

function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const name = typeof raw.name === 'string' ? raw.name.trim().toLowerCase() : ''
  if (!PLUGIN_NAME_PATTERN.test(name)) return null
  const toNames = (value) =>
    Array.isArray(value)
      ? value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
      : []
  const toContributions = (value, normalize) => (Array.isArray(value) ? value.map(normalize).filter(Boolean) : [])
  const sandbox = normalizeSandboxRecord(raw.sandbox)
  const knownPermissions = new Set(PLUGIN_PERMISSIONS.map((permission) => permission.id))
  const permissions = Array.isArray(raw.permissions)
    ? [...new Set(raw.permissions.filter((item) => typeof item === 'string' && knownPermissions.has(item)))]
    : []
  const apiVersion = Number.isInteger(raw.apiVersion) && raw.apiVersion >= 1 ? raw.apiVersion : PLUGIN_API_VERSION
  return {
    name,
    version: typeof raw.version === 'string' ? raw.version : '',
    apiVersion,
    description: typeof raw.description === 'string' ? raw.description : '',
    author: typeof raw.author === 'string' ? raw.author : '',
    permissions,
    source: typeof raw.source === 'string' ? raw.source : 'local',
    sourcePath: typeof raw.sourcePath === 'string' ? raw.sourcePath : '',
    registry: typeof raw.registry === 'string' ? raw.registry : '',
    installedAt: typeof raw.installedAt === 'string' ? raw.installedAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    enabled: raw.enabled !== false,
    skills: toNames(raw.skills),
    connectors: toNames(raw.connectors),
    connectorStates:
      raw.connectorStates && typeof raw.connectorStates === 'object' && !Array.isArray(raw.connectorStates)
        ? Object.fromEntries(Object.entries(raw.connectorStates).filter(([, value]) => typeof value === 'boolean'))
        : {},
    commands: toContributions(raw.commands, normalizePluginCommand),
    templates: toContributions(raw.templates, normalizePluginTemplate),
    panels: toContributions(raw.panels, normalizePluginPanel),
    modules: toContributions(raw.modules, normalizePluginModule),
    providers: toContributions(raw.providers, normalizePluginProvider),
    sandbox,
    approvedSandbox: typeof raw.approvedSandbox === 'string' ? raw.approvedSandbox : '',
    approvedAt: typeof raw.approvedAt === 'string' ? raw.approvedAt : ''
  }
}

async function readRegistry() {
  try {
    const content = await fs.promises.readFile(getRegistryPath(), 'utf8')
    const parsed = JSON.parse(content)
    const list = Array.isArray(parsed?.plugins) ? parsed.plugins : []
    return list.map(normalizeRecord).filter(Boolean)
  } catch (error) {
    if (error.code !== 'ENOENT') log.error('读取插件注册表失败:', error)
    return []
  }
}

async function writeRegistry(records) {
  const registryPath = getRegistryPath()
  await fs.promises.mkdir(path.dirname(registryPath), { recursive: true, mode: 0o700 })
  await writeFileAtomic(registryPath, JSON.stringify({ plugins: records }, null, 2), 'utf8')
}

function getMcpServers() {
  const servers = getConfig().extensions?.mcp_servers
  return Array.isArray(servers) ? servers : []
}

function getPluginBackupDirectory(name) {
  return path.join(getPluginDirectory(), '.backups', name)
}

async function backupPlugin(record) {
  const backupDir = getPluginBackupDirectory(record.name)
  await fs.promises.rm(backupDir, { recursive: true, force: true })
  await fs.promises.mkdir(backupDir, { recursive: true })
  const bundleTarget = path.join(getPluginDirectory(), record.name)
  if (fs.existsSync(bundleTarget)) {
    await copyDirectory(bundleTarget, path.join(backupDir, 'bundle'))
  }
  const installed = new Map(getSkills().map((skill) => [skill.name, skill]))
  const skillsDir = path.join(backupDir, 'skills')
  for (const skillName of record.skills) {
    const skill: any = installed.get(skillName)
    if (skill?.path && isPathWithinBase(skill.path, getUserSkillsDirectory())) {
      await copyDirectory(skill.path, path.join(skillsDir, skillName))
    }
  }
  const connectors = getMcpServers().filter((server) => record.connectors.includes(server?.name))
  await writeFileAtomic(path.join(backupDir, 'record.json'), JSON.stringify(record, null, 2), 'utf8')
  await writeFileAtomic(path.join(backupDir, 'connectors.json'), JSON.stringify(connectors, null, 2), 'utf8')
}

async function readBackedUpConnectors(name) {
  try {
    const parsed = JSON.parse(
      await fs.promises.readFile(path.join(getPluginBackupDirectory(name), 'connectors.json'), 'utf8')
    )
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function restorePluginFiles(record) {
  const backupDir = getPluginBackupDirectory(record.name)
  const installed = new Set(getSkills().map((skill) => skill.name))
  for (const skillName of record.skills) {
    if (installed.has(skillName)) await uninstallSkill(skillName).catch(() => {})
    const source = path.join(backupDir, 'skills', skillName)
    if (fs.existsSync(source)) await installSkill(source, { overwrite: true }).catch(() => {})
  }
  const connectors = await readBackedUpConnectors(record.name)
  const foreign = getMcpServers().filter((server) => !record.connectors.includes(server?.name))
  await saveConfig({
    extensions: { mcp_servers: [...foreign, ...connectors] }
  }).catch(() => {})
  await refreshMcpQuietly()
  const bundleTarget = path.join(getPluginDirectory(), record.name)
  const backupBundle = path.join(backupDir, 'bundle')
  if (fs.existsSync(backupBundle)) {
    await fs.promises.rm(bundleTarget, { recursive: true, force: true }).catch(() => {})
    await copyDirectory(backupBundle, bundleTarget).catch(() => {})
  }
}

export async function getPluginBackupInfo(name) {
  try {
    const content = await fs.promises.readFile(path.join(getPluginBackupDirectory(name), 'record.json'), 'utf8')
    const record = JSON.parse(content)
    return {
      version: typeof record?.version === 'string' ? record.version : '',
      backedUpAt: record?.updatedAt || record?.installedAt || ''
    }
  } catch {
    return null
  }
}

async function copyDirectory(source, target) {
  const entries = await fs.promises.readdir(source, { withFileTypes: true })
  await fs.promises.mkdir(target, { recursive: true })
  for (const entry of entries) {
    if (entry.name === 'node_modules') continue
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)
    if (entry.isDirectory()) {
      await copyDirectory(from, to)
    } else if (entry.isFile()) {
      await fs.promises.copyFile(from, to)
    }
  }
}

async function readSkillManifest(skillDirectory) {
  const manifestPath = path.join(skillDirectory, 'skill.json')
  const content = await fs.promises.readFile(manifestPath, 'utf8')
  const definition = JSON.parse(content)
  const name = typeof definition?.name === 'string' ? definition.name.trim() : ''
  if (!SKILL_NAME_PATTERN.test(name)) {
    throw new Error(t('技能包 {p0} 的 name 字段无效', { p0: manifestPath }))
  }
  return {
    name,
    version: typeof definition?.version === 'string' ? definition.version : '',
    path: skillDirectory
  }
}

async function refreshMcpQuietly() {
  try {
    await reloadMcpFromConfig()
  } catch (error) {
    log.warn('插件安装后刷新连接器失败:', error?.message || error)
  }
}

export { getPluginDirectory }

export async function getInstalledPlugins() {
  const records = await readRegistry()
  const skillNames = new Set(getSkills().map((skill) => skill.name))
  const mcpServers = getConfig().extensions?.mcp_servers
  const configured = new Set((Array.isArray(mcpServers) ? mcpServers : []).map((server) => server?.name))

  return records
    .map((record) => ({
      ...record,
      path: path.join(getPluginDirectory(), record.name),
      missingSkills: record.skills.filter((name) => !skillNames.has(name)),
      missingConnectors: record.connectors.filter((name) => !configured.has(name)),
      sandboxApproved:
        Boolean(record.sandbox.actions.length) &&
        record.approvedSandbox === getSandboxHash(record.sandbox, record.version),
      canRollback: fs.existsSync(path.join(getPluginBackupDirectory(record.name), 'record.json')),
      canUninstall: true
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function getPluginRecords() {
  return await readRegistry()
}

export async function getPluginRecord(name) {
  const records = await readRegistry()
  return records.find((record) => record.name === name) || null
}

export async function approvePluginSandbox(name, hash) {
  const records = await readRegistry()
  const record = records.find((item) => item.name === name)
  if (!record) return false
  record.approvedSandbox = hash
  record.approvedAt = new Date().toISOString()
  await writeRegistry(records)
  return true
}

export async function installPluginBundle(
  pluginDirectory,
  { source = 'local', overwrite = false, registry = '' } = {}
) {
  let root
  try {
    root = path.resolve(pluginDirectory)
    const stat = await fs.promises.stat(root)
    if (!stat.isDirectory()) {
      return { success: false, error: t('插件路径必须是一个目录') }
    }
  } catch {
    return { success: false, error: t('插件目录不存在：{p0}', { p0: pluginDirectory }) }
  }

  let manifest
  try {
    const content = await fs.promises.readFile(path.join(root, 'plugin.json'), 'utf8')
    const result = normalizePluginManifest(JSON.parse(content))
    if (result.error) return { success: false, error: result.error }
    manifest = result.manifest
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { success: false, error: t('插件目录缺少 plugin.json 定义文件') }
    }
    if (error instanceof SyntaxError) {
      return { success: false, error: t('plugin.json 无法解析') }
    }
    return { success: false, error: error.message }
  }

  await initSkills()

  const records = await readRegistry()
  const existingRecord = records.find((record) => record.name === manifest.name) || null
  if (existingRecord && !overwrite) {
    return { success: false, error: t('插件 {p0} 已安装，请先卸载', { p0: manifest.name }) }
  }

  const bundleTarget = path.join(getPluginDirectory(), manifest.name)
  if (!existingRecord && fs.existsSync(bundleTarget)) {
    return { success: false, error: t('插件目录已存在：{p0}', { p0: bundleTarget }) }
  }

  const ownSkills = new Set(existingRecord?.skills || [])
  const ownConnectors = new Set(existingRecord?.connectors || [])

  const existingSkills = new Map(getSkills().map((skill) => [skill.name, skill]))
  const skills: any[] = []
  for (const relativePath of manifest.skills) {
    const skillDirectory = path.resolve(root, relativePath)
    if (!isPathWithinBase(skillDirectory, root)) {
      return { success: false, error: t('插件技能路径越界：{p0}', { p0: relativePath }) }
    }
    try {
      const stat = await fs.promises.stat(skillDirectory)
      if (!stat.isDirectory()) {
        return { success: false, error: t('插件技能路径不是目录：{p0}', { p0: relativePath }) }
      }
    } catch {
      return { success: false, error: t('插件技能目录不存在：{p0}', { p0: relativePath }) }
    }
    try {
      skills.push(await readSkillManifest(skillDirectory))
    } catch (error) {
      return { success: false, error: error.message }
    }
  }
  const skillNameSet = new Set<any>()
  for (const skill of skills) {
    if (skillNameSet.has(skill.name)) {
      return { success: false, error: t('插件内技能名称重复：{p0}', { p0: skill.name }) }
    }
    skillNameSet.add(skill.name)
    const existing: any = existingSkills.get(skill.name)
    if (existing && !ownSkills.has(skill.name)) {
      return {
        success: false,
        error:
          existing.type === 'builtin'
            ? t('技能 {p0} 与内置技能冲突', { p0: skill.name })
            : t('技能 {p0} 已存在，请先卸载', { p0: skill.name })
      }
    }
  }

  const currentServers = getMcpServers()
  const currentNames = new Set(currentServers.map((server) => server?.name))
  const nextConnectors: any[] = []
  for (const connector of manifest.connectors) {
    if (currentNames.has(connector.name) && !ownConnectors.has(connector.name)) {
      return { success: false, error: t('连接器 {p0} 已存在，请先重命名或删除', { p0: connector.name }) }
    }
    const previous = currentServers.find((server) => server?.name === connector.name)
    // 新连接器默认停用，避免安装插件时静默启动任意命令；更新时沿用用户已启用的状态
    nextConnectors.push(
      previous && ownConnectors.has(connector.name)
        ? { ...connector, enabled: previous.enabled !== false }
        : { ...connector, enabled: false }
    )
    currentNames.add(connector.name)
  }
  const otherServers = currentServers.filter((server) => !ownConnectors.has(server?.name))
  if (otherServers.length + nextConnectors.length > MAX_MCP_SERVERS) {
    return { success: false, error: t('连接器总数不能超过 {p0} 个', { p0: MAX_MCP_SERVERS }) }
  }

  const installedSkills: any[] = []
  const stagingTarget = path.join(getPluginDirectory(), `.staging-${manifest.name}-${Date.now()}`)
  const replacesConnectors = Boolean(manifest.connectors.length || ownConnectors.size)
  const currentDisabledSkills = normalizeDisabledSkills(getConfig().extensions?.disabled_skills)
  let configSaved = false
  let backupCreated = false
  try {
    if (existingRecord) {
      await backupPlugin(existingRecord)
      backupCreated = true
    }
    await copyDirectory(root, stagingTarget)
    for (const skill of manifest.skills) {
      const result = await installSkill(path.join(stagingTarget, skill), { overwrite: Boolean(existingRecord) })
      if (!result.success) {
        throw new Error(result.error || t('安装技能 {p0} 失败', { p0: skill }))
      }
      installedSkills.push(result.name)
    }

    const nextSkillNames = new Set(installedSkills)
    const removedSkills: string[] = []
    for (const skillName of existingRecord?.skills || []) {
      if (nextSkillNames.has(skillName)) continue
      await uninstallSkill(skillName).catch(() => {})
      removedSkills.push(skillName)
    }
    const disabledSet = new Set(currentDisabledSkills)
    let disabledChanged = false
    if (existingRecord?.enabled === false) {
      for (const skillName of installedSkills) {
        if (disabledSet.has(skillName)) continue
        disabledSet.add(skillName)
        disabledChanged = true
      }
    }

    const extensionsPatch: any = {}
    if (replacesConnectors) extensionsPatch.mcp_servers = [...otherServers, ...nextConnectors]
    if (disabledChanged) extensionsPatch.disabled_skills = [...disabledSet]
    if (Object.keys(extensionsPatch).length) {
      const saved = await saveConfig({ extensions: extensionsPatch })
      if (!saved) throw new Error(t('保存插件配置失败'))
      configSaved = true
    }

    await fs.promises.rm(bundleTarget, { recursive: true, force: true }).catch(() => {})
    await fs.promises.rename(stagingTarget, bundleTarget)

    const record = {
      name: manifest.name,
      version: manifest.version,
      apiVersion: manifest.apiVersion,
      description: manifest.description,
      author: manifest.author,
      permissions: manifest.permissions,
      source,
      sourcePath: source === 'local' ? root : existingRecord?.sourcePath || '',
      registry: typeof registry === 'string' ? registry : '',
      installedAt: existingRecord?.installedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      enabled: existingRecord?.enabled !== false,
      skills: installedSkills,
      connectors: manifest.connectors.map((connector) => connector.name),
      connectorStates: existingRecord?.connectorStates || {},
      commands: manifest.commands,
      templates: manifest.templates,
      panels: manifest.panels,
      modules: manifest.modules,
      providers: manifest.providers,
      sandbox: manifest.sandbox,
      approvedSandbox: existingRecord?.approvedSandbox || '',
      approvedAt: existingRecord?.approvedAt || ''
    }
    const nextRecords = existingRecord
      ? records.map((item) => (item.name === manifest.name ? record : item))
      : [...records, record]
    await writeRegistry(nextRecords)

    if (replacesConnectors) await refreshMcpQuietly()

    log.info(
      `${existingRecord ? '更新' : '安装'}插件: ${manifest.name}（技能 ${installedSkills.length}，连接器 ${manifest.connectors.length}）`
    )
    return {
      success: true,
      name: manifest.name,
      version: manifest.version,
      apiVersion: manifest.apiVersion,
      permissions: manifest.permissions,
      updated: Boolean(existingRecord),
      skills: installedSkills,
      connectors: record.connectors,
      commands: manifest.commands.length,
      templates: manifest.templates.length,
      panels: manifest.panels.length,
      modules: manifest.modules.length,
      providers: manifest.providers.length,
      sandboxActions: manifest.sandbox.actions.length,
      removedSkills,
      path: bundleTarget,
      source
    }
  } catch (error) {
    await fs.promises.rm(stagingTarget, { recursive: true, force: true }).catch(() => {})
    if (backupCreated) {
      const previousSkills = new Set(existingRecord?.skills || [])
      for (const skillName of installedSkills) {
        if (!previousSkills.has(skillName)) await uninstallSkill(skillName).catch(() => {})
      }
      await restorePluginFiles(existingRecord)
      await writeRegistry(records).catch(() => {})
      if (configSaved) {
        await saveConfig({ extensions: { disabled_skills: currentDisabledSkills } }).catch(() => {})
      }
    } else {
      for (const name of installedSkills) {
        await uninstallSkill(name).catch(() => {})
      }
      if (configSaved) {
        await saveConfig({
          extensions: { mcp_servers: currentServers, disabled_skills: currentDisabledSkills }
        }).catch(() => {})
        await refreshMcpQuietly()
      }
    }
    log.error(`${existingRecord ? '更新' : '安装'}插件失败:`, error.message)
    return { success: false, error: error.message }
  }
}

export async function uninstallPlugin(name) {
  const records = await readRegistry()
  const record = records.find((item) => item.name === name)
  if (!record) {
    return { success: false, error: t('插件 {p0} 不存在', { p0: name }) }
  }

  const removedSkills: any[] = []
  const failedSkills: any[] = []
  for (const skillName of record.skills) {
    const result = await uninstallSkill(skillName)
    if (result.success) removedSkills.push(skillName)
    else failedSkills.push(skillName)
  }

  const currentServers = Array.isArray(getConfig().extensions?.mcp_servers) ? getConfig().extensions?.mcp_servers : []
  const removedConnectors = currentServers
    .filter((server) => record.connectors.includes(server?.name))
    .map((server) => server.name)
  if (removedConnectors.length) {
    const saved = await saveConfig({
      extensions: { mcp_servers: currentServers.filter((server) => !record.connectors.includes(server?.name)) }
    })
    if (!saved) {
      return { success: false, error: t('移除连接器配置失败') }
    }
    await refreshMcpQuietly()
  }

  const bundleTarget = path.join(getPluginDirectory(), record.name)
  if (isPathWithinBase(bundleTarget, getPluginDirectory())) {
    await fs.promises.rm(bundleTarget, { recursive: true, force: true }).catch(() => {})
  }
  await fs.promises.rm(getPluginBackupDirectory(record.name), { recursive: true, force: true }).catch(() => {})
  await clearPluginSandboxStorage(record.name)

  await writeRegistry(records.filter((item) => item.name !== name))
  log.info(`卸载插件: ${name}（技能 ${removedSkills.length}，连接器 ${removedConnectors.length}）`)

  return {
    success: true,
    name,
    removedSkills,
    removedConnectors,
    failedSkills
  }
}

export async function setPluginEnabled(name, enabled) {
  const records = await readRegistry()
  const record = records.find((item) => item.name === name)
  if (!record) {
    return { success: false, error: t('插件 {p0} 不存在', { p0: name }) }
  }
  const active = enabled !== false
  if (record.enabled === active) return { success: true, name, enabled: active }

  const currentServers = getMcpServers()
  if (!active) {
    const states = { ...(record.connectorStates || {}) }
    for (const server of currentServers) {
      if (record.connectors.includes(server?.name)) states[server.name] = server.enabled !== false
    }
    record.connectorStates = states
  }
  record.enabled = active
  await writeRegistry(records)

  const disabled = new Set(normalizeDisabledSkills(getConfig().extensions?.disabled_skills))
  for (const skillName of record.skills) {
    if (active) disabled.delete(skillName)
    else disabled.add(skillName)
  }
  const servers = currentServers.map((server) => {
    if (!record.connectors.includes(server?.name)) return server
    if (!active) return { ...server, enabled: false }
    return { ...server, enabled: record.connectorStates?.[server.name] !== false }
  })
  const saved = await saveConfig({ extensions: { disabled_skills: [...disabled], mcp_servers: servers } })
  if (!saved) {
    record.enabled = !active
    await writeRegistry(records).catch(() => {})
    return { success: false, error: t('保存插件状态失败') }
  }
  await refreshMcpQuietly()
  log.info(`${active ? '启用' : '停用'}插件: ${name}`)
  return { success: true, name, enabled: active }
}

export async function rollbackPlugin(name) {
  const records = await readRegistry()
  const current = records.find((record) => record.name === name)
  if (!current) {
    return { success: false, error: t('插件 {p0} 不存在', { p0: name }) }
  }

  const backupDir = getPluginBackupDirectory(name)
  let backupRecord
  try {
    const content = await fs.promises.readFile(path.join(backupDir, 'record.json'), 'utf8')
    backupRecord = normalizeRecord(JSON.parse(content))
  } catch {
    backupRecord = null
  }
  if (!backupRecord) {
    return { success: false, error: t('插件 {p0} 没有可回滚的版本', { p0: name }) }
  }

  for (const skillName of current.skills) {
    await uninstallSkill(skillName).catch(() => {})
  }
  const restoredSkills: any[] = []
  for (const skillName of backupRecord.skills) {
    const source = path.join(backupDir, 'skills', skillName)
    if (!fs.existsSync(source)) continue
    const result = await installSkill(source, { overwrite: true })
    if (result.success) restoredSkills.push(skillName)
    else log.warn(`回滚插件 ${name} 时恢复技能 ${skillName} 失败:`, result.error)
  }

  const connectors = await readBackedUpConnectors(name)
  const foreign = getMcpServers().filter(
    (server) => !current.connectors.includes(server?.name) && !backupRecord.connectors.includes(server?.name)
  )
  const restoredEnabled = current.enabled !== false
  const disabledSet = new Set(normalizeDisabledSkills(getConfig().extensions?.disabled_skills))
  for (const skillName of backupRecord.skills) {
    if (restoredEnabled) disabledSet.delete(skillName)
    else disabledSet.add(skillName)
  }
  const saved = await saveConfig({
    extensions: { mcp_servers: [...foreign, ...connectors], disabled_skills: [...disabledSet] }
  })
  if (!saved) {
    return { success: false, error: t('恢复连接器配置失败') }
  }
  await refreshMcpQuietly()

  const bundleTarget = path.join(getPluginDirectory(), name)
  const backupBundle = path.join(backupDir, 'bundle')
  if (fs.existsSync(backupBundle) && isPathWithinBase(bundleTarget, getPluginDirectory())) {
    await fs.promises.rm(bundleTarget, { recursive: true, force: true }).catch(() => {})
    await copyDirectory(backupBundle, bundleTarget)
  }

  const restored = {
    ...backupRecord,
    enabled: restoredEnabled,
    updatedAt: new Date().toISOString()
  }
  await writeRegistry(records.map((item) => (item.name === name ? restored : item)))
  await fs.promises.rm(backupDir, { recursive: true, force: true }).catch(() => {})

  log.info(`回滚插件: ${name}（${current.version || '未记录版本'} → ${restored.version || '未记录版本'}）`)
  return {
    success: true,
    name,
    version: restored.version,
    restoredSkills,
    connectors: restored.connectors
  }
}
