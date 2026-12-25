# IPC 通道总表（IPC-01 附录）

> 来源：`src/shared/ipc/` 域契约（经 `src/shared/ipc.ts` 聚合导出）与主进程注册源码；2026-12-23 快照，共 **374** 个请求/响应通道。
>
> 主报告：[IPC 域归属与生成链路图](./ipc-domain-map.md)
>
> IPC-02 后，契约定义位于 `src/shared/ipc/{host,module}/<domain>.ts`（跨域事件在 `common.ts`）；本表仍按主进程注册 owner 分组。
>
> 事件通道 19 个及监听器映射见主报告第 6 节。
>
> 命名约定：每个方法在 preload 中暴露为 `window.electronAPI.<方法名>`，在 renderer 中从 `@/ipc` 以同名导出；因此下表的方法名同时代表 preload 桥接名与 renderer 导出名。所有处理方法均在 `src/main/ipc/handlers/` 下。
>
> 生命周期：`host` 组由主进程 `src/main/ipc/index.ts` 常驻注册；`module` 组由对应工具模块的 `registerIpc` 注册，并可随 `app.disabled_modules` 通过 `applyModuleStates` 移除/恢复。
>
> 排列：host 组在前、module 组在后，同组按 owner 名称排序；同 owner 内按注册顺序排列；每个注册函数内按 `IPC_CHANNELS` 的键顺序排列。

**总量校验**：13 个 host owner / 13 个注册函数 / 133 个通道；22 个 module owner / 23 个注册函数 / 241 个通道；合计 35 个 owner、36 个注册函数、374 个通道。

## host 域（常驻）

### host/ai · `registerAiHandlers`（10 个通道）

