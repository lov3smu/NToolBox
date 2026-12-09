#!/usr/bin/env node
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

// 薄客户端：不加载应用代码，只发现主进程写入临时目录的服务文件并调用本机 RPC。
// 约定见 src/main/services/cliServer.ts：文件名 ntoolbox-cli-<pid>.json，POST {rpcUrl}。
const SERVICE_PREFIX = 'ntoolbox-cli-'
const SERVICE_SUFFIX = '.json'
const CURRENT_UID = typeof process.getuid === 'function' ? process.getuid() : null
const DEFAULT_TIMEOUT = 60000
const AI_TIMEOUT = 180000
const LAUNCH_TIMEOUT = 30000
const BOOLEAN_FLAGS = new Set([
  'json',
  'decode',
  'compact',
  'ignore-case',
  'ignore-whitespace',
  'no-header',
  'force',
  'no-launch',
  'draft',
  'help',
  'version'
])
const DB_ACTIONS = ['databases', 'tables', 'query', 'schema', 'export']
const EXPORT_FORMATS = ['csv', 'json', 'sql', 'markdown']
const SCHEMA_ACTIONS = ['describe', 'show_create', 'show_indexes', 'show_columns']
const AI_ACTIONS = [
  'polish',
  'summarize',
  'translate_en',
  'translate_zh',
  'explain',
  'optimize_code',
  'comment_code',
  'diagnose_code'
]
const TEXT_OPERATIONS = [
  'upper',
  'lower',
  'title',
  'sentence',
  'trim-lines',
  'remove-empty-lines',
  'dedupe-lines',
  'sort-lines',
  'sort-lines-desc',
  'reverse-lines',
  'number-lines',
  'collapse-spaces',
  'remove-whitespace'
]

class UsageError extends Error {}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function stripTrailingNewline(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\n$/, '')
}

function parseArgs(argv) {
  const flags = {}
  const positional = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--') {
      positional.push(...argv.slice(index + 1))
      break
    }
    if (arg === '-') {
      positional.push(arg)
      continue
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=')
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq)
      if (!name) continue
      if (eq !== -1) {
        flags[name] = arg.slice(eq + 1)
        continue
      }
      if (BOOLEAN_FLAGS.has(name)) {
        flags[name] = true
        continue
      }
      const next = argv[index + 1]
      if (next !== undefined && (!next.startsWith('-') || next === '-')) {
        flags[name] = next
        index += 1
      } else {
        flags[name] = true
      }
      continue
    }
    if (arg === '-h') {
      flags.help = true
      continue
    }
    if (arg === '-v') {
      flags.version = true
      continue
    }
    positional.push(arg)
  }
  return { flags, positional }
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return stripTrailingNewline(Buffer.concat(chunks).toString('utf8'))
}

async function collectText(parts) {
  if (parts.length === 1 && parts[0] === '-') return await readStdin()
  if (parts.length > 0) return stripTrailingNewline(parts.join(' '))
  if (!process.stdin.isTTY) return await readStdin()
  return ''
}

function requireValue(value, usage) {
  if (value === undefined || value === null || value === '' || value === true) throw new UsageError(usage)
  return String(value)
}

function toNumber(value) {
  if (value === undefined || value === null || value === '' || value === true) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

function readServiceFile(file) {
  let fd
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  } catch {
    return null
  }
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile()) return null
    if (CURRENT_UID !== null && stat.uid !== CURRENT_UID) return null
    return fs.readFileSync(fd, 'utf8')
  } catch {
    return null
  } finally {
    fs.closeSync(fd)
  }
}

function isLoopbackRpcUrl(value) {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === '::1' || url.hostname === '[::1]')
    )
  } catch {
    return false
  }
}

function readEndpoints() {
  let names
  try {
    names = fs.readdirSync(os.tmpdir())
  } catch {
    return []
  }
  const endpoints = []
  for (const name of names) {
    if (!name.startsWith(SERVICE_PREFIX) || !name.endsWith(SERVICE_SUFFIX)) continue
    const file = path.join(os.tmpdir(), name)
    try {
      if (fs.lstatSync(file).isSymbolicLink()) continue
    } catch {
      continue
    }
    let info
    try {
      info = JSON.parse(readServiceFile(file) ?? '')
    } catch {
      continue
    }
    if (!info || typeof info.rpcUrl !== 'string' || typeof info.token !== 'string') continue
    if (!isLoopbackRpcUrl(info.rpcUrl)) continue
    if (CURRENT_UID !== null && info.uid !== CURRENT_UID) continue
    if (!isProcessAlive(info.pid)) {
      try {
        fs.unlinkSync(file)
      } catch {
        // 无法清理的残留文件不影响本次调用
      }
      continue
    }
    endpoints.push({ rpcUrl: info.rpcUrl, token: info.token, pid: info.pid, version: info.version })
  }
  return endpoints
}

