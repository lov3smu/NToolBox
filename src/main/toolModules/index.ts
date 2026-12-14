import { homeToolModule } from './home'
import { sqlGeneratorToolModule } from './sql-generator'
import { chatToolModule } from './chat'
import { memoryToolModule } from './memory'
import { passwordManagerToolModule } from './password-manager'
import { profilesToolModule } from './profiles'
import { cronToolModule } from './cron'
import { unixtimestampToolModule } from './unixtimestamp'
import { yamlEditorToolModule } from './yaml-editor'
import { fileManagerToolModule } from './file-manager'
import { imageViewerToolModule } from './image-viewer'
import { imageHostingToolModule } from './image-hosting'
import { markdownEditorToolModule } from './markdown-editor'
import { wechatFormatterToolModule } from './wechat-formatter'
import { clipboardToolModule } from './clipboard'
import { stagingToolModule } from './staging'
import { recipesToolModule } from './recipes'
import { scheduledTasksToolModule } from './scheduled-tasks'
import { automationToolModule } from './automation'
import { workflowsToolModule } from './workflows'
import { jsonParserToolModule } from './json-parser'
import { htmlViewerToolModule } from './html-viewer'
import { textToolboxToolModule } from './text-toolbox'
import { textDiffToolModule } from './text-diff'
import { regexTesterToolModule } from './regex-tester'
import { codecToolModule } from './codec'
import { httpClientToolModule } from './http-client'
import { activityToolModule } from './activity'
import { templateCenterToolModule } from './template-center'
import { systemToolsToolModule } from './system-tools'
import { databaseToolModule } from './database'
import { redisToolModule } from './redis'
import { terminalToolModule } from './terminal'
import { pluginModulesToolModule } from './plugin-modules'
import { marketToolModule } from './market'
import { devToolboxToolModule } from './dev-toolbox'
import { gitToolModule } from './git'
import { settingsToolModule } from './settings'
import type { MainToolModule } from './types'

export type { MainToolModule } from './types'

export const mainToolModules: readonly MainToolModule[] = Object.freeze([
  homeToolModule,
  sqlGeneratorToolModule,
  chatToolModule,
  memoryToolModule,
  passwordManagerToolModule,
  profilesToolModule,
  cronToolModule,
  unixtimestampToolModule,
  yamlEditorToolModule,
  fileManagerToolModule,
  imageViewerToolModule,
  imageHostingToolModule,
  markdownEditorToolModule,
  wechatFormatterToolModule,
  clipboardToolModule,
  stagingToolModule,
  recipesToolModule,
  scheduledTasksToolModule,
  automationToolModule,
  workflowsToolModule,
  jsonParserToolModule,
  htmlViewerToolModule,
  textToolboxToolModule,
  textDiffToolModule,
  regexTesterToolModule,
  codecToolModule,
  httpClientToolModule,
  activityToolModule,
  templateCenterToolModule,
  systemToolsToolModule,
  databaseToolModule,
  redisToolModule,
  terminalToolModule,
  pluginModulesToolModule,
  marketToolModule,
  devToolboxToolModule,
  gitToolModule,
  settingsToolModule
])

export function listMainToolModules(): readonly MainToolModule[] {
  return mainToolModules
}