处理器：[ai.ts](../../src/main/ipc/handlers/ai.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                   |
| ----------------------------------- | ---------------------- |
| `inlineAi`                          | `inline-ai`            |
| `cancelInlineAi`                    | `cancel-inline-ai`     |
| `validateApiKey`                    | `validate-api-key`     |
| `aiTestModel`                       | `ai-test-model`        |
| `aiSystemPrompt`                    | `ai-system-prompt`     |
| `getAiApiKey`                       | `get-ai-api-key`       |
| `getAiProviders`                    | `get-ai-providers`     |
| `getAiBudgetStatus`                 | `get-ai-budget-status` |
| `getAiCostReport`                   | `get-ai-cost-report`   |
| `getProviderModels`                 | `get-provider-models`  |

### host/app · `registerAppHandlers`（43 个通道）

处理器：[app.ts](../../src/main/ipc/handlers/app.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                      |
| ----------------------------------- | ------------------------- |
| `getConfig`                         | `get-config`              |
| `getPackageInfo`                    | `get-package-info`        |
| `credentialsOverview`               | `credentials-overview`    |
| `saveConfig`                        | `save-config`             |
| `patchConfig`                       | `patch-config`            |
| `configLastError`                   | `config-last-error`       |
| `openFile`                          | `open-file`               |
| `openFolder`                        | `open-folder`             |
| `selectDirectory`                   | `select-directory`        |
| `selectFile`                        | `select-file`             |
| `reloadConfig`                      | `reload-config`           |
| `configExport`                      | `config-export`           |
| `configImportPick`                  | `config-import-pick`      |
| `configImportApply`                 | `config-import-apply`     |
| `managedProfileGet`                 | `managed-profile-get`     |
| `managedProfilePick`                | `managed-profile-pick`    |
| `managedProfileFetch`               | `managed-profile-fetch`   |
| `managedProfileApply`               | `managed-profile-apply`   |
| `managedProfileRefresh`             | `managed-profile-refresh` |
| `managedProfileClear`               | `managed-profile-clear`   |
| `syncGetStatus`                     | `sync-get-status`         |
| `syncPickDirectory`                 | `sync-pick-directory`     |
| `syncPreview`                       | `sync-preview`            |
| `syncNow`                           | `sync-now`                |
| `syncClear`                         | `sync-clear`              |
| `syncSetDeviceName`                 | `sync-set-device-name`    |
| `syncSetSections`                   | `sync-set-sections`       |
| `syncSetAutoSync`                   | `sync-set-auto-sync`      |
| `syncSetPassphrase`                 | `sync-set-passphrase`     |
| `setAutoStart`                      | `set-auto-start`          |
| `getAutoStart`                      | `get-auto-start`          |
| `checkForUpdates`                   | `check-for-updates`       |
| `skipUpdateVersion`                 | `skip-update-version`     |
| `getUpdateReleases`                 | `get-update-releases`     |
| `downloadUpdate`                    | `download-update`         |
| `cancelUpdateDownload`              | `cancel-update-download`  |
| `installUpdate`                     | `install-update`          |
| `openSettings`                      | `open-settings`           |
| `cliServerStatus`                   | `cli-server-status`       |
| `cliServerSetEnabled`               | `cli-server-set-enabled`  |
| `closeSettingsWindow`               | `close-settings-window`   |
| `returnToApp`                       | `return-to-app`           |
| `navigateMainWindow`                | `navigate-main-window`    |

### host/appearance · `registerAppearanceHandlers`（3 个通道）

处理器：[appearance.ts](../../src/main/ipc/handlers/appearance.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                           |
| ----------------------------------- | ------------------------------ |
| `appearanceBackgroundSelect`        | `appearance-background-select` |
| `appearanceBackgroundGet`           | `appearance-background-get`    |
| `appearanceBackgroundClear`         | `appearance-background-clear`  |

### host/drafts · `registerDraftHandlers`（4 个通道）

处理器：[drafts.ts](../../src/main/ipc/handlers/drafts.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道           |
| ----------------------------------- | -------------- |
| `draftList`                         | `draft-list`   |
| `draftSave`                         | `draft-save`   |
| `draftRemove`                       | `draft-remove` |
| `draftImport`                       | `draft-import` |

### host/extensions · `registerExtensionHandlers`（36 个通道）

处理器：[extensions.ts](../../src/main/ipc/handlers/extensions.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                             |
| ----------------------------------- | -------------------------------- |
| `skillsInit`                        | `skills-init`                    |
| `skillsList`                        | `skills-list`                    |
| `skillsGet`                         | `skills-get`                     |
| `skillsExecute`                     | `skills-execute`                 |
| `skillsInstall`                     | `skills-install`                 |
| `skillsUninstall`                   | `skills-uninstall`               |
| `skillsGetToolDefinitions`          | `skills-get-tool-definitions`    |
| `skillsExport`                      | `skills-export`                  |
| `skillsImport`                      | `skills-import`                  |
| `skillsApproval`                    | `skills-approval`                |
| `skillsApprove`                     | `skills-approve`                 |
| `mcpStatus`                         | `mcp-status`                     |
| `mcpReload`                         | `mcp-reload`                     |
| `mcpTest`                           | `mcp-test`                       |
| `mcpAudit`                          | `mcp-audit`                      |
| `mcpAuditClear`                     | `mcp-audit-clear`                |
| `mcpRegistryServers`                | `mcp-registry-servers`           |
| `mcpServerStatus`                   | `mcp-server-status`              |
| `networkTest`                       | `network-test`                   |
| `extensionsMarket`                  | `extensions-market`              |
| `extensionsInstall`                 | `extensions-install`             |
| `extensionsInstallFromFolder`       | `extensions-install-from-folder` |
| `extensionsInstallSource`           | `extensions-install-source`      |
| `extensionsOpenDirectory`           | `extensions-open-directory`      |
| `extensionsDirectory`               | `extensions-directory`           |
| `pluginsList`                       | `plugins-list`                   |
| `pluginsInstallFromFolder`          | `plugins-install-from-folder`    |
| `pluginsInstallSource`              | `plugins-install-source`         |
| `pluginsPreviewSource`              | `plugins-preview-source`         |
| `pluginsUninstall`                  | `plugins-uninstall`              |
| `pluginsRunAction`                  | `plugins-run-action`             |
| `pluginsOpenDirectory`              | `plugins-open-directory`         |
| `pluginsCheckUpdates`               | `plugins-check-updates`          |
| `pluginsUpdate`                     | `plugins-update`                 |
| `pluginsSetEnabled`                 | `plugins-set-enabled`            |
| `pluginsRollback`                   | `plugins-rollback`               |

### host/files · `registerFileHandlers`（6 个通道）

处理器：[files.ts](../../src/main/ipc/handlers/files.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                |
| ----------------------------------- | ------------------- |
| `copyToClipboard`                   | `copy-to-clipboard` |
| `copyRichText`                      | `copy-rich-text`    |
| `selectSqlFile`                     | `select-sql-file`   |
| `readFile`                          | `read-file`         |
| `saveSqlFile`                       | `save-sql-file`     |
| `writeFile`                         | `write-file`        |

### host/notifications · `registerNotificationHandlers`（4 个通道）

处理器：[notifications.ts](../../src/main/ipc/handlers/notifications.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                      |
| ----------------------------------- | ------------------------- |
| `notificationsList`                 | `notifications-list`      |
| `notificationsUnread`               | `notifications-unread`    |
| `notificationsMarkRead`             | `notifications-mark-read` |
| `notificationsClear`                | `notifications-clear`     |

### host/snippets · `registerSnippetHandlers`（2 个通道）

处理器：[snippets.ts](../../src/main/ipc/handlers/snippets.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                 |
| ----------------------------------- | -------------------- |
| `userSnippetsLoad`                  | `user-snippets-load` |
| `userSnippetsSave`                  | `user-snippets-save` |

### host/system · `registerSystemHandlers`（6 个通道）

处理器：[system.ts](../../src/main/ipc/handlers/system.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                 |
| ----------------------------------- | -------------------- |
| `storageStats`                      | `storage-stats`      |
| `storageVacuum`                     | `storage-vacuum`     |
| `diagnosticsExport`                 | `diagnostics-export` |
| `appBackupCreate`                   | `app-backup-create`  |
| `appBackupInspect`                  | `app-backup-inspect` |
| `appBackupRestore`                  | `app-backup-restore` |

### host/team-share · `registerTeamShareHandlers`（7 个通道）

处理器：[teamShare.ts](../../src/main/ipc/handlers/teamShare.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                          |
| ----------------------------------- | ----------------------------- |
| `workOutputsExportShare`            | `work-outputs-export-share`   |
| `teamShareExport`                   | `team-share-export`           |
| `teamShareExportOutputs`            | `team-share-export-outputs`   |
| `teamShareSigningStatus`            | `team-share-signing-status`   |
| `teamShareSigningGenerate`          | `team-share-signing-generate` |
| `teamSharePreview`                  | `team-share-preview`          |
| `teamShareApply`                    | `team-share-apply`            |

### host/window · `registerWindowHandlers`（8 个通道）

处理器：[window.ts](../../src/main/ipc/handlers/window.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                     |
| ----------------------------------- | ------------------------ |
| `windowMinimize`                    | `window-minimize`        |
| `windowToggleMaximize`              | `window-toggle-maximize` |
| `windowIsMaximized`                 | `window-is-maximized`    |
| `windowIsFullscreen`                | `window-is-fullscreen`   |
| `windowClose`                       | `window-close`           |
| `reloadMenu`                        | `reload-menu`            |
| `menuAction`                        | `menu-action`            |
| `openExternal`                      | `open-external`          |

### host/work · `registerWorkHandlers`（1 个通道）

处理器：[work.ts](../../src/main/ipc/handlers/work.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道        |
| ----------------------------------- | ----------- |
| `workList`                          | `work-list` |

### host/work-outputs · `registerWorkOutputHandlers`（3 个通道）

处理器：[workOutputs.ts](../../src/main/ipc/handlers/workOutputs.ts)　｜　注册入口：[src/main/ipc/index.ts](../../src/main/ipc/index.ts)　｜　生命周期：常驻（不由工具模块生命周期移除）

| 方法（preload API / renderer 导出） | 通道                  |
| ----------------------------------- | --------------------- |
| `workOutputsList`                   | `work-outputs-list`   |
| `workOutputsSearch`                 | `work-outputs-search` |
| `workOutputsGet`                    | `work-outputs-get`    |

## module 域（工具模块生命周期）

### module/activity · `registerActivityHandlers`（2 个通道）

处理器：[activity.ts](../../src/main/ipc/handlers/activity.ts)　｜　注册入口：[src/main/toolModules/activity.ts](../../src/main/toolModules/activity.ts)　｜　生命周期：随工具模块 `activity` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                |
| ----------------------------------- | ------------------- |
| `activityTimeline`                  | `activity-timeline` |
| `activityRecord`                    | `activity-record`   |

### module/automation · `registerAutomationHandlers`（4 个通道）

处理器：[automation.ts](../../src/main/ipc/handlers/automation.ts)　｜　注册入口：[src/main/toolModules/automation.ts](../../src/main/toolModules/automation.ts)　｜　生命周期：随工具模块 `automation` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                     |
| ----------------------------------- | ------------------------ |
| `automationList`                    | `automation-list`        |
| `automationSaveRule`                | `automation-rule-save`   |
| `automationDeleteRule`              | `automation-rule-delete` |
| `automationClearRuns`               | `automation-runs-clear`  |

### module/chat · `registerChatHandlers`（32 个通道）

处理器：[chat.ts](../../src/main/ipc/handlers/chat.ts)　｜　注册入口：[src/main/toolModules/chat.ts](../../src/main/toolModules/chat.ts)　｜　生命周期：随工具模块 `chat` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                        |
| ----------------------------------- | --------------------------- |
| `agentTaskStart`                    | `agent-task-start`          |
| `chat`                              | `chat`                      |
| `chatStream`                        | `chat-stream`               |
| `cancelChatStream`                  | `cancel-chat-stream`        |
| `chatSteer`                         | `chat-steer`                |
| `chatPauseStream`                   | `chat-pause-stream`         |
| `isChatStreamActive`                | `is-chat-stream-active`     |
| `respondChatApproval`               | `respond-chat-approval`     |
| `rollbackChatRun`                   | `rollback-chat-run`         |
| `listRunTraces`                     | `list-run-traces`           |
| `runTraceStats`                     | `run-trace-stats`           |
| `readRunTrace`                      | `read-run-trace`            |
| `exportRunTrace`                    | `export-run-trace`          |
| `evaluateRunTrace`                  | `evaluate-run-trace`        |
| `importRunTraceEval`                | `import-run-trace-eval`     |
| `compressChatContext`               | `compress-chat-context`     |
| `agentToolResult`                   | `agent-tool-result`         |
| `chatSessionMetas`                  | `chat-session-metas`        |
| `chatSessionSummaries`              | `chat-session-summaries`    |
| `chatSearchMessages`                | `chat-search-messages`      |
| `chatExportMarkdown`                | `chat-export-markdown`      |
| `aiDetectLocalModels`               | `ai-detect-local-models`    |
| `chatImportSessions`                | `chat-import-sessions`      |
| `chatSaveSession`                   | `chat-save-session`         |
| `chatDeleteSession`                 | `chat-delete-session`       |
| `chatClearMessages`                 | `chat-clear-messages`       |
| `chatMessagePage`                   | `chat-message-page`         |
| `workspaceInfo`                     | `workspace-info`            |
| `workspaceOpen`                     | `workspace-open`            |
| `workspaceBranches`                 | `workspace-branches`        |
| `workspaceCheckoutBranch`           | `workspace-checkout-branch` |
| `workspaceCreateBranch`             | `workspace-create-branch`   |

### module/clipboard · `registerClipboardHandlers`（8 个通道）

处理器：[clipboard.ts](../../src/main/ipc/handlers/clipboard.ts)　｜　注册入口：[src/main/toolModules/clipboard.ts](../../src/main/toolModules/clipboard.ts)　｜　生命周期：随工具模块 `clipboard` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                        |
| ----------------------------------- | --------------------------- |
| `clipboardHistory`                  | `clipboard-history`         |
| `clipboardReadText`                 | `clipboard-read-text`       |
| `clipboardWriteSensitive`           | `clipboard-write-sensitive` |
| `clipboardCopy`                     | `clipboard-copy`            |
| `clipboardRemove`                   | `clipboard-remove`          |
| `clipboardTogglePin`                | `clipboard-toggle-pin`      |
| `clipboardClear`                    | `clipboard-clear`           |
| `clipboardSetPaused`                | `clipboard-set-paused`      |

### module/database · `registerDatabaseHandlers`（68 个通道）

处理器：[database.ts](../../src/main/ipc/handlers/database.ts)　｜　注册入口：[src/main/toolModules/database.ts](../../src/main/toolModules/database.ts)　｜　生命周期：随工具模块 `database` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                          |
| ----------------------------------- | ----------------------------- |
| `dbTestConnection`                  | `db-test-connection`          |
| `dbCreateConnection`                | `db-create-connection`        |
| `dbCloseConnection`                 | `db-close-connection`         |
| `dbCloseAllConnections`             | `db-close-all-connections`    |
| `dbExecuteQuery`                    | `db-execute-query`            |
| `dbQueryDatabases`                  | `db-query-databases`          |
| `dbQueryTables`                     | `db-query-tables`             |
| `dbGetTableStructure`               | `db-get-table-structure`      |
| `dbGetConnectionInfo`               | `db-get-connection-info`      |
| `dbGetDatabaseInfo`                 | `db-get-database-info`        |
| `dbGetTableDetails`                 | `db-get-table-details`        |
| `dbGetTableInfo`                    | `db-get-table-info`           |
| `dbGetActiveConnections`            | `db-get-active-connections`   |
| `dbIsConnectionActive`              | `db-is-connection-active`     |
| `dbBeginTransaction`                | `db-begin-transaction`        |
| `dbCommitTransaction`               | `db-commit-transaction`       |
| `dbRollbackTransaction`             | `db-rollback-transaction`     |
| `dbExecuteScript`                   | `db-execute-script`           |
| `dbCancelQuery`                     | `db-cancel-query`             |
| `dbGetTableData`                    | `db-get-table-data`           |
| `dbGetTableCellValue`               | `db-get-table-cell-value`     |
| `dbGetTableMeta`                    | `db-get-table-meta`           |
| `dbInsertRows`                      | `db-insert-rows`              |
| `dbImportRows`                      | `db-import-rows`              |
| `dbApplyTableChanges`               | `db-apply-table-changes`      |
| `dbAlterTable`                      | `db-alter-table`              |
| `dbPreviewAlterTable`               | `db-preview-alter-table`      |
| `dbCreateTable`                     | `db-create-table`             |
| `dbCompareSchemas`                  | `db-compare-schemas`          |
| `dbQueryObjects`                    | `db-query-objects`            |
| `dbGetObjectDefinition`             | `db-get-object-definition`    |
| `dbQueryUsers`                      | `db-query-users`              |
| `dbGetSessionInfo`                  | `db-get-session-info`         |
| `dbKillSession`                     | `db-kill-session`             |
| `dbGetErData`                       | `db-get-er-data`              |
| `dbExplainQuery`                    | `db-explain-query`            |
| `dbQueryServerStatus`               | `db-query-server-status`      |
| `dbQuerySlowQueries`                | `db-query-slow-queries`       |
| `dbQueryDatabaseHealth`             | `db-query-database-health`    |
| `dbGetUserGrants`                   | `db-get-user-grants`          |
| `dbCreateUser`                      | `db-create-user`              |
| `dbDropUser`                        | `db-drop-user`                |
| `dbSetUserPassword`                 | `db-set-user-password`        |
| `dbSetUserPrivileges`               | `db-set-user-privileges`      |
| `dbExportTable`                     | `db-export-table`             |
| `dbExportTableFile`                 | `db-export-table-file`        |
| `dbGetBackupTasks`                  | `db-get-backup-tasks`         |
| `dbSaveBackupTask`                  | `db-save-backup-task`         |
| `dbDeleteBackupTask`                | `db-delete-backup-task`       |
| `dbRunBackupTask`                   | `db-run-backup-task`          |
| `dbSelectBackupDirectory`           | `db-select-backup-directory`  |
| `dbQueryOperationLog`               | `db-query-operation-log`      |
| `dbClearOperationLog`               | `db-clear-operation-log`      |
| `dbSelectImportFile`                | `db-select-import-file`       |
| `dbSelectSqliteFile`                | `db-select-sqlite-file`       |
| `dbSelectJdbcDriverFiles`           | `db-select-jdbc-driver-files` |
| `dbSaveExportFile`                  | `db-save-export-file`         |
| `dbSaveBinaryFile`                  | `db-save-binary-file`         |
| `dbSelectConnectionFile`            | `db-select-connection-file`   |
| `dbSaveConnectionFile`              | `db-save-connection-file`     |
| `dbToolsState`                      | `db-tools-state`              |
| `dbHistoryAdd`                      | `db-history-add`              |
| `dbHistoryRemove`                   | `db-history-remove`           |
| `dbHistoryClear`                    | `db-history-clear`            |
| `dbHistoryImport`                   | `db-history-import`           |
| `dbSnippetSave`                     | `db-snippet-save`             |
| `dbSnippetRemove`                   | `db-snippet-remove`           |
| `dbSnippetFolderAdd`                | `db-snippet-folder-add`       |

### module/file-manager · `registerFileManagerHandlers`（8 个通道）

处理器：[files.ts](../../src/main/ipc/handlers/files.ts)　｜　注册入口：[src/main/toolModules/file-manager.ts](../../src/main/toolModules/file-manager.ts)　｜　生命周期：随工具模块 `file-manager` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                 |
| ----------------------------------- | -------------------- |
| `readDirectory`                     | `read-directory`     |
| `searchDirectory`                   | `search-directory`   |
| `createDirectory`                   | `create-directory`   |
| `renameEntry`                       | `rename-entry`       |
| `deleteEntry`                       | `delete-entry`       |
| `moveEntry`                         | `move-entry`         |
| `getItemInfo`                       | `get-item-info`      |
| `readTextDocument`                  | `read-text-document` |

### module/git · `registerGitHandlers`（11 个通道）

处理器：[git.ts](../../src/main/ipc/handlers/git.ts)　｜　注册入口：[src/main/toolModules/git.ts](../../src/main/toolModules/git.ts)　｜　生命周期：随工具模块 `git` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                  |
| ----------------------------------- | --------------------- |
| `gitStatus`                         | `git-status`          |
| `gitDiff`                           | `git-diff`            |
| `gitStage`                          | `git-stage`           |
| `gitUnstage`                        | `git-unstage`         |
| `gitCommit`                         | `git-commit`          |
| `gitBranches`                       | `git-branches`        |
| `gitCreateBranch`                   | `git-create-branch`   |
| `gitCheckoutBranch`                 | `git-checkout-branch` |
| `gitLog`                            | `git-log`             |
| `gitCommitShow`                     | `git-commit-show`     |
| `gitGenerateMessage`                | `git-generate-message` |

### module/http-client · `registerHttpClientHandlers`（4 个通道）

处理器：[httpClient.ts](../../src/main/ipc/handlers/httpClient.ts)　｜　注册入口：[src/main/toolModules/http-client.ts](../../src/main/toolModules/http-client.ts)　｜　生命周期：随工具模块 `http-client` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                |
| ----------------------------------- | ------------------- |
| `httpRequest`                       | `http-request`      |
| `httpStateLoad`                     | `http-state-load`   |
| `httpStateSave`                     | `http-state-save`   |
| `httpHistorySave`                   | `http-history-save` |

### module/image-hosting · `registerImageHostHandlers`（9 个通道）

处理器：[imageHost.ts](../../src/main/ipc/handlers/imageHost.ts)　｜　注册入口：[src/main/toolModules/image-hosting.ts](../../src/main/toolModules/image-hosting.ts)　｜　生命周期：随工具模块 `image-hosting` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                          |
| ----------------------------------- | ----------------------------- |
| `imageHostState`                    | `image-host-state`            |
| `imageHostSaveSettings`             | `image-host-save-settings`    |
| `imageHostSelectFiles`              | `image-host-select-files`     |
| `imageHostUpload`                   | `image-host-upload`           |
| `imageHostUploadClipboard`          | `image-host-upload-clipboard` |
| `imageHostUploadData`               | `image-host-upload-data`      |
| `imageHostTest`                     | `image-host-test`             |
| `imageHostClearHistory`             | `image-host-clear-history`    |
| `imageHostRemoveHistory`            | `image-host-remove-history`   |

### module/image-viewer · `registerImageViewerHandlers`（7 个通道）

处理器：[imageViewer.ts](../../src/main/ipc/handlers/imageViewer.ts)　｜　注册入口：[src/main/toolModules/image-viewer.ts](../../src/main/toolModules/image-viewer.ts)　｜　生命周期：随工具模块 `image-viewer` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                   |
| ----------------------------------- | ---------------------- |
| `imageOpenDialog`                   | `image-open-dialog`    |
| `imageOpenFolder`                   | `image-open-folder`    |
| `imageListDir`                      | `image-list-dir`       |
| `imageRead`                         | `image-read`           |
| `imageThumbnail`                    | `image-thumbnail`      |
| `imageDownload`                     | `image-download`       |
| `imageAcceptDropped`                | `image-accept-dropped` |

### module/markdown-editor · `registerMarkdownHandlers`（8 个通道）

处理器：[markdown.ts](../../src/main/ipc/handlers/markdown.ts)　｜　注册入口：[src/main/toolModules/markdown-editor.ts](../../src/main/toolModules/markdown-editor.ts)　｜　生命周期：随工具模块 `markdown-editor` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                  |
| ----------------------------------- | --------------------- |
| `mdOpenDocument`                    | `md-open-document`    |
| `mdOpenDirectory`                   | `md-open-directory`   |
| `mdListDirectory`                   | `md-list-directory`   |
| `mdListRecents`                     | `md-list-recents`     |
| `mdClearRecents`                    | `md-clear-recents`    |
| `mdReadDocument`                    | `md-read-document`    |
| `mdSaveDocument`                    | `md-save-document`    |
| `mdSaveDocumentAs`                  | `md-save-document-as` |

### module/memory · `registerMemoryHandlers`（11 个通道）

处理器：[memory.ts](../../src/main/ipc/handlers/memory.ts)　｜　注册入口：[src/main/toolModules/memory.ts](../../src/main/toolModules/memory.ts)　｜　生命周期：随工具模块 `memory` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                      |
| ----------------------------------- | ------------------------- |
| `memoryOverview`                    | `memory-overview`         |
| `memoryAdd`                         | `memory-add`              |
| `memoryUpdate`                      | `memory-update`           |
| `memoryRemove`                      | `memory-remove`           |
| `memoryClear`                       | `memory-clear`            |
| `memoryClearProject`                | `memory-clear-project`    |
| `memoryKnowledgeAdd`                | `memory-knowledge-add`    |
| `memoryKnowledgeRemove`             | `memory-knowledge-remove` |
| `memoryKnowledgeToggle`             | `memory-knowledge-toggle` |
| `memoryKnowledgeSearch`             | `memory-knowledge-search` |
| `memorySelectFiles`                 | `memory-select-files`     |

### module/password-manager · `registerPasswordVaultHandlers`（9 个通道）

处理器：[passwordVault.ts](../../src/main/ipc/handlers/passwordVault.ts)　｜　注册入口：[src/main/toolModules/password-manager.ts](../../src/main/toolModules/password-manager.ts)　｜　生命周期：随工具模块 `password-manager` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                                 |
| ----------------------------------- | ------------------------------------ |
| `passwordVaultState`                | `password-vault-state`               |
| `passwordVaultSetMasterPassword`    | `password-vault-set-master-password` |
| `passwordVaultUnlock`               | `password-vault-unlock`              |
| `passwordVaultLock`                 | `password-vault-lock`                |
| `passwordGroupSave`                 | `password-group-save`                |
| `passwordGroupDelete`               | `password-group-delete`              |
| `passwordEntrySave`                 | `password-entry-save`                |
| `passwordEntryDelete`               | `password-entry-delete`              |
| `passwordEntryReveal`               | `password-entry-reveal`              |

### module/profiles · `registerProfileHandlers`（7 个通道）

处理器：[profiles.ts](../../src/main/ipc/handlers/profiles.ts)　｜　注册入口：[src/main/toolModules/profiles.ts](../../src/main/toolModules/profiles.ts)　｜　生命周期：随工具模块 `profiles` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                          |
| ----------------------------------- | ----------------------------- |
| `profilesList`                      | `profiles-list`               |
| `profilesSaveProject`               | `profiles-save-project`       |
| `profilesDeleteProject`             | `profiles-delete-project`     |
| `profilesActivateProject`           | `profiles-activate-project`   |
| `profilesActiveEnvironment`         | `profiles-active-environment` |
| `profilesSaveCredential`            | `profiles-save-credential`    |
| `profilesDeleteCredential`          | `profiles-delete-credential`  |

### module/recipes · `registerRecipeHandlers`（1 个通道）

处理器：[recipes.ts](../../src/main/ipc/handlers/recipes.ts)　｜　注册入口：[src/main/toolModules/recipes.ts](../../src/main/toolModules/recipes.ts)　｜　生命周期：随工具模块 `recipes` 启用/禁用

| 方法（preload API / renderer 导出） | 通道         |
| ----------------------------------- | ------------ |
| `recipeRun`                         | `recipe-run` |

### module/redis · `registerRedisHandlers`（12 个通道）

处理器：[redis.ts](../../src/main/ipc/handlers/redis.ts)　｜　注册入口：[src/main/toolModules/redis.ts](../../src/main/toolModules/redis.ts)　｜　生命周期：随工具模块 `redis` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                    |
| ----------------------------------- | ----------------------- |
| `redisTestConnection`               | `redis-test-connection` |
| `redisConnect`                      | `redis-connect`         |
| `redisDisconnect`                   | `redis-disconnect`      |
| `redisCloseAll`                     | `redis-close-all`       |
| `redisScan`                         | `redis-scan`            |
| `redisCommand`                      | `redis-command`         |
| `redisKeyInfo`                      | `redis-key-info`        |
| `redisGetValue`                     | `redis-get-value`       |
| `redisMutate`                       | `redis-mutate`          |
| `redisPubsub`                       | `redis-pubsub`          |
| `redisServer`                       | `redis-server`          |
| `redisSessions`                     | `redis-sessions`        |

### module/scheduled-tasks · `registerScheduledTaskHandlers`（4 个通道）

处理器：[scheduledTasks.ts](../../src/main/ipc/handlers/scheduledTasks.ts)　｜　注册入口：[src/main/toolModules/scheduled-tasks.ts](../../src/main/toolModules/scheduled-tasks.ts)　｜　生命周期：随工具模块 `scheduled-tasks` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                    |
| ----------------------------------- | ----------------------- |
| `scheduledTasksList`                | `scheduled-tasks-list`  |
| `scheduledTasksSave`                | `scheduled-task-save`   |
| `scheduledTasksDelete`              | `scheduled-task-delete` |
| `scheduledTasksRun`                 | `scheduled-task-run`    |

### module/sql-generator · `registerSqlGeneratorHandlers`（1 个通道）

处理器：[sqlGenerator.ts](../../src/main/ipc/handlers/sqlGenerator.ts)　｜　注册入口：[src/main/toolModules/sql-generator.ts](../../src/main/toolModules/sql-generator.ts)　｜　生命周期：随工具模块 `sql-generator` 启用/禁用

| 方法（preload API / renderer 导出） | 通道              |
| ----------------------------------- | ----------------- |
| `generateScript`                    | `generate-script` |

### module/system-tools · `registerSystemToolsHandlers`（5 个通道）

处理器：[systemTools.ts](../../src/main/ipc/handlers/systemTools.ts)　｜　注册入口：[src/main/toolModules/system-tools.ts](../../src/main/toolModules/system-tools.ts)　｜　生命周期：随工具模块 `system-tools` 启用/禁用

| 方法（preload API / renderer 导出） | 通道               |
| ----------------------------------- | ------------------ |
| `systemPorts`                       | `system-ports`     |
| `systemSslCheck`                    | `system-ssl-check` |
| `systemDnsLookup`                   | `system-dns-lookup` |
| `systemPortProbe`                   | `system-port-probe` |
| `systemHeaderCheck`                 | `system-header-check` |

### module/template-center · `registerSqlTemplateHandlers`（9 个通道）

处理器：[sqlTemplates.ts](../../src/main/ipc/handlers/sqlTemplates.ts)　｜　注册入口：[src/main/toolModules/template-center.ts](../../src/main/toolModules/template-center.ts)　｜　生命周期：随工具模块 `template-center` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                      |
| ----------------------------------- | ------------------------- |
| `sqlTemplatesList`                  | `sql-templates-list`      |
| `sqlTemplateSave`                   | `sql-template-save`       |
| `sqlTemplateRemove`                 | `sql-template-remove`     |
| `sqlTemplateSetStatus`              | `sql-template-set-status` |
| `sqlTemplateGenerate`               | `sql-template-generate`   |
| `sqlTemplateLearn`                  | `sql-template-learn`      |
| `sqlTemplateInfer`                  | `sql-template-infer`      |
| `sqlTemplateExport`                 | `sql-template-export`     |
| `sqlTemplateImport`                 | `sql-template-import`     |

### module/template-center · `registerEmailTemplateHandlers`（7 个通道）

处理器：[emailTemplates.ts](../../src/main/ipc/handlers/emailTemplates.ts)　｜　注册入口：[src/main/toolModules/template-center.ts](../../src/main/toolModules/template-center.ts)　｜　生命周期：随工具模块 `template-center` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                           |
| ----------------------------------- | ------------------------------ |
| `emailTemplatesList`                | `email-templates-list`         |
| `emailTemplateSave`                 | `email-template-save`          |
| `emailTemplateRemove`               | `email-template-remove`        |
| `emailTemplateSend`                 | `email-template-send`          |
| `emailTemplateDraftSupport`         | `email-template-draft-support` |
| `emailTemplateSendSupport`          | `email-template-send-support`  |
| `emailTemplateSaveDraft`            | `email-template-save-draft`    |

### module/terminal · `registerTerminalHandlers`（6 个通道）

处理器：[terminal.ts](../../src/main/ipc/handlers/terminal.ts)　｜　注册入口：[src/main/toolModules/terminal.ts](../../src/main/toolModules/terminal.ts)　｜　生命周期：随工具模块 `terminal` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                   |
| ----------------------------------- | ---------------------- |
| `terminalListShells`                | `terminal-list-shells` |
| `terminalCreate`                    | `terminal-create`      |
| `terminalWrite`                     | `terminal-write`       |
| `terminalResize`                    | `terminal-resize`      |
| `terminalKill`                      | `terminal-kill`        |
| `terminalCloseAll`                  | `terminal-close-all`   |

### module/workflow · `registerWorkflowHandlers`（8 个通道）

处理器：[workflow.ts](../../src/main/ipc/handlers/workflow.ts)　｜　注册入口：[src/main/toolModules/workflows.ts](../../src/main/toolModules/workflows.ts)　｜　生命周期：随工具模块 `workflows` 启用/禁用

| 方法（preload API / renderer 导出） | 通道                  |
| ----------------------------------- | --------------------- |
| `workflowList`                      | `workflow-list`       |
| `workflowSave`                      | `workflow-save`       |
| `workflowDelete`                    | `workflow-delete`     |
| `workflowRun`                       | `workflow-run`        |
| `workflowRunCancel`                 | `workflow-run-cancel` |
| `workflowRunList`                   | `workflow-run-list`   |
| `workflowRunGet`                    | `workflow-run-get`    |
| `workflowRunClear`                  | `workflow-run-clear`  |
