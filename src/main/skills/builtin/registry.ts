import path from 'node:path'
import codeExec from './code-exec/handler.js'
import cron from './cron/handler.js'
import dbConnect from './db-connect/handler.js'
import dbQuery from './db-query/handler.js'
import dbSchema from './db-schema/handler.js'
import fileOps from './file-ops/handler.js'
import knowledgeSearch from './knowledge-search/handler.js'
import memory from './memory/handler.js'
import password from './password/handler.js'
import resultRead from './result-read/handler.js'
import runCommand from './run-command/handler.js'
import sqlScript from './sql-script/handler.js'
import subagent from './subagent/handler.js'
import timestamp from './timestamp/handler.js'
import toolbox from './toolbox/handler.js'
import toolSearch from './tool-search/handler.js'
import webFetch from './web-fetch/handler.js'
import webSearch from './web-search/handler.js'
import gitWorktree from './git-worktree/handler.js'
import httpRequest from './http-request/handler.js'
import redis from './redis/handler.js'
import workflow from './workflow/handler.js'
import gitWorkbench from './git-workbench/handler.js'
import networkDiagnostics from './network-diagnostics/handler.js'

type BuiltinHandler = (_params: any, _context: any) => any

function lazyHandler(loader: () => Promise<any>): BuiltinHandler {
  let loaded: BuiltinHandler | null = null
  let pending: Promise<BuiltinHandler> | null = null
  return async (params, context) => {
    if (!loaded) {
      if (!pending) {
        pending = loader()
          .then((module) => {
            const handler = module?.default || module?.handler
            if (typeof handler !== 'function') throw new Error('Office Skill handler 模块无效')
            loaded = handler
            return handler as BuiltinHandler
          })
          .finally(() => {
            pending = null
          })
      }
      await pending
    }
    return loaded!(params, context)
  }
}

// 普通内置技能 handler 随主进程打包，保证与 services 共享同一模块实例；
// Office 导出依赖 docx/exceljs/pptxgenjs，首次执行时才动态加载对应 chunk，避免进入启动主包。
// 目录名与 skill.json 的 name 一致。
export const builtinHandlers = {
  'code-exec': codeExec,
  cron,
  'db-connect': dbConnect,
  'db-query': dbQuery,
  'db-schema': dbSchema,
  'file-ops': fileOps,
  'knowledge-search': knowledgeSearch,
  memory,
  password,
  'result-read': resultRead,
  'run-command': runCommand,
  'sql-script': sqlScript,
  subagent,
  timestamp,
  toolbox,
  'tool-search': toolSearch,
  'web-fetch': webFetch,
  'web-search': webSearch,
  word: lazyHandler(() => import('./word/handler.js')),
  ppt: lazyHandler(() => import('./ppt/handler.js')),
  excel: lazyHandler(() => import('./excel/handler.js')),
  'git-worktree': gitWorktree,
  'http-request': httpRequest,
  redis,
  workflow,
  'git-workbench': gitWorkbench,
  'network-diagnostics': networkDiagnostics
}

export function getBuiltinHandler(skillPath) {
  return builtinHandlers[path.basename(skillPath)] || null
}
