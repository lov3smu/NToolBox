import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const electronVersion = require('electron/package.json').version
const packageJson = require('../package.json')
const rootDir = path.resolve(import.meta.dirname, '..')
const mainEntry = path.join(rootDir, 'out', 'main', 'index.js')

type RequiredGroup = string[]

interface StartupTraceEvent {
  t: number
  event: string
  detail?: Record<string, any>
}

interface StartupTrace {
  generatedAt: string
  pid: number
  timeOrigin: number
  events: StartupTraceEvent[]
}

interface Instance {
  child: ReturnType<typeof spawn>
  port: number
  spawnPerf: number
  spawnEpoch: number
  stderr: () => string
}

function parseArgs(argv: string[]) {
  const options = { runs: 20, hidden: false, build: false, out: '' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--hidden') options.hidden = true
    else if (arg === '--build') options.build = true
    else if (arg === '--runs' || arg === '--out') {
      const value = argv[index + 1]
      if (!value) throw new Error(`${arg} 需要一个值`)
      if (arg === '--runs') options.runs = Number(value)
      else options.out = value
      index += 1
    } else if (arg.startsWith('--runs=')) options.runs = Number(arg.slice('--runs='.length))
    else if (arg.startsWith('--out=')) options.out = arg.slice('--out='.length)
    else if (arg === '--help' || arg === '-h') {
      process.stdout.write(
        '用法：node scripts/startup-baseline.ts [--runs N] [--hidden] [--build] [--out PATH]\n' +
          '  默认 20 次冷启动、正常显示模式；--hidden 启动后台模式；--build 先执行 electron-vite build。\n'
      )
      process.exit(0)
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  if (!Number.isInteger(options.runs) || options.runs < 1) throw new Error('--runs 必须是正整数')
  return options
}

function log(message: string) {
  process.stdout.write(`[startup-bench] ${message}\n`)
}

function fail(message: string): never {
  throw new Error(message)
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function ensureBuild(options: { build: boolean }) {
  if (fs.existsSync(mainEntry) && !options.build) return
  log('构建 out/（electron-vite build）...')
  const result = spawnSync('npx', ['electron-vite', 'build'], {
    cwd: rootDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
  if (result.status !== 0) {
    process.stderr.write(`${result.stdout || ''}${result.stderr || ''}`)
    fail('electron-vite build 失败')
  }
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function waitForTarget(port: number, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  let lastTargets: any[] = []
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`)
      const targets = await response.json()
      lastTargets = Array.isArray(targets) ? targets : []
      const page = lastTargets.find(
        (item: any) =>
          item.type === 'page' &&
          item.webSocketDebuggerUrl &&
          typeof item.url === 'string' &&
          /\/renderer\/index\.html(?:[?#]|$)/.test(item.url)
      )
      if (page) return page
    } catch {
      // CDP 尚未就绪
    }
    await sleep(20)
  }
  fail(
    `等待主窗口 CDP 页面超时（端口 ${port}）；targets=${lastTargets
      .map((item) => `${item.type}:${item.url}`)
      .slice(0, 6)
      .join(' | ')}`
  )
}

function createCdpClient(url: string) {
  const socket = new globalThis.WebSocket(url)
  const pending = new Map<number, { resolve: (_value: any) => void; reject: (_error: Error) => void }>()
  let nextId = 1

  socket.addEventListener('message', (event) => {
    const payload = JSON.parse(String(event.data))
    if (!payload.id || !pending.has(payload.id)) return
    const { resolve, reject } = pending.get(payload.id)!
    pending.delete(payload.id)
    if (payload.error) reject(new Error(payload.error.message || 'CDP 调用失败'))
    else resolve(payload.result)
  })

  const opened = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP WebSocket 连接超时')), 10000)
    socket.addEventListener(
      'open',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true }
    )
    socket.addEventListener(
      'error',
      () => {
        clearTimeout(timer)
        reject(new Error('CDP WebSocket 连接失败'))
      },
      { once: true }
    )
  })

  const send = (method: string, params: Record<string, any> = {}, timeoutMs = 30000) =>
    new Promise<any>((resolvePromise, rejectPromise) => {
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        rejectPromise(new Error(`CDP 调用超时：${method}`))
      }, timeoutMs)
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolvePromise(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          rejectPromise(error)
        }
      })
      socket.send(JSON.stringify({ id, method, params }))
    })

  return { opened, send, close: () => socket.close() }
}

async function evaluate(client: ReturnType<typeof createCdpClient>, expression: string, timeoutMs = 30000) {
  const result = await client.send(
    'Runtime.evaluate',
    { expression, returnByValue: true, awaitPromise: true, timeout: timeoutMs },
    timeoutMs + 2000
  )
  if (result.exceptionDetails) {
    fail(`页面执行异常：${result.exceptionDetails.text || '未知错误'}`)
  }
  return result.result?.value
}

async function waitForInteractive(client: ReturnType<typeof createCdpClient>, timeoutMs = 30000) {
  const expression = `(async () => {
    const started = performance.now()
    while (performance.now() - started < ${Math.max(1000, timeoutMs - 1000)}) {
      if (document.documentElement?.dataset?.ntbStartupInteractive === '1') return true
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    return false
  })()`
  const deadline = Date.now() + timeoutMs
  let lastError = ''
  while (Date.now() < deadline) {
    try {
      if (await evaluate(client, expression, timeoutMs + 1000)) return
    } catch (error) {
      lastError = error?.message || String(error)
    }
    if (Date.now() >= deadline) break
    await sleep(30)
  }
  let diagnostics = ''
  try {
    diagnostics = JSON.stringify(
      await evaluate(
        client,
        `(() => ({
          readyState: document.readyState,
          title: document.title,
          dataset: { ...document.documentElement?.dataset },
          bodyText: (document.body?.innerText || '').slice(0, 300),
          marks: performance.getEntriesByType('mark').filter((entry) => entry.name.startsWith('ntb:startup:')).map((entry) => entry.name)
        }))()`,
        3000
      )
    )
  } catch {
    // 页面上下文可能已失效
  }
  fail(`等待首屏可交互标记超时${lastError ? `：${lastError}` : ''}${diagnostics ? `；页面=${diagnostics}` : ''}`)
}

async function readRendererMarks(client: ReturnType<typeof createCdpClient>) {
  try {
    const value = await evaluate(
      client,
      `(() => {
        const marks = performance.getEntriesByType('mark')
          .filter((entry) => entry.name.startsWith('ntb:startup:'))
          .map((entry) => ({ name: entry.name, startTime: entry.startTime }))
        return { timeOrigin: performance.timeOrigin, marks }
      })()`,
      5000
    )
    return value && Array.isArray(value.marks) ? value : null
  } catch {
    return null
  }
}

function readTrace(tracePath: string): StartupTrace | null {
  try {
    const text = fs.readFileSync(tracePath, 'utf8')
    if (!text.trim()) return null
    const parsed = JSON.parse(text)
    return parsed && Array.isArray(parsed.events) ? parsed : null
  } catch {
    return null
  }
}

function traceEventNames(trace: StartupTrace | null) {
  return new Set(trace?.events.map((event) => event.event) || [])
}

async function waitForTraceGroups(
  tracePath: string,
  groups: RequiredGroup[],
  timeoutMs: number
): Promise<StartupTrace | null> {
  const deadline = Date.now() + timeoutMs
  let last: StartupTrace | null = null
  while (Date.now() < deadline) {
    const trace = readTrace(tracePath)
    if (trace) {
      last = trace
      const names = traceEventNames(trace)
      if (groups.every((group) => group.some((name) => names.has(name)))) return trace
    }
    await sleep(50)
  }
  return last
}

function makeConfigJson(configVersion: number) {
  return JSON.stringify(
    {
      config_version: configVersion,
      app: {
        close_action: 'quit',
        first_launch_done: true,
        onboarding_done: true,
        cli_server_enabled: true
      }
    },
    null,
    2
  )
}

function detectConfigVersion() {
  const source = fs.readFileSync(path.join(rootDir, 'src/main/services/config/configMigrations.ts'), 'utf8')
  const match = source.match(/CONFIG_VERSION\s*=\s*(\d+)/)
  if (!match) fail('未找到 CONFIG_VERSION')
  return Number(match[1])
}

function makeRunEnv(runRoot: string, traceFile: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    XDG_CONFIG_HOME: path.join(runRoot, 'config'),
    XDG_DATA_HOME: path.join(runRoot, 'data'),
    XDG_CACHE_HOME: path.join(runRoot, 'cache'),
    XDG_STATE_HOME: path.join(runRoot, 'state'),
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
    NTB_STARTUP_TRACE_FILE: traceFile
  }
  delete env.ELECTRON_RENDERER_URL
  delete env.NTB_SQLITE_PATH
  delete env.NTB_IPC_METRICS_FILE
  return env
}

async function launchInstance(env: NodeJS.ProcessEnv, hidden: boolean): Promise<Instance> {
  const port = await getFreePort()
  const spawnPerf = performance.now()
  const spawnEpoch = performance.timeOrigin + spawnPerf
  let stderr = ''
  const child = spawn(
    electronPath,
    [rootDir, `--remote-debugging-port=${port}`, '--no-sandbox', ...(hidden ? ['--hidden'] : [])],
    { cwd: rootDir, env, stdio: ['ignore', 'ignore', 'pipe'] }
  )
  child.stderr?.on('data', (chunk) => {
    stderr = (stderr + String(chunk)).slice(-8000)
  })
  return { child, port, spawnPerf, spawnEpoch, stderr: () => stderr }
}

async function connectPage(instance: Instance) {
  const target = await waitForTarget(instance.port, 60000)
  const client = createCdpClient(target.webSocketDebuggerUrl)
  await client.opened
  await client.send('Runtime.enable')
  return client
}

function waitForExit(child: ReturnType<typeof spawn>, timeoutMs: number): Promise<boolean> {
  if (child.exitCode !== null) return Promise.resolve(true)
  return new Promise((resolve) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      resolve(false)
    }, timeoutMs)
    child.once('exit', () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(true)
    })
  })
}

async function closeInstance(client: ReturnType<typeof createCdpClient>, instance: Instance) {
  try {
    await evaluate(client, 'void window.electronAPI.windowClose(); true', 5000)
  } catch {
    // 窗口关闭后 CDP 可能先断开，接下来以进程退出为准
  }
  let exited = await waitForExit(instance.child, 8000)
  if (!exited) {
    instance.child.kill('SIGTERM')
    exited = await waitForExit(instance.child, 3000)
  }
  if (!exited && instance.child.exitCode === null) {
    instance.child.kill('SIGKILL')
    await waitForExit(instance.child, 2000)
  }
  client.close()
  return exited
}

async function ensureChildStopped(instance: Instance) {
  if (instance.child.exitCode !== null) return
  instance.child.kill('SIGTERM')
  const exited = await waitForExit(instance.child, 3000)
  if (!exited && instance.child.exitCode === null) {
    instance.child.kill('SIGKILL')
    await waitForExit(instance.child, 2000)
  }
}

function copyProfile(templateRoot: string, runRoot: string) {
  fs.mkdirSync(runRoot, { recursive: true })
  fs.cpSync(path.join(templateRoot, 'config'), path.join(runRoot, 'config'), { recursive: true })
  fs.cpSync(path.join(templateRoot, 'data'), path.join(runRoot, 'data'), { recursive: true })
  fs.mkdirSync(path.join(runRoot, 'cache'), { recursive: true })
  fs.mkdirSync(path.join(runRoot, 'state'), { recursive: true })
}

function removeTree(dir: string) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch {
    // 临时目录清理失败不改变测量结论
  }
}

function requiredGroups(hidden: boolean): RequiredGroup[] {
  const groups: RequiredGroup[] = [
    ['storage:start'],
    ['storage:end'],
    ['config:start'],
    ['config:end'],
    ['ipc:register:start'],
    ['ipc:register:end'],
    ['sqlite:open:start'],
    ['sqlite:open:end'],
    ['clipboard:init:start'],
    ['clipboard:init:end'],
    ['mcp:init:start'],
    ['mcp:init:done', 'mcp:init:failed'],
    ['cli:start'],
    ['cli:ready', 'cli:failed'],
    ['mcp-server:start'],
    ['mcp-server:ready', 'mcp-server:failed'],
    ['window:init:start'],
    ['window:init:end'],
    ['window:reveal:scheduled'],
    ['window:renderer-ready'],
    ['app:when-ready:done']
  ]
  if (hidden) groups.push(['window:hidden-ready'])
  else groups.push(['window:shown'], ['window:reveal:done'])
  return groups
}

function percentile(sorted: number[], quantile: number) {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(quantile * sorted.length) - 1))
  return sorted[index]
}

function stats(values: number[]) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((left, right) => left - right)
  if (sorted.length === 0) return { n: 0, p50: 0, p95: 0, min: 0, max: 0 }
  return {
    n: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    min: sorted[0],
    max: sorted[sorted.length - 1]
  }
}

function round(value: number) {
  return Number(value.toFixed(3))
}

function roundStats(value: ReturnType<typeof stats>) {
  return {
    n: value.n,
    p50: round(value.p50),
    p95: round(value.p95),
    min: round(value.min),
    max: round(value.max)
  }
}

function phaseDuration(events: Map<string, StartupTraceEvent>, starts: string[], ends: string[]) {
  const start = starts.map((name) => events.get(name)).find(Boolean)
  const end = ends.map((name) => events.get(name)).find(Boolean)
  if (!start || !end) return null
  return round(end.t - start.t)
}

function eventEpochMs(trace: StartupTrace, event: StartupTraceEvent) {
  return trace.timeOrigin + event.t
}

async function prepareTemplate(baseRoot: string, configVersion: number) {
  const templateRoot = path.join(baseRoot, 'template')
  const configDir = path.join(templateRoot, 'config', 'ntoolbox')
  fs.mkdirSync(configDir, { recursive: true })
  fs.mkdirSync(path.join(templateRoot, 'data'), { recursive: true })
  fs.mkdirSync(path.join(templateRoot, 'cache'), { recursive: true })
  fs.mkdirSync(path.join(templateRoot, 'state'), { recursive: true })
  fs.writeFileSync(path.join(configDir, 'config.json'), makeConfigJson(configVersion), 'utf8')

  const warmupTrace = path.join(baseRoot, 'warmup-trace.json')
  const env = makeRunEnv(templateRoot, warmupTrace)
  const instance = await launchInstance(env, true)
  let client: ReturnType<typeof createCdpClient> | null = null
  try {
    client = await connectPage(instance)
    await waitForInteractive(client)
    const saved = await evaluate(client, 'window.electronAPI.patchConfig({}).then((ok) => ok === true)', 10000)
    if (!saved) fail(`预热模板写入完整配置失败：${instance.stderr()}`)
    await waitForTraceGroups(
      warmupTrace,
      [
        ['mcp:init:done', 'mcp:init:failed'],
        ['cli:ready', 'cli:failed'],
        ['mcp-server:ready', 'mcp-server:failed'],
        ['backup:done', 'backup:failed'],
        ['fts:done', 'fts:failed']
      ],
      5000
    )
    const exited = await closeInstance(client, instance)
    client = null
    if (!exited) fail(`预热模板进程未能正常退出：${instance.stderr()}`)
  } catch (error) {
    if (client) client.close()
    await ensureChildStopped(instance)
    const detail = instance.stderr()
    throw new Error(`${error?.message || error}${detail ? `\n---stderr---\n${detail}` : ''}`, { cause: error })
  }

  const persisted = JSON.parse(fs.readFileSync(path.join(configDir, 'config.json'), 'utf8'))
  if (
    persisted.config_version !== configVersion ||
    persisted.app?.close_action !== 'quit' ||
    persisted.app?.first_launch_done !== true ||
    persisted.app?.onboarding_done !== true
  ) {
    fail('预热模板配置未按预期持久化')
  }
  const dbPath = path.join(templateRoot, 'data', 'ntoolbox', 'ntoolbox.db')
  if (!fs.existsSync(dbPath)) fail('预热模板未创建 SQLite 数据库')
  if (fs.existsSync(`${dbPath}.open`)) fail('预热模板 SQLite 运行标记未清除')
  return templateRoot
}

function buildSample(
  index: number,
  spawnEpoch: number,
  interactiveHostMs: number,
  renderer: { timeOrigin: number; marks: { name: string; startTime: number }[] } | null,
  trace: StartupTrace
) {
  const events = new Map<string, StartupTraceEvent>()
  for (const event of trace.events) {
    if (!events.has(event.event)) events.set(event.event, event)
  }
  const interactiveMark = renderer?.marks.find((mark) => mark.name === 'ntb:startup:interactive')
  const interactiveEpoch =
    renderer && interactiveMark ? renderer.timeOrigin + interactiveMark.startTime : spawnEpoch + interactiveHostMs
  const phases = {
    storage: phaseDuration(events, ['storage:start'], ['storage:end']),
    managedProfile: phaseDuration(events, ['managed-profile:start'], ['managed-profile:end']),
    configCrypto: phaseDuration(events, ['config:start'], ['config:end']),
    network: phaseDuration(events, ['network:start'], ['network:end']),
    sqliteOpen: phaseDuration(events, ['sqlite:open:start'], ['sqlite:open:end']),
    ipcRegister: phaseDuration(events, ['ipc:register:start'], ['ipc:register:end']),
    retention: phaseDuration(events, ['retention:start'], ['retention:end']),
    clipboardInit: phaseDuration(events, ['clipboard:init:start'], ['clipboard:init:end']),
    mcpInit: phaseDuration(events, ['mcp:init:start'], ['mcp:init:done', 'mcp:init:failed']),
    cliStart: phaseDuration(events, ['cli:start'], ['cli:ready', 'cli:failed']),
    mcpServerStart: phaseDuration(events, ['mcp-server:start'], ['mcp-server:ready', 'mcp-server:failed']),
    windowInit: phaseDuration(events, ['window:init:start'], ['window:init:end']),
    rendererReadyGate: phaseDuration(events, ['window:reveal:scheduled'], ['window:renderer-ready']),
    windowRevealVisible: phaseDuration(events, ['window:reveal:scheduled'], ['window:reveal:done']),
    windowRevealHidden: phaseDuration(events, ['window:reveal:scheduled'], ['window:hidden-ready']),
    backup: phaseDuration(events, ['backup:start'], ['backup:done', 'backup:failed']),
    fts: phaseDuration(events, ['fts:start'], ['fts:done', 'fts:failed'])
  }
  const milestoneNames = [
    'storage:end',
    'config:end',
    'sqlite:open:end',
    'ipc:register:end',
    'mcp:init:done',
    'mcp:init:failed',
    'cli:ready',
    'cli:failed',
    'mcp-server:ready',
    'mcp-server:failed',
    'window:init:end',
    'window:shown',
    'window:hidden-ready',
    'window:splash:shown',
    'window:renderer-ready',
    'window:renderer-timeout',
    'window:frames:pre-maximize',
    'window:reveal:done',
    'app:when-ready:done'
  ]
  const milestones: Record<string, number | null> = {}
  for (const name of milestoneNames) {
    const event = events.get(name)
    milestones[name] = event ? round(eventEpochMs(trace, event) - spawnEpoch) : null
  }
  milestones.interactive = round(interactiveEpoch - spawnEpoch)
  const revealDone = events.get('window:reveal:done')
  milestones.visibleInteractive = revealDone
    ? round(Math.max(interactiveEpoch, eventEpochMs(trace, revealDone)) - spawnEpoch)
    : null
  const ordering = {
    storageBeforeConfig:
      Boolean(events.get('storage:end')) &&
      Boolean(events.get('config:start')) &&
      events.get('storage:end')!.t <= events.get('config:start')!.t,
    configBeforeServices: [
      'ipc:register:start',
      'sqlite:open:start',
      'mcp:init:start',
      'cli:start',
      'mcp-server:start',
      'window:init:start'
    ].every((name) => {
      const start = events.get(name)
      const configEnd = events.get('config:end')
      return !start || Boolean(configEnd && configEnd.t <= start.t)
    })
  }
  return {
    index,
    interactiveMs: round(interactiveEpoch - spawnEpoch),
    interactiveHostMs: round(interactiveHostMs),
    phases,
    milestones,
    terminal: {
      mcp: events.get('mcp:init:done') ? 'done' : events.get('mcp:init:failed') ? 'failed' : 'missing',
      cli: events.get('cli:ready')
        ? 'ready'
        : events.get('cli:failed')
          ? 'failed'
          : events.get('cli:disabled')
            ? 'disabled'
            : 'missing',
      mcpServer: events.get('mcp-server:ready') ? 'ready' : events.get('mcp-server:failed') ? 'failed' : 'missing'
    },
    eventNames: [...events.keys()],
    ordering,
    rendererMarkUsed: Boolean(renderer && interactiveMark)
  }
}

function printStatsTable(title: string, rows: [string, ReturnType<typeof stats>][]) {
  log(title)
  log(
    '  metric'.padEnd(28) +
      'n'.padStart(4) +
      'p50(ms)'.padStart(12) +
      'p95(ms)'.padStart(12) +
      'min(ms)'.padStart(11) +
      'max(ms)'.padStart(11)
  )
  for (const [name, stat] of rows) {
    if (stat.n === 0) continue
    log(
      `  ${name.padEnd(26)}${String(stat.n).padStart(4)}${stat.p50.toFixed(2).padStart(12)}${stat.p95.toFixed(2).padStart(12)}${stat.min.toFixed(2).padStart(11)}${stat.max.toFixed(2).padStart(11)}`
    )
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  ensureBuild(options)
  const configVersion = detectConfigVersion()
  const baseRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-startup-bench-'))
  const samples: any[] = []
  let firstRunEvents: StartupTraceEvent[] | null = null
  let startupStageError: string | null = null
  try {
    log(
      `环境：node=${process.versions.node} electron=${electronVersion} app=${packageJson.version} platform=${process.platform}`
    )
    log(
      `模式：${options.hidden ? 'hidden' : 'visible'}；样本：${options.runs}；模板：配置+SQLite 预热，每次独立 XDG 且 Chromium 缓存为空`
    )
    const templateRoot = await prepareTemplate(baseRoot, configVersion)
    log('预热模板已准备完成')

    for (let index = 1; index <= options.runs; index += 1) {
      const runRoot = path.join(baseRoot, `run-${index}`)
      copyProfile(templateRoot, runRoot)
      const tracePath = path.join(runRoot, 'startup-trace.json')
      const env = makeRunEnv(runRoot, tracePath)
      const instance = await launchInstance(env, options.hidden)
      let client: ReturnType<typeof createCdpClient> | null = null
      try {
        client = await connectPage(instance)
        await waitForInteractive(client)
        const interactiveHostMs = performance.now() - instance.spawnPerf
        const renderer = await readRendererMarks(client)
        const trace = await waitForTraceGroups(tracePath, requiredGroups(options.hidden), 8000)
        if (!trace) fail(`第 ${index} 次冷启动未生成启动 trace`)
        const exited = await closeInstance(client, instance)
        client = null
        if (!exited) fail(`第 ${index} 次冷启动未能正常退出：${instance.stderr()}`)
        const finalTrace = readTrace(tracePath) || trace
        const sample = buildSample(index, instance.spawnEpoch, interactiveHostMs, renderer, finalTrace)
        samples.push(sample)
        if (index === 1) {
          firstRunEvents = finalTrace.events
          log(
            `run 1 renderer 就绪标记=${sample.interactiveMs}ms（可见窗口完成=${sample.milestones.visibleInteractive}ms），窗口事件=${JSON.stringify(sample.milestones)}`
          )
        }
        log(
          `run ${index}/${options.runs}：rendererReady=${sample.interactiveMs}ms，visible=${sample.milestones.visibleInteractive}ms，config=${sample.phases.configCrypto}ms，sqlite=${sample.phases.sqliteOpen}ms，ipc=${sample.phases.ipcRegister}ms，mcp=${sample.phases.mcpInit}ms，cli=${sample.phases.cliStart}ms`
        )
      } catch (error) {
        if (client) client.close()
        await ensureChildStopped(instance)
        startupStageError = `第 ${index} 次冷启动失败：${error?.message || error}\n${instance.stderr()}`
        throw error
      } finally {
        if (client) client.close()
        removeTree(runRoot)
      }
    }

    const phaseNames = Object.keys(samples[0].phases)
    const phaseStats = Object.fromEntries(
      phaseNames.map((name) => [
        name,
        stats(
          samples.map((sample) => sample.phases[name]).filter((value): value is number => typeof value === 'number')
        )
      ])
    )
    const milestoneNames = Object.keys(samples[0].milestones)
    const milestoneStats = Object.fromEntries(
      milestoneNames.map((name) => [
        name,
        stats(
          samples.map((sample) => sample.milestones[name]).filter((value): value is number => typeof value === 'number')
        )
      ])
    )
    const validations = {
      requiredComplete: samples.every((sample) =>
        requiredGroups(options.hidden).every((group) => group.some((name) => sample.eventNames.includes(name)))
      ),
      storageBeforeConfig: samples.every((sample) => sample.ordering.storageBeforeConfig),
      configBeforeServices: samples.every((sample) => sample.ordering.configBeforeServices),
      sampleCount: samples.length,
      interactiveRendererMarkCount: samples.filter((sample) => sample.rendererMarkUsed).length,
      terminalFailures: samples.filter((sample) => Object.values(sample.terminal).includes('failed')).length
    }

    printStatsTable(
      '阶段耗时（ms，nearest-rank p50/p95）：',
      Object.entries(phaseStats).map(([name, value]) => [name, roundStats(value)])
    )
    printStatsTable(
      '里程碑（ms，相对 host spawn；interactive 使用 renderer mark）：',
      Object.entries(milestoneStats).map(([name, value]) => [name, roundStats(value)])
    )
    log(
      `顺序校验：storage→config ${validations.storageBeforeConfig ? '通过' : '未通过'}；config/crypto→依赖服务 ${validations.configBeforeServices ? '通过' : '未通过'}`
    )
    log(
      `样本完整性：${validations.requiredComplete ? '通过' : '未通过'}；renderer mark 使用 ${validations.interactiveRendererMarkCount}/${samples.length}；后台失败样本 ${validations.terminalFailures}`
    )

    const summary = {
      generatedAt: new Date().toISOString(),
      environment: {
        platform: process.platform,
        arch: process.arch,
        node: process.versions.node,
        electron: electronVersion,
        app: packageJson.version,
        cpuModel: os.cpus()[0]?.model || '',
        cpuCores: os.cpus().length,
        totalMemoryMiB: Math.round(os.totalmem() / 1024 / 1024)
      },
      options,
      runCount: samples.length,
      validations,
      phases: Object.fromEntries(Object.entries(phaseStats).map(([name, value]) => [name, roundStats(value)])),
      milestones: Object.fromEntries(Object.entries(milestoneStats).map(([name, value]) => [name, roundStats(value)])),
      samples: samples.map((sample) => ({
        index: sample.index,
        interactiveMs: sample.interactiveMs,
        interactiveHostMs: sample.interactiveHostMs,
        phases: sample.phases,
        milestones: sample.milestones,
        terminal: sample.terminal,
        ordering: sample.ordering,
        rendererMarkUsed: sample.rendererMarkUsed
      })),
      firstRunEvents
    }
    if (options.out) {
      const outPath = path.resolve(process.cwd(), options.out)
      fs.mkdirSync(path.dirname(outPath), { recursive: true })
      fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf8')
      log(`基线 JSON 已写入：${outPath}`)
    }
    if (!validations.requiredComplete || !validations.storageBeforeConfig || !validations.configBeforeServices) {
      fail('冷启动基线未通过完整性或依赖顺序校验')
    }
  } catch (error) {
    if (startupStageError) process.stderr.write(`${startupStageError}\n`)
    throw error
  } finally {
    if (process.env.NTB_STARTUP_BENCH_KEEP === '1') log(`保留临时目录：${baseRoot}`)
    else removeTree(baseRoot)
  }
}

main().catch((error) => {
  process.stderr.write(`[startup-bench] 失败：${error.message}\n`)
  process.exit(1)
})