async function request(endpoint, payload, timeout) {
  let response
  try {
    response = await fetch(endpoint.rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeout)
    })
  } catch (error) {
    throw new Error(`无法连接 NToolBox（${error.message}）`, { cause: error })
  }
  const data = await response.json().catch(() => null)
  if (!data || typeof data !== 'object') throw new Error(`NToolBox 返回了无效响应（HTTP ${response.status}）`)
  return data
}

async function findEndpoint() {
  for (const endpoint of readEndpoints()) {
    try {
      const result = await request(endpoint, { cmd: 'status' }, 3000)
      if (result.ok === true && result.metadata?.pid === endpoint.pid) return endpoint
    } catch {
      // 端口已关闭或 token 失效，继续尝试下一个
    }
  }
  return null
}

function appLaunchCandidates() {
  const candidates = []
  const envApp = typeof process.env.NTB_APP === 'string' ? process.env.NTB_APP.trim() : ''
  if (envApp) candidates.push({ command: envApp, args: [] })

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const electronCli = path.join(repoRoot, 'node_modules', 'electron', 'cli.js')
  if (fs.existsSync(electronCli) && fs.existsSync(path.join(repoRoot, 'package.json'))) {
    candidates.push({ command: process.execPath, args: [electronCli, repoRoot], cwd: repoRoot })
  }

  if (process.platform === 'darwin') {
    candidates.push({ command: '/Applications/NToolBox.app/Contents/MacOS/NToolBox', args: [] })
  }
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) {
      candidates.push({
        command: path.join(process.env.LOCALAPPDATA, 'Programs', 'NToolBox', 'NToolBox.exe'),
        args: []
      })
    }
    if (process.env.ProgramFiles) {
      candidates.push({ command: path.join(process.env.ProgramFiles, 'NToolBox', 'NToolBox.exe'), args: [] })
    }
  }
  if (process.env.APPIMAGE) candidates.push({ command: process.env.APPIMAGE, args: [] })
  if (process.platform === 'linux') {
    candidates.push({ command: '/opt/NToolBox/NToolBox', args: [] })
    candidates.push({ command: '/opt/ntoolbox/ntoolbox', args: [] })
  }
  return candidates.filter((candidate) => candidate.command && fs.existsSync(candidate.command))
}

async function ensureEndpoint(flags) {
  const running = await findEndpoint()
  if (running) return running
  if (flags['no-launch']) throw new Error('NToolBox 未运行，请先启动应用或去掉 --no-launch')

  const candidate = appLaunchCandidates()[0]
  if (!candidate) {
    throw new Error('NToolBox 未运行，且未找到可执行文件；请先启动应用，或用 NTB_APP 指定应用路径')
  }

  process.stderr.write('正在启动 NToolBox…\n')
  let exitCode = null
  const child = spawn(candidate.command, [...candidate.args, '--hidden'], {
    cwd: candidate.cwd,
    detached: true,
    stdio: 'ignore'
  })
  child.once('exit', (code) => {
    exitCode = code ?? -1
  })
  child.unref()

  const deadline = Date.now() + LAUNCH_TIMEOUT
  while (Date.now() < deadline) {
    await delay(300)
    const endpoint = await findEndpoint()
    if (endpoint) return endpoint
    if (exitCode !== null) break
  }
  throw new Error('等待 NToolBox 启动超时，请手动确认应用已运行后重试')
}

async function callRpc(command, args, flags, timeout = DEFAULT_TIMEOUT) {
  const endpoint = await ensureEndpoint(flags)
  return await request(endpoint, { cmd: command, args }, timeout)
}

