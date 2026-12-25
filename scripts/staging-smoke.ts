import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const rootDir = path.resolve(import.meta.dirname, '..')
const mainEntry = path.join(rootDir, 'out', 'main', 'index.js')
const runtimeErrorPattern =
  /Cannot find module|MODULE_NOT_FOUND|ERR_DLOPEN_FAILED|NODE_MODULE_VERSION|compiled against a different Node\.js version/i

let capturedOutput = ''

function log(message: string) {
  process.stdout.write(`[staging] ${message}\n`)
}

function fail(message: string): never {
  throw new Error(message)
}

function ensureBuild() {
  if (fs.existsSync(mainEntry)) return
  log('out/ 不存在，先执行 electron-vite build')
  const result = spawnSync('npx', ['electron-vite', 'build'], { cwd: rootDir, stdio: 'inherit' })
  if (result.error) fail(`无法执行 electron-vite build：${result.error.message}`)
  if (result.status !== 0) fail('electron-vite build 失败')
}

function npmCommand() {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm'
}

function nodeHeadersRoot() {
  const prefix = path.resolve(path.dirname(process.execPath), '..')
  return fs.existsSync(path.join(prefix, 'include', 'node')) ? prefix : ''
}

function getFreePort() {
  return new Promise<number>((resolve, reject) => {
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

async function waitForTarget(port, timeoutMs, getExit) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const exit = getExit()
    if (exit) fail(`Electron 进程提前退出（code=${exit.code}, signal=${exit.signal}）`)
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`)
      const targets = await response.json()
      const page = targets.find(
        (item) =>
          item.type === 'page' &&
          item.webSocketDebuggerUrl &&
          !String(item.url || '')
            .toLowerCase()
            .includes('splash.html')
      )
      if (page) return page
    } catch {
      // CDP 尚未就绪
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  fail(`等待 CDP 页面超时（端口 ${port}）`)
}

function createCdpClient(url) {
  const socket = new globalThis.WebSocket(url)
  const pending = new Map()
  const events = []
  let nextId = 1

  socket.addEventListener('message', (event) => {
    const payload = JSON.parse(String(event.data))
    if (payload.id && pending.has(payload.id)) {
      const { resolve, reject } = pending.get(payload.id)
      pending.delete(payload.id)
      if (payload.error) reject(new Error(payload.error.message || 'CDP 调用失败'))
      else resolve(payload.result)
      return
    }
    events.push(payload)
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

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`CDP 调用超时：${method}`))
      }, 20000)
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        }
      })
      socket.send(JSON.stringify({ id, method, params }))
    })

  return { opened, send, events, close: () => socket.close() }
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    timeout: 15000
  })
  if (result.exceptionDetails) {
    fail(`页面执行异常：${result.exceptionDetails.text || '未知错误'}`)
  }
  return result.result?.value
}

async function waitForCondition(client, expression, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await evaluate(client, expression)) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  fail(message)
}

function pageExceptions(events) {
  return events
    .filter((event) => event.method === 'Runtime.exceptionThrown')
    .map((event) => event.params?.exceptionDetails?.exception?.description || event.params?.exceptionDetails?.text)
    .filter(Boolean)
}

function listFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return []
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name)
    return entry.isDirectory() ? listFiles(fullPath) : [fullPath]
  })
}

function readLogFiles(directory: string): string {
  return listFiles(directory)
    .filter((file) => file.endsWith('.log'))
    .map((file) => {
      try {
        return fs.readFileSync(file, 'utf8')
      } catch {
        return ''
      }
    })
    .join('\n')
}

function copyIfExists(source: string, destination: string) {
  if (!fs.existsSync(source)) return
  fs.copyFileSync(source, destination)
}

function assertProductionInstall(stageDir: string) {
  const packageJson = JSON.parse(fs.readFileSync(path.join(stageDir, 'package.json'), 'utf8'))
  const missingDependencies = Object.keys(packageJson.dependencies || {}).filter(
    (name) => !fs.existsSync(path.join(stageDir, 'node_modules', name, 'package.json'))
  )
  if (missingDependencies.length) {
    fail(`staging 缺少生产依赖：${missingDependencies.join(', ')}`)
  }

  for (const name of ['electron', 'electron-builder', 'electron-vite', 'vite', 'vitest']) {
    if (fs.existsSync(path.join(stageDir, 'node_modules', name, 'package.json'))) {
      fail(`staging 意外安装了仅开发依赖：${name}`)
    }
  }
}

function assertNoRuntimeLoadErrors(logsDir: string) {
  const logText = readLogFiles(logsDir)
  const output = `${capturedOutput}\n${logText}`
  const match = output.match(runtimeErrorPattern)
  if (match) fail(`运行日志出现模块/原生加载错误：${match[0]}`)
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return
  child.kill('SIGTERM')
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve()
    }, 5000)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

async function main() {
  ensureBuild()
  const port = await getFreePort()
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-staging-'))
  const stageDir = path.join(tempRoot, 'app')
  const xdg = {
    config: path.join(tempRoot, 'config'),
    data: path.join(tempRoot, 'data'),
    cache: path.join(tempRoot, 'cache'),
    state: path.join(tempRoot, 'state')
  }
  const logsDir = path.join(xdg.state, 'ntoolbox', 'logs')
  let child = null
  let client = null
  let exitInfo = null

  try {
    log('创建隔离 staging 目录，复制构建产物与资源')
    fs.mkdirSync(stageDir, { recursive: true })
    for (const file of ['package.json', 'package-lock.json', '.npmrc']) {
      copyIfExists(path.join(rootDir, file), path.join(stageDir, file))
    }
    if (!fs.existsSync(path.join(rootDir, 'resources'))) fail('resources 目录不存在')
    fs.cpSync(path.join(rootDir, 'out'), path.join(stageDir, 'out'), { recursive: true })
    fs.cpSync(path.join(rootDir, 'resources'), path.join(stageDir, 'resources'), { recursive: true })

    for (const file of ['out/main/index.js', 'out/preload/index.js', 'out/renderer/index.html']) {
      if (!fs.existsSync(path.join(stageDir, file))) fail(`staging 缺少构建产物：${file}`)
    }

    log('执行 npm ci --omit=dev（仅生产依赖）')
    const headersRoot = nodeHeadersRoot()
    const install = spawnSync(npmCommand(), ['ci', '--omit=dev', '--no-audit', '--no-fund'], {
      cwd: stageDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        npm_config_devdir: path.join(tempRoot, 'node-gyp'),
        ...(headersRoot ? { npm_config_nodedir: headersRoot } : {})
      },
      shell: process.platform === 'win32'
    })
    if (install.error) fail(`无法执行 npm ci：${install.error.message}`)
    if (install.status !== 0) fail(`staging 生产依赖安装失败（exit ${install.status}）`)
    assertProductionInstall(stageDir)
    log('生产依赖安装完成，未包含仅开发依赖')

    for (const root of Object.values(xdg)) fs.mkdirSync(root, { recursive: true })
    const env = {
      ...process.env,
      XDG_CONFIG_HOME: xdg.config,
      XDG_DATA_HOME: xdg.data,
      XDG_CACHE_HOME: xdg.cache,
      XDG_STATE_HOME: xdg.state,
      ELECTRON_DISABLE_SECURITY_WARNINGS: '1'
    }

    log('启动 staging Electron 应用')
    child = spawn(electronPath, [stageDir, `--remote-debugging-port=${port}`, '--no-sandbox'], {
      cwd: stageDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    child.on('exit', (code, signal) => {
      exitInfo = { code, signal }
    })
    child.stdout.on('data', (chunk) => {
      capturedOutput += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      capturedOutput += String(chunk)
    })

    const target = await waitForTarget(port, 60000, () => exitInfo)
    log(`CDP 已就绪：${target.url}`)
    client = createCdpClient(target.webSocketDebuggerUrl)
    await client.opened
    await client.send('Runtime.enable')
    await client.send('Page.enable')

    await waitForCondition(
      client,
      "document.readyState === 'complete' && Boolean(document.querySelector('#app')) && document.querySelector('#app').children.length > 0",
      30000,
      'Vue 应用未在 30 秒内挂载'
    )

    const bridge = await evaluate(
      client,
      "typeof window.electronAPI === 'object' && typeof window.electronAPI.getConfig === 'function'"
    )
    if (!bridge) fail('preload 桥接未生效（window.electronAPI.getConfig 缺失）')

    const config = await evaluate(
      client,
      'window.electronAPI.getConfig().then((value) => Boolean(value && value.appearance && value.app))'
    )
    if (!config) fail('getConfig IPC 未返回有效配置')

    const initialText = await evaluate(client, 'document.body.innerText.length')
    if (!initialText || initialText < 20) fail('首页内容为空')

    await evaluate(client, "location.hash = '#/'")
    await waitForCondition(
      client,
      "location.hash === '#/' && Boolean(document.querySelector('header'))",
      15000,
      '首页标题栏未渲染'
    )

    await evaluate(client, "location.hash = '#/settings'")
    await waitForCondition(
      client,
      "location.hash === '#/settings' && document.body.innerText.length > 20",
      15000,
      '设置页未在 15 秒内渲染'
    )
    await evaluate(client, "location.hash = '#/settings?tab=storage'")
    await waitForCondition(
      client,
      "location.hash === '#/settings?tab=storage' && document.body.innerText.includes('保留策略')",
      15000,
      '设置页存储标签未渲染'
    )
    log('配置读取与关键页面通过：首页、设置 → 存储')

    await evaluate(client, "location.hash = '#/help/plugin-development'")
    await waitForCondition(
      client,
      "location.hash === '#/help/plugin-development' && document.body.innerText.includes('plugin.json') && document.body.innerText.includes('快速开始')",
      15000,
      '插件开发说明页未渲染'
    )
    log('关键页面通过：插件开发说明')

    const exceptions = pageExceptions(client.events)
    if (exceptions.length > 0) fail(`页面出现未捕获异常：\n${exceptions.join('\n')}`)

    assertNoRuntimeLoadErrors(logsDir)
    log('启动冒烟通过：生产依赖完整、应用挂载、配置读取、关键页面正常，未发现模块/原生加载错误')
  } finally {
    client?.close()
    await stopChild(child)
    fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error)
  if (capturedOutput.trim()) {
    process.stderr.write(`[staging] Electron 输出（尾部）：\n${capturedOutput.trim().slice(-6000)}\n`)
  }
  process.stderr.write(`[staging] 失败：${message}\n`)
  process.exit(1)
})
