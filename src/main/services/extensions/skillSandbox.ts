// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { fork } from 'child_process'
import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { log } from '../../utils'
import { getLocale } from '../i18n'
import enUS from '../../../shared/locales/en-US/index'

const RUNNER_SOURCE = `
import fs from 'node:fs'
import path from 'node:path'

const send = (message) => {
  try {
    process.send(message)
  } catch {
    // 父进程已退出
  }
}

const forward = (level, args) => {
  const text = args
    .map((item) => (typeof item === 'string' ? item : (() => { try { return JSON.stringify(item) } catch { return String(item) } })()))
    .join(' ')
  send({ type: 'log', level, text })
}
console.debug = (...args) => forward('debug', args)
console.info = (...args) => forward('info', args)
console.log = (...args) => forward('info', args)
console.warn = (...args) => forward('warn', args)
console.error = (...args) => forward('error', args)

const interpolate = (template, params) => {
  if (!params) return template
  return String(template).replace(/\\{(\\w+)\\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match
  )
}

const isPathWithinBase = (target, base) => {
  if (typeof target !== 'string' || typeof base !== 'string' || !target || !base) return false
  const relative = path.relative(path.resolve(base), path.resolve(target))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

const unavailable = (name) => {
  const stub = () => {
    throw new Error('沙箱模式下不支持上下文能力：' + name)
  }
  return new Proxy(stub, {
    get: (_target, prop) => (prop === 'then' ? undefined : unavailable(name)),
    apply: () => {
      throw new Error('沙箱模式下不支持上下文能力：' + name)
    }
  })
}

const normalizeResult = (value) => {
  if (value && typeof value === 'object') {
    try {
      return JSON.parse(JSON.stringify(value))
    } catch {
      return { success: true, content: String(value) }
    }
  }
  return { success: true, content: String(value) }
}

// 相对导入与 require 无法通过 data: 模块解析，父进程会按失败关闭策略拒绝执行
const hasLocalDependencies = (source) =>
  /(?:from|import)\\s*\\(?\\s*['"]\\.{1,2}\\//.test(source) ||
  /require\\s*\\(/.test(source) ||
  /from\\s*['"]file:\\/\\//.test(source)

process.once('message', async (payload) => {
  let settled = false
  const finish = (message) => {
    if (settled) return
    settled = true
    process.send(message, () => process.exit(0))
  }

  try {
    const source = fs.readFileSync(payload.handlerPath, 'utf8')
    if (hasLocalDependencies(source)) {
      finish({ type: 'unsupported', reason: 'local-dependencies' })
      return
    }
    const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
    const handler = module.default || module.handler
    if (typeof handler !== 'function') {
      finish({ type: 'result', ok: false, error: 'Handler 不是有效的函数' })
      return
    }

    const messages = payload.messages || null
    const config = payload.config || {}
    const context = {
      config,
      log: console,
      skill: payload.skill || {},
      getConfig: () => config,
      isPathWithinBase,
      workspacePath: payload.workspacePath || '',
      providerType: payload.providerType || '',
      model: payload.model || '',
      dryRun: payload.dryRun === true,
      t: (key, params) => interpolate(messages && Object.hasOwn(messages, key) ? messages[key] : key, params),
      database: unavailable('database'),
      listToolDefinitions: unavailable('listToolDefinitions'),
      getActiveTools: unavailable('getActiveTools'),
      activateTools: unavailable('activateTools'),
      runChat: unavailable('runChat'),
      fileMap: unavailable('fileMap'),
      snapshots: unavailable('snapshots'),
      generateSQLFile: unavailable('generateSQLFile'),
      sqlTemplatesList: unavailable('sqlTemplatesList'),
      emailTemplatesList: unavailable('emailTemplatesList'),
      emailTemplateGet: unavailable('emailTemplateGet'),
      sqlTemplateGenerate: unavailable('sqlTemplateGenerate'),
      sqlTemplateLearn: unavailable('sqlTemplateLearn'),
      sqlTemplateInfer: unavailable('sqlTemplateInfer'),
      executeDictionarySql: unavailable('executeDictionarySql'),
      executeFunctionGroupSql: unavailable('executeFunctionGroupSql')
    }

    const value = await handler(payload.params || {}, context)
    finish({ type: 'result', ok: true, result: normalizeResult(value) })
  } catch (error) {
    finish({ type: 'result', ok: false, error: String((error && error.message) || error) })
  }
})
`

function getRunnerDir() {
  return path.join(app.getPath('userData'), 'agent', 'sandbox')
}

function ensureRunner() {
  const dir = getRunnerDir()
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true })
  const runnerPath = path.join(dir, 'skill-runner.mjs')
  const current = fs.existsSync(runnerPath) ? fs.readFileSync(runnerPath, 'utf8') : ''
  if (current !== RUNNER_SOURCE) {
    fs.writeFileSync(runnerPath, RUNNER_SOURCE, { encoding: 'utf8', mode: 0o600 })
  }
  return runnerPath
}