function finish(result, flags) {
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return result.ok === true ? 0 : 1
  }
  if (!result || result.ok !== true) {
    process.stderr.write(`错误：${result?.error || '未知错误'}\n`)
    return 1
  }
  const content = typeof result.content === 'string' ? result.content : ''
  if (content) process.stdout.write(content.endsWith('\n') ? content : `${content}\n`)
  return 0
}

async function readFileInput(target) {
  if (target === '-') return await readStdin()
  const file = path.resolve(target)
  try {
    return stripTrailingNewline(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`无法读取文件 ${target}：${error.message}`, { cause: error })
  }
}

async function dispatch(command, positional, flags) {
  const args = positional.slice()

  switch (command) {
    case 'status':
      return finish(await callRpc('status', {}, flags, 5000), flags)

    case 'codec': {
      const usage = '用法：ntb codec <base64|url|html|unicode|hex|json> [--decode] [文本|-]，文本省略时从标准输入读取'
      const mode = requireValue(args.shift(), usage)
      const text = await collectText(args)
      if (!text) throw new UsageError(usage)
      const direction = flags.decode ? 'decode' : 'encode'
      return finish(await callRpc('codec', { mode, direction, text }, flags), flags)
    }

    case 'text': {
      const usage = `用法：ntb text <${TEXT_OPERATIONS.join('|')}> [文本|-]，文本省略时从标准输入读取`
      const operation = requireValue(args.shift(), usage)
      const text = await collectText(args)
      if (!text) throw new UsageError(usage)
      return finish(await callRpc('text', { operation, text }, flags), flags)
    }

    case 'regex': {
      const usage = '用法：ntb regex <正则> [文本|-] [--flags i] [--limit 100]'
      const pattern = requireValue(args.shift(), usage)
      const text = await collectText(args)
      if (!text) throw new UsageError(usage)
      const payload = { pattern, text, flags: typeof flags.flags === 'string' ? flags.flags : '' }
      const limit = toNumber(flags.limit)
      if (limit !== undefined) payload.limit = limit
      return finish(await callRpc('regex', payload, flags), flags)
    }

    case 'diff': {
      const usage = '用法：ntb diff <左侧文件|-> <右侧文件|-> [--ignore-case] [--ignore-whitespace] [--limit 200]'
      const leftTarget = requireValue(args.shift(), usage)
      const rightTarget = requireValue(args.shift(), usage)
      const left = await readFileInput(leftTarget)
      const right = await readFileInput(rightTarget)
      const payload = {
        left,
        right,
        ignore_case: flags['ignore-case'] === true,
        ignore_whitespace: flags['ignore-whitespace'] === true
      }
      const limit = toNumber(flags.limit)
      if (limit !== undefined) payload.limit = limit
      return finish(await callRpc('diff', payload, flags), flags)
    }

    case 'timestamp': {
      const payload = {}
      if (typeof flags.tz === 'string') payload.timezone = flags.tz
      let source = args.join(' ').trim()
      if (!source && flags.date === undefined && !process.stdin.isTTY) source = (await readStdin()).trim()
      if (typeof flags.date === 'string') {
        payload.date_string = flags.date
      } else if (!source || source === 'now') {
        payload.timestamp = Date.now()
      } else if (/^-?\d+(\.\d+)?$/.test(source)) {
        payload.timestamp = Number(source)
      } else {
        payload.date_string = source
      }
      return finish(await callRpc('timestamp', payload, flags), flags)
    }

    case 'json': {
      const usage = '用法：ntb json [JSON 文本|-] [--file a.json] [--indent 2] [--compact]'
      const text = flags.file ? await readFileInput(String(flags.file)) : await collectText(args)
      if (!text.trim()) throw new UsageError(usage)
      const payload = { text }
      const indent = flags.compact ? 0 : toNumber(flags.indent)
      if (indent !== undefined) payload.indent = indent
      return finish(await callRpc('json', payload, flags), flags)
    }

    case 'db': {
      const usage = [
        '用法：',
        '  ntb db databases <连接> [--limit 100]',
        '  ntb db tables <连接> [库名] [--limit 100]',
        '  ntb db query <连接> "<只读 SQL>" [--database 库名] [--limit 50]',
        '  ntb db schema <连接> <表名> [--database 库名] [--action ' + SCHEMA_ACTIONS.join('|') + ']',
        '  ntb db export <连接> <表名> --out 文件|- [--database 库名] [--format ' + EXPORT_FORMATS.join('|') + ']',
        '                  [--delimiter ,|;|\\t|\\|] [--encoding utf8|utf8bom] [--no-header] [--max-rows 10000] [--force]'
      ].join('\n')
      const action = requireValue(args.shift(), usage)
      if (!DB_ACTIONS.includes(action)) throw new UsageError(usage)
      const connection = requireValue(args.shift(), usage)
      const payload = { action, connection }
      const limit = toNumber(flags.limit)
      if (limit !== undefined) payload.limit = limit

      if (action === 'databases') {
        return finish(await callRpc('db', payload, flags), flags)
      }
      if (action === 'tables') {
        if (typeof flags.database === 'string') payload.database = flags.database
        else if (args.length) payload.database = args.join(' ')
        return finish(await callRpc('db', payload, flags), flags)
      }
      if (action === 'query') {
        const sql = args.length ? args.join(' ') : process.stdin.isTTY ? '' : await readStdin()
        if (!sql.trim()) throw new UsageError(usage)
        payload.sql = sql
        if (typeof flags.database === 'string') payload.database = flags.database
        return finish(await callRpc('db', payload, flags), flags)
      }
      if (action === 'export') {
        payload.table = requireValue(args.shift(), usage)
        payload.out = requireValue(flags.out, usage)
        if (typeof flags.database === 'string') payload.database = flags.database
        if (typeof flags.format === 'string') payload.format = flags.format
        if (typeof flags.delimiter === 'string') payload.delimiter = flags.delimiter === '\\t' ? '\t' : flags.delimiter
        if (typeof flags.encoding === 'string') payload.encoding = flags.encoding
        const maxRows = toNumber(flags['max-rows'])
        if (maxRows !== undefined) payload.max_rows = maxRows
        if (flags['no-header'] === true) payload.header = false
        if (flags.force === true) payload.overwrite = true
        return finish(await callRpc('db', payload, flags), flags)
      }
      const table = requireValue(args.shift(), usage)
      payload.table = table
      if (typeof flags.database === 'string') payload.database = flags.database
      if (typeof flags.action === 'string') payload.schema_action = flags.action
      return finish(await callRpc('db', payload, flags), flags)
    }

    case 'sql-template': {
      const usage = [
        '用法：',
        '  ntb sql-template list [--status draft|active] [--query 关键词]',
        '  ntb sql-template generate <模板ID> [--intent "生成意图"] [--values \'{"变量":"值"}\'] [--draft]'
      ].join('\n')
      const action = requireValue(args.shift(), usage)
      if (action === 'list') {
        const payload = { action }
        if (typeof flags.status === 'string') payload.status = flags.status
        if (typeof flags.query === 'string') payload.query = flags.query
        return finish(await callRpc('sql-template', payload, flags), flags)
      }
      if (action === 'generate') {
        const id = requireValue(args.shift(), usage)
        const payload = { action, id }
        if (typeof flags.intent === 'string') payload.intent = flags.intent
        if (typeof flags.values === 'string') {
          try {
            payload.values = JSON.parse(flags.values)
          } catch {
            throw new UsageError('--values 需要 JSON 对象，例如 --values \'{"表名":"users"}\'')
          }
        }
        if (flags.draft === true) payload.allow_draft = true
        return finish(await callRpc('sql-template', payload, flags, AI_TIMEOUT), flags)
      }
      throw new UsageError(usage)
    }

    case 'recipe': {
      const usage = [
        '用法：',
        '  ntb recipe list',
        '  ntb recipe run <名称|ID> [文本|-]',
        '  ntb recipe steps --steps \'[{"type":"text","operation":"upper"}]\' [文本|-]'
      ].join('\n')
      const action = requireValue(args.shift(), usage)
      if (action === 'list') {
        return finish(await callRpc('recipe', { action }, flags), flags)
      }
      if (action === 'run') {
        const name = requireValue(args.shift(), usage)
        const text = await collectText(args)
        return finish(await callRpc('recipe', { action, name, text }, flags), flags)
      }
      if (action === 'steps') {
        const raw = requireValue(flags.steps, usage)
        let steps
        try {
          steps = JSON.parse(raw)
        } catch {
          throw new UsageError('--steps 需要步骤数组，例如 --steps \'[{"type":"text","operation":"upper"}]\'')
        }
        if (!Array.isArray(steps) || steps.length === 0) {
          throw new UsageError('--steps 需要非空的步骤数组')
        }
        const text = await collectText(args)
        return finish(await callRpc('recipe', { action, steps, text }, flags), flags)
      }
      throw new UsageError(usage)
    }

    case 'ai': {
      const usage = `用法：ntb ai <${AI_ACTIONS.join('|')}> [文本|-]，文本省略时从标准输入读取`
      const action = requireValue(args.shift(), usage)
      const text = await collectText(args)
      if (!text) throw new UsageError(usage)
      return finish(await callRpc('ai', { action, text }, flags, AI_TIMEOUT), flags)
    }

    case 'open': {
      const usage = '用法：ntb open <工具名或路径>，例如 ntb open 数据库客户端 / ntb open /chat'
      const target = requireValue(args.shift(), usage)
      return finish(await callRpc('open', { target }, flags), flags)
    }

    default:
      throw new UsageError(`未知命令：${command}\n运行 ntb help 查看用法`)
  }
}

