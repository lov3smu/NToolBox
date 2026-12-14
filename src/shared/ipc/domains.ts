import type { IpcDomainContract } from './core.js'
import * as hostAi from './host/ai.js'
import * as hostApp from './host/app.js'
import * as hostAppearance from './host/appearance.js'
import * as hostDrafts from './host/drafts.js'
import * as hostExtensions from './host/extensions.js'
import * as hostFiles from './host/files.js'
import * as hostNotifications from './host/notifications.js'
import * as hostSnippets from './host/snippets.js'
import * as hostSystem from './host/system.js'
import * as hostTeamShare from './host/team-share.js'
import * as hostWindow from './host/window.js'
import * as hostWork from './host/work.js'
import * as hostWorkOutputs from './host/work-outputs.js'
import * as moduleActivity from './module/activity.js'
import * as moduleAutomation from './module/automation.js'
import * as moduleChat from './module/chat.js'
import * as moduleClipboard from './module/clipboard.js'
import * as moduleDatabase from './module/database.js'
import * as moduleFileManager from './module/file-manager.js'
import * as moduleGit from './module/git.js'
import * as moduleHttpClient from './module/http-client.js'
import * as moduleImageHosting from './module/image-hosting.js'
import * as moduleImageViewer from './module/image-viewer.js'
import * as moduleMarkdownEditor from './module/markdown-editor.js'
import * as moduleMemory from './module/memory.js'
import * as modulePasswordManager from './module/password-manager.js'
import * as moduleProfiles from './module/profiles.js'
import * as moduleRecipes from './module/recipes.js'
import * as moduleRedis from './module/redis.js'
import * as moduleScheduledTasks from './module/scheduled-tasks.js'
import * as moduleSqlGenerator from './module/sql-generator.js'
import * as moduleSystemTools from './module/system-tools.js'
import * as moduleTemplateCenter from './module/template-center.js'
import * as moduleTerminal from './module/terminal.js'
import * as moduleWorkflow from './module/workflow.js'
import * as common from './common.js'

export const ipcDomains: readonly IpcDomainContract[] = Object.freeze([
  hostAi.domain,
  hostApp.domain,
  hostAppearance.domain,
  hostDrafts.domain,
  hostExtensions.domain,
  hostFiles.domain,
  hostNotifications.domain,
  hostSnippets.domain,
  hostSystem.domain,
  hostTeamShare.domain,
  hostWindow.domain,
  hostWork.domain,
  hostWorkOutputs.domain,
  moduleActivity.domain,
  moduleAutomation.domain,
  moduleChat.domain,
  moduleClipboard.domain,
  moduleDatabase.domain,
  moduleFileManager.domain,
  moduleGit.domain,
  moduleHttpClient.domain,
  moduleImageHosting.domain,
  moduleImageViewer.domain,
  moduleMarkdownEditor.domain,
  moduleMemory.domain,
  modulePasswordManager.domain,
  moduleProfiles.domain,
  moduleRecipes.domain,
  moduleRedis.domain,
  moduleScheduledTasks.domain,
  moduleSqlGenerator.domain,
  moduleSystemTools.domain,
  moduleTemplateCenter.domain,
  moduleTerminal.domain,
  moduleWorkflow.domain,
  common.domain
])
