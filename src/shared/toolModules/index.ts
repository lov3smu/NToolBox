import { homeModule } from './home.js'
import { sqlGeneratorModule } from './sql-generator.js'
import { chatModule } from './chat.js'
import { memoryModule } from './memory.js'
import { passwordManagerModule } from './password-manager.js'
import { profilesModule } from './profiles.js'
import { cronModule } from './cron.js'
import { unixtimestampModule } from './unixtimestamp.js'
import { yamlEditorModule } from './yaml-editor.js'
import { fileManagerModule } from './file-manager.js'
import { imageViewerModule } from './image-viewer.js'
import { imageHostingModule } from './image-hosting.js'
import { markdownEditorModule } from './markdown-editor.js'
import { wechatFormatterModule } from './wechat-formatter.js'
import { clipboardModule } from './clipboard.js'
import { stagingModule } from './staging.js'
import { recipesModule } from './recipes.js'
import { scheduledTasksModule } from './scheduled-tasks.js'
import { automationModule } from './automation.js'
import { workflowsModule } from './workflows.js'
import { jsonParserModule } from './json-parser.js'
import { htmlViewerModule } from './html-viewer.js'
import { textToolboxModule } from './text-toolbox.js'
import { textDiffModule } from './text-diff.js'
import { regexTesterModule } from './regex-tester.js'
import { codecModule } from './codec.js'
import { httpClientModule } from './http-client.js'
import { activityModule } from './activity.js'
import { templateCenterModule } from './template-center.js'
import { systemToolsModule } from './system-tools.js'
import { databaseModule } from './database.js'
import { redisModule } from './redis.js'
import { terminalModule } from './terminal.js'
import { pluginModulesModule } from './plugin-modules.js'
import { marketModule } from './market.js'
import { devToolboxModule } from './dev-toolbox.js'
import { gitModule } from './git.js'
import { settingsModule } from './settings.js'
import type { ToolModuleManifest } from './types.js'

export type { ToolModuleManifest } from './types.js'

export const toolModuleManifests: readonly ToolModuleManifest[] = Object.freeze([
  homeModule,
  sqlGeneratorModule,
  chatModule,
  memoryModule,
  passwordManagerModule,
  profilesModule,
  cronModule,
  unixtimestampModule,
  yamlEditorModule,
  fileManagerModule,
  imageViewerModule,
  imageHostingModule,
  markdownEditorModule,
  wechatFormatterModule,
  clipboardModule,
  stagingModule,
  recipesModule,
  scheduledTasksModule,
  automationModule,
  workflowsModule,
  jsonParserModule,
  htmlViewerModule,
  textToolboxModule,
  textDiffModule,
  regexTesterModule,
  codecModule,
  httpClientModule,
  activityModule,
  templateCenterModule,
  systemToolsModule,
  databaseModule,
  redisModule,
  terminalModule,
  marketModule,
  devToolboxModule,
  gitModule,
  pluginModulesModule,
  settingsModule
])

const moduleById = new Map(toolModuleManifests.map((module) => [module.id, module]))
const moduleByPath = new Map(toolModuleManifests.map((module) => [module.path, module]))

export function listToolModules(): readonly ToolModuleManifest[] {
  return toolModuleManifests
}

export function getToolModuleById(id: string): ToolModuleManifest | null {
  return moduleById.get(String(id || '')) || null
}

export function getToolModuleByPath(path: string): ToolModuleManifest | null {
  return moduleByPath.get(String(path || '')) || null
}

export function getDependentToolModules(id: string): ToolModuleManifest[] {
  return toolModuleManifests.filter((module) => (module.dependencies || []).includes(id))
}

export function normalizeDisabledToolModules(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const result: string[] = []
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const module = getToolModuleById(value)
    if (!module || module.core) continue
    if (!result.includes(module.id)) result.push(module.id)
  }
  return result
}

export function getSkillOwnerModules(skillName: string): ToolModuleManifest[] {
  const name = String(skillName || '')
  if (!name) return []
  return toolModuleManifests.filter((module) => (module.skills || []).includes(name))
}

export function isSkillAvailable(skillName: string, disabledModules: readonly string[] = []): boolean {
  const owners = getSkillOwnerModules(skillName)
  if (!owners.length) return true
  const disabled = new Set(Array.isArray(disabledModules) ? disabledModules : [])
  return owners.some((module) => !disabled.has(module.id))
}