function helpText() {
  return `NToolBox CLI 伴生：在终端复用应用里的工具能力（结果来自运行中的 NToolBox 主进程）

用法：ntb <命令> [参数] [--json]

命令：
  status                          查看应用是否在运行
  codec <模式> [文本]             编码/解码：base64|url|html|unicode|hex|json（--decode 解码）
  text <操作> [文本]              文本转换：${TEXT_OPERATIONS.join('|')}
  regex <正则> [文本]             正则测试（--flags i --limit 100）
  diff <左文件> <右文件>          文本对比（--ignore-case --ignore-whitespace）
  timestamp [时间戳|日期|now]     时间戳与日期互转（--tz Asia/Shanghai --date "2024-01-01 12:00:00"）
  json [JSON]                     格式化 JSON（--indent 2 --compact --file a.json）
  db databases <连接>             列出数据库
  db tables <连接> [库名]         列出数据表
  db query <连接> "<只读 SQL>"    执行只读查询（--database 库名 --limit 50）
  db schema <连接> <表名>         查看表结构（--database 库名 --action ${SCHEMA_ACTIONS.join('|')}）
  db export <连接> <表名> --out 文件|-  导出表数据（--format ${EXPORT_FORMATS.join('|')} --delimiter , --encoding utf8 --no-header --max-rows --force）
  sql-template list               列出团队 SQL 模板（--status draft|active --query 关键词）
  sql-template generate <ID>      按模板生成 SQL（--intent "意图" --values '{"变量":"值"}' --draft）
  recipe list                     列出应用中的 Recipe 链
  recipe run <名称|ID> [文本]     运行 Recipe 链（文本省略时从标准输入读取）
  recipe steps --steps '<JSON>'   直接运行步骤数组，如 '[{"type":"text","operation":"upper"}]'
  ai <操作> [文本]                就地 AI：${AI_ACTIONS.join('|')}
  open <工具名或路径>             在应用中打开工具，如 open 数据库客户端 / open /chat

通用参数：
  文本省略或传 '-' 时从标准输入读取（统一去掉末尾换行）
  --json       输出完整 JSON 结果，便于脚本处理
  --no-launch  应用未运行时不自动启动

示例：
  echo hello | ntb codec base64
  ntb codec base64 --decode "aGVsbG8="
  ntb regex "\\\\d+" "订单 42 与 7"
  ntb timestamp 1704067200 --tz Asia/Shanghai
  ntb json --file package.json --indent 2
  ntb db query local "SELECT * FROM users" --limit 20
  ntb db export local users --out users.csv --format csv
  ntb sql-template list --status active
  ntb sql-template generate tpl_abc123 --intent "把用户 42 的状态改为冻结"
  cat changelog.md | ntb ai summarize
  ntb open database

提示：服务只监听 127.0.0.1，凭 token 访问；应用退出后自动失效。
`
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2))
  if (flags.version) {
    process.stdout.write('ntb-cli 1.0（NToolBox CLI 伴生）\n')
    return 0
  }
  const command = positional.shift()
  if (flags.help || !command || command === 'help') {
    process.stdout.write(helpText())
    return 0
  }
  try {
    return await dispatch(command, positional, flags)
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n`)
      return 2
    }
    process.stderr.write(`错误：${error.message}\n`)
    return 3
  }
}

process.exitCode = await main()