export function isSkillSandboxAvailable() {
  const major = Number(String(process.versions.node || '0').split('.')[0])
  return Number.isFinite(major) && major >= 20
}

function buildExecArgv(runnerDir, skillPath, workspacePath) {
  const sandboxTmp = path.join(runnerDir, 'tmp')
  const args = [
    '--permission',
    `--allow-fs-read=${runnerDir}`,
    `--allow-fs-write=${sandboxTmp}`,
    `--allow-fs-read=${skillPath}`
  ]
  if (workspacePath) {
    args.push(`--allow-fs-read=${workspacePath}`, `--allow-fs-write=${workspacePath}`)
  }
  return args
}

function buildChildEnv(sandboxTmp) {
  const env = {
    NODE_NO_WARNINGS: '1',
    ELECTRON_RUN_AS_NODE: '1',
    TMPDIR: sandboxTmp,
    TEMP: sandboxTmp,
    TMP: sandboxTmp
  }
  for (const key of ['PATH', 'LANG', 'LC_ALL', 'SystemRoot', 'WINDIR']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  return env
}

export async function runSkillInSandbox({ skill, params, runtime = {}, timeoutMs = 120000 }) {
  if (!isSkillSandboxAvailable() || !skill?.handlerPath) {
    return { supported: false, reason: 'runtime' }
  }

  const workspaceCandidate = typeof runtime.workspacePath === 'string' ? runtime.workspacePath.trim() : ''
  const workspacePath = workspaceCandidate && fs.existsSync(workspaceCandidate) ? path.resolve(workspaceCandidate) : ''
  const skillPath = path.resolve(skill.path)
  let runnerPath
  try {
    runnerPath = ensureRunner()
  } catch (error) {
    log.warn('创建技能沙箱运行器失败:', error.message)
    return { supported: false, reason: 'runner' }
  }

  const locale = getLocale()
  const payload = {
    handlerPath: skill.handlerPath,
    params: params && typeof params === 'object' ? params : {},
    skill: {
      name: skill.name,
      version: skill.version,
      description: skill.description,
      parameters: skill.parameters
    },
    config: runtime.config && typeof runtime.config === 'object' ? runtime.config : {},
    workspacePath,
    providerType: typeof runtime.providerType === 'string' ? runtime.providerType : '',
    model: typeof runtime.model === 'string' ? runtime.model : '',
    dryRun: runtime.dryRun === true,
    locale,
    messages: locale === 'en-US' ? enUS : null
  }

  return await new Promise((resolve) => {
    let settled = false
    const child = fork(runnerPath, [], {
      execPath: process.execPath,
      execArgv: buildExecArgv(path.dirname(runnerPath), skillPath, workspacePath),
      cwd: workspacePath || skillPath,
      env: buildChildEnv(path.join(path.dirname(runnerPath), 'tmp')),
      stdio: ['ignore', 'pipe', 'pipe', 'ipc']
    })

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (!child.killed) child.kill()
      resolve(result)
    }

    const timer = setTimeout(() => {
      finish({ supported: true, success: false, error: `Skill ${skill.name} 执行超时（${timeoutMs / 1000} 秒）` })
    }, timeoutMs)
    if (typeof timer.unref === 'function') timer.unref()

    child.stdout?.on('data', (chunk) => log.debug(`[skill:${skill.name}] ${String(chunk).trimEnd()}`))
    child.stderr?.on('data', (chunk) => log.debug(`[skill:${skill.name}] ${String(chunk).trimEnd()}`))

    child.on('message', (message) => {
      if (!message || typeof message !== 'object') return
      if (message.type === 'log') {
        const line = `[skill:${skill.name}] ${message.text}`
        const writer = log[message.level] || log.debug
        try {
          writer.call(log, line)
        } catch {
          log.debug(line)
        }
        return
      }
      if (message.type === 'unsupported') {
        finish({ supported: false, reason: message.reason || 'unsupported' })
        return
      }
      if (message.type === 'result') {
        if (message.ok) {
          const value = message.result
          finish({
            supported: true,
            success: true,
            result:
              value && typeof value === 'object'
                ? value
                : { success: true, content: String(value === undefined ? '' : value) }
          })
        } else {
          finish({ supported: true, success: false, error: message.error || 'Skill 执行失败' })
        }
      }
    })

    child.on('error', (error) => {
      if (/bad option|unknown option/i.test(error.message || '')) {
        finish({ supported: false, reason: 'runtime' })
        return
      }
      finish({ supported: true, success: false, error: error.message || 'Skill 沙箱启动失败' })
    })

    child.on('exit', (code, signal) => {
      if (settled) return
      finish({
        supported: true,
        success: false,
        error: `Skill 沙箱异常退出（code=${code}${signal ? `, signal=${signal}` : ''}）`
      })
    })

    child.send(payload, (error) => {
      if (error) finish({ supported: true, success: false, error: error.message || 'Skill 沙箱通信失败' })
    })
  })
}
