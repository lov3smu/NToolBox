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
const rootPackage = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
const electronPackage = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'node_modules', 'electron', 'package.json'), 'utf8')
)
const DEFAULT_FILE_SIZES = [1000, 10000, 50000]
const DEFAULT_CLIPBOARD_ENTRIES = 1000
// 与 renderer 的 CLIPBOARD_RENDER_BATCH（useClipboardHistory.ts）保持一致
const DEFAULT_CLIPBOARD_RENDER_WINDOW = 120
const debugMode = process.env.LIST_BASELINE_DEBUG === '1'
let routeTimeoutOverride = 0
let screenshotDir = ''
let includeGrid = false
let forceTimerShim = false
let themeOverride = ''
let viewportOverride: { width: number; height: number } | null = null

function argValue(name: string) {
  const prefix = `--${name}=`
  const match = process.argv.find((arg) => arg.startsWith(prefix))
  return match ? match.slice(prefix.length) : ''
}

function log(message: string) {
  process.stdout.write(`[list-baseline] ${message}\n`)
}

function fail(message: string): never {
  throw new Error(message)
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function roundTo(value, digits = 2) {
  const factor = 10 ** digits
  return Math.round(Number(value) * factor) / factor
}

function summarize(samples) {
  const sorted = (samples || []).filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return { count: 0, p50Ms: null, p95Ms: null, minMs: null, maxMs: null }
  const pick = (ratio) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1))]
  return {
    count: sorted.length,
    p50Ms: roundTo(pick(0.5)),
    p95Ms: roundTo(pick(0.95)),
    minMs: roundTo(sorted[0]),
    maxMs: roundTo(sorted[sorted.length - 1])
  }
}

function ensureBuild() {
  if (fs.existsSync(mainEntry)) return
  log('out/ 不存在，先执行 electron-vite build')
  const result = spawnSync('npx', ['electron-vite', 'build'], { cwd: rootDir, stdio: 'inherit' })
  if (result.error) fail(`无法执行 electron-vite build：${result.error.message}`)
  if (result.status !== 0) fail('electron-vite build 失败')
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

function createCdpClient(url, callTimeoutMs = 300000) {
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
      }, callTimeoutMs)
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

async function evaluate(client, expression, timeoutMs = 60000) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    timeout: timeoutMs
  })
  if (result.exceptionDetails) {
    const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text
    fail(`页面执行异常：${description || '未知错误'}`)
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
    .slice(-5)
}

async function probeAnimationFrame(client) {
  return evaluate(
    client,
    `new Promise((resolve) => {
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        resolve('timeout')
      }, 1000)
      requestAnimationFrame(() => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve('ok')
      })
    })`,
    5000
  )
}

// Route transitions use requestAnimationFrame. Some local/headless display stacks stop
// delivering frames after Electron starts, which stalls remount measurements; use a
// timer shim only in this harness without changing product code.
async function ensureAnimationFrames(client, name) {
  if (!forceTimerShim && (await probeAnimationFrame(client)) === 'ok') return 'native'

  log(
    `[${name}] ${
      forceTimerShim ? '按 --force-timer-shim 强制安装' : 'requestAnimationFrame 未触发，安装'
    }仅用于基线测时的定时器 shim`
  )
  await evaluate(
    client,
    `(() => {
      window.requestAnimationFrame = (callback) => setTimeout(() => callback(performance.now()), 16)
      window.cancelAnimationFrame = (id) => clearTimeout(id)
    })()`
  )
  if ((await probeAnimationFrame(client)) !== 'ok') {
    fail('页面动画帧不可用，无法稳定测量路由挂载')
  }
  return 'timer-shim'
}

async function waitForAppReady(client) {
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
    'window.electronAPI.getConfig().then((value) => Boolean(value && value.app && value.appearance))'
  )
  if (!config) fail('getConfig IPC 未返回有效配置')
}

async function ensureHome(client) {
  await evaluate(client, "location.hash = '#/'")
  await waitForCondition(
    client,
    "location.hash === '#/' && Boolean(document.querySelector('header'))",
    30000,
    '首页标题栏未渲染'
  )
  await waitForRouteTransitionToFinish(client)
}

async function waitForRouteTransitionToFinish(client, timeoutMs = 15000) {
  await waitForCondition(
    client,
    "!document.querySelector('.page-enter-active, .page-leave-active')",
    timeoutMs,
    '页面过渡动画未结束'
  )
}

async function navigateHome(client, absentExpression) {
  await evaluate(client, "location.hash = '#/'")
  try {
    await waitForCondition(
      client,
      `location.hash === '#/' && Boolean(document.querySelector('header')) && ${absentExpression}`,
      60000,
      '返回首页时旧列表未清理'
    )
  } catch {
    const diagnostic = await evaluate(
      client,
      `({
        hash: location.hash,
        href: location.href,
        title: document.title,
        hasHeader: Boolean(document.querySelector('header')),
        transitioning: Boolean(document.querySelector('.page-enter-active, .page-leave-active')),
        clipboardItems: document.querySelectorAll('.clipboard-item').length,
        fileItems: document.querySelectorAll('.file-item').length,
        bodyTextLength: document.body.innerText.length
      })`
    ).catch(() => null)
    fail(`返回首页时旧列表未清理：${JSON.stringify(diagnostic)}`)
  }
  await waitForRouteTransitionToFinish(client)
  await evaluate(client, 'new Promise((resolve) => setTimeout(resolve, 16))')
}

async function measureRouteMount(client, hash, readyExpression, timeoutMs) {
  const expression = `(async () => {
    const start = performance.now()
    location.hash = ${JSON.stringify(hash)}
    const deadline = start + ${timeoutMs}
    while (performance.now() < deadline) {
      if (${readyExpression}) return { ok: true, elapsedMs: performance.now() - start }
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return { ok: false, elapsedMs: performance.now() - start }
  })()`
  const result = await evaluate(client, expression, timeoutMs + 15000)
  if (!result?.ok) {
    const diagnostic = await evaluate(
      client,
      `({
        hash: location.hash,
        title: document.title,
        hasHeader: Boolean(document.querySelector('header')),
        transitioning: Boolean(document.querySelector('.page-enter-active, .page-leave-active')),
        clipboardItems: document.querySelectorAll('.clipboard-item').length,
        fileItems: document.querySelectorAll('.file-item').length,
        appChildren: document.querySelector('#app')?.children.length || 0,
        bodyTextLength: document.body.innerText.length,
        exceptions: ${JSON.stringify(pageExceptions(client.events))}${debugMode ? ', bodyText: document.body.innerText.slice(0, 200)' : ''}
      })`
    ).catch(() => null)
    fail(`页面渲染超时：${hash}；${JSON.stringify(diagnostic)}`)
  }
  await waitForRouteTransitionToFinish(client)
  return roundTo(result.elapsedMs, 2)
}

async function getDomStats(client, itemSelector) {
  return evaluate(
    client,
    `({
      totalNodes: document.querySelectorAll('*').length,
      itemNodes: document.querySelectorAll(${JSON.stringify(itemSelector)}).length
    })`,
    60000
  )
}

async function getHeapUsedMB(client) {
  await client.send('HeapProfiler.enable').catch(() => {})
  await client.send('HeapProfiler.collectGarbage').catch(() => {})
  const usage = await client.send('Runtime.getHeapUsage')
  return roundTo(Number(usage?.usedSize || 0) / (1024 * 1024), 1)
}

function makeClipboardEntries(count) {
  const now = Date.now()
  return Array.from({ length: count }, (_, index) => ({
    id: `baseline-clip-${String(index).padStart(4, '0')}`,
    type: 'text',
    text: `clipboard-baseline-${String(index).padStart(4, '0')} synthetic clipboard entry for list baseline`,
    fingerprint: `baseline-clip-fingerprint-${index}`,
    pinned: false,
    createdAt: now - index * 1000,
    updatedAt: now - index * 1000
  }))
}

function clipboardSearchIndexes(count) {
  if (count <= 0) return []
  if (count <= 10) return Array.from({ length: count }, (_, index) => index)
  return Array.from({ length: 10 }, (_, index) => Math.round((index * (count - 1)) / 9))
}

function createSyntheticFiles(dir: string, count: number) {
  fs.mkdirSync(dir, { recursive: true })
  for (let index = 0; index < count; index += 1) {
    const name = `entry-${String(index).padStart(6, '0')}.txt`
    fs.writeFileSync(path.join(dir, name), `synthetic file ${index}\n`, 'utf8')
  }
}

function writeSessionConfig(xdg, options) {
  const configPath = path.join(xdg.config, 'ntoolbox', 'config.json')
  fs.mkdirSync(path.dirname(configPath), { recursive: true })
  const config = {
    config_version: 4,
    app: {
      first_launch_done: true,
      onboarding_done: true,
      cli_server_enabled: false
    },
    appearance: { language: 'zh-CN', ...(themeOverride ? { theme: themeOverride } : {}) },
    update: { auto_update: false },
    clipboard_history: {
      persist: true,
      max_entries: options.clipboardMaxEntries || DEFAULT_CLIPBOARD_ENTRIES
    },
    file_manager: { root_path: options.fileManagerRoot || '' }
  }
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2))
}

function writeClipboardSeed(xdg, entries) {
  const historyPath = path.join(xdg.data, 'ntoolbox', 'clipboard-history.json')
  fs.mkdirSync(path.dirname(historyPath), { recursive: true })
  fs.writeFileSync(historyPath, JSON.stringify({ entries, paused: true }, null, 2))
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

let tempRoot = ''

async function withSession(name, options, action) {
  const sessionDir = path.join(tempRoot, `session-${name}`)
  const xdg = {
    config: path.join(sessionDir, 'config'),
    data: path.join(sessionDir, 'data'),
    cache: path.join(sessionDir, 'cache'),
    state: path.join(sessionDir, 'state')
  }
  for (const root of Object.values(xdg)) fs.mkdirSync(root, { recursive: true })
  writeSessionConfig(xdg, options)
  writeClipboardSeed(xdg, options.clipboardEntries || [])

  const port = await getFreePort()
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: xdg.config,
    XDG_DATA_HOME: xdg.data,
    XDG_CACHE_HOME: xdg.cache,
    XDG_STATE_HOME: xdg.state,
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1'
  }
  let child = null
  let client = null
  let exitInfo = null
  let sessionOutput = ''
  const appendOutput = (chunk) => {
    sessionOutput = `${sessionOutput}${String(chunk)}`.slice(-20000)
  }

  try {
    child = spawn(
      electronPath,
      [
        rootDir,
        `--remote-debugging-port=${port}`,
        '--no-sandbox',
        '--disable-gpu',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows'
      ],
      {
        cwd: rootDir,
        env,
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
    child.on('exit', (code, signal) => {
      exitInfo = { code, signal }
    })
    child.stdout.on('data', appendOutput)
    child.stderr.on('data', appendOutput)

    const target = await waitForTarget(port, 60000, () => exitInfo)
    log(`[${name}] CDP 已就绪：${target.url}`)
    client = createCdpClient(target.webSocketDebuggerUrl)
    await client.opened
    await client.send('Runtime.enable')
    await client.send('Page.enable')
    if (viewportOverride) {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: viewportOverride.width,
        height: viewportOverride.height,
        deviceScaleFactor: 1,
        mobile: false
      })
    }
    await waitForAppReady(client)
    const animationFrameMode = await ensureAnimationFrames(client, name)
    const visibilityState = await evaluate(client, 'document.visibilityState')
    log(`[${name}] 页面可见性：${visibilityState}，动画帧模式：${animationFrameMode}`)
    return await action({ client, visibilityState, animationFrameMode })
  } catch (error) {
    if (debugMode && sessionOutput.trim()) {
      process.stderr.write(`[list-baseline] [${name}] Electron 输出（尾部）：\n${sessionOutput.trim()}\n`)
    }
    throw error
  } finally {
    client?.close()
    await stopChild(child)
  }
}

async function captureScreenshot(client, filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const result = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
  if (!result?.data) fail(`截图失败：${filePath}`)
  fs.writeFileSync(filePath, Buffer.from(result.data, 'base64'))
  log(`截图：${filePath}`)
}

async function getFileListState(client) {
  return evaluate(
    client,
    `({
      virtualized: document.querySelector('.file-list')?.classList.contains('virtualized') || false,
      totalItems: Number(document.querySelector('.file-list')?.dataset.totalItems || 0),
      renderedItems: document.querySelectorAll('.file-item').length
    })`
  )
}

async function switchViewMode(client, mode) {
  const buttonIndex = mode === 'grid' ? 1 : 0
  const clicked = await evaluate(
    client,
    `(() => {
      const button = document.querySelectorAll('.file-explorer .segmented-item')[${buttonIndex}]
      if (!button) return false
      button.click()
      return true
    })()`
  )
  if (!clicked) fail(`未找到${mode === 'grid' ? '网格' : '列表'}视图按钮`)
  await waitForCondition(
    client,
    `(() => {
      const list = document.querySelector('.file-list')
      return Boolean(list) && list.classList.contains('${mode}') && document.querySelectorAll('.file-item').length > 0
    })()`,
    30000,
    `切换到${mode === 'grid' ? '网格' : '列表'}视图失败`
  )
}

async function verifyListScroll(client) {
  return evaluate(
    client,
    `(async () => {
      const scroll = document.querySelector('.fx-scroll')
      if (!scroll) return { ok: false, error: '未找到 .fx-scroll' }
      const getFirst = () => document.querySelector('.file-item .item-name')?.textContent || ''
      const waitFor = async (predicate, timeout = 5000) => {
        const deadline = performance.now() + timeout
        while (performance.now() < deadline) {
          if (predicate()) return true
          await new Promise((resolve) => setTimeout(resolve, 16))
        }
        return predicate()
      }
      const initialFirst = getFirst()
      const initialScrollTop = scroll.scrollTop
      const initialRendered = document.querySelectorAll('.file-item').length
      if (!initialFirst) return { ok: false, error: '列表没有首项' }
      scroll.scrollTop = scroll.scrollHeight
      const moved = await waitFor(() => {
        const current = getFirst()
        return Boolean(current) && current !== initialFirst
      })
      let manualMoved = false
      if (!moved) {
        scroll.dispatchEvent(new Event('scroll', { bubbles: true }))
        manualMoved = await waitFor(() => {
          const current = getFirst()
          return Boolean(current) && current !== initialFirst
        })
      }
      const afterFirst = getFirst()
      const renderedAfterScroll = document.querySelectorAll('.file-item').length
      const state = {
        scrollTop: scroll.scrollTop,
        scrollHeight: scroll.scrollHeight,
        clientHeight: scroll.clientHeight
      }
      scroll.scrollTop = 0
      const reset = await waitFor(() => getFirst() === initialFirst)
      return {
        ok: moved && reset && renderedAfterScroll > 0,
        automaticScrollUpdated: moved,
        manualScrollUpdated: manualMoved,
        initialFirst,
        initialScrollTop,
        afterFirst,
        initialRendered,
        renderedAfterScroll,
        reset,
        state
      }
    })()`,
    30000
  )
}

async function measureClipboardHistory(client) {
  return evaluate(
    client,
    `(async () => {
      const samples = []
      let entries = 0
      let bytes = 0
      for (let index = 0; index < 10; index += 1) {
        const start = performance.now()
        const state = await window.electronAPI.clipboardHistory()
        samples.push(performance.now() - start)
        const list = Array.isArray(state?.entries) ? state.entries : []
        entries = list.length
        if (index === 0) bytes = new TextEncoder().encode(JSON.stringify(state)).length
      }
      return { ok: true, samples, entries, bytes }
    })()`,
    180000
  )
}

async function measureClipboardSearch(client, expectedEntries, expectedRendered) {
  const indexes = clipboardSearchIndexes(expectedEntries)
  return evaluate(
    client,
    `(async () => {
      const input =
        document.querySelector('input.clipboard-search') ||
        document.querySelector('.clipboard-search input') ||
        document.querySelector('input[placeholder="搜索剪贴板内容"]')
      if (!input) return { ok: false, error: '未找到剪贴板搜索输入框', samples: [] }
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      const setValue = (value) => {
        setter.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const countItems = () => document.querySelectorAll('.clipboard-item').length
      const waitFor = async (predicate, timeout = 5000) => {
        const deadline = performance.now() + timeout
        while (performance.now() < deadline) {
          if (predicate()) return true
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
        return predicate()
      }
      const samples = []
      for (const index of ${JSON.stringify(indexes)}) {
        const marker = 'clipboard-baseline-' + String(index).padStart(4, '0')
        setValue('')
        if (!(await waitFor(() => countItems() === ${expectedRendered}))) {
          return { ok: false, error: '搜索前列表未恢复全部条目', samples }
        }
        const start = performance.now()
        setValue(marker)
        const matched = await waitFor(() => {
          const items = document.querySelectorAll('.clipboard-item')
          return items.length === 1 && items[0].innerText.includes(marker)
        })
        samples.push(performance.now() - start)
        if (!matched) return { ok: false, error: '搜索未命中：' + marker, samples }
      }
      setValue('')
      const reset = await waitFor(() => countItems() === ${expectedRendered})
      return reset ? { ok: true, samples } : { ok: false, error: '搜索结束后列表未恢复', samples }
    })()`,
    180000
  )
}

async function measureClipboardSelection(client, expectedEntries, expectedRendered) {
  return evaluate(
    client,
    `(async () => {
      const waitFor = async (predicate, timeout = 10000) => {
        const deadline = performance.now() + timeout
        while (performance.now() < deadline) {
          if (predicate()) return true
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
        return predicate()
      }
      const findButton = (text) =>
        Array.from(document.querySelectorAll('button')).find((button) => button.innerText.trim() === text)
      if (document.querySelectorAll('.clipboard-item').length !== ${expectedRendered}) {
        return { ok: false, error: '列表条目数不符，无法测选择' }
      }
      const startButton = findButton('选择')
      if (!startButton) return { ok: false, error: '未找到“选择”按钮' }
      const start = performance.now()
      startButton.click()
      if (!(await waitFor(() => Boolean(document.querySelector('.clipboard-bulk'))))) {
        return { ok: false, error: '批量操作栏未出现' }
      }
      const checkbox = document.querySelector('.clipboard-bulk input[type="checkbox"]')
      if (!checkbox) return { ok: false, error: '未找到全选复选框' }
      checkbox.click()
      const bulkCount = () => document.querySelector('.clipboard-bulk-count')?.innerText || ''
      const scope = () => document.querySelector('.clipboard-bulk-scope')?.innerText || ''
      const selected = await waitFor(
        () =>
          document.querySelectorAll('.clipboard-item.selected').length === ${expectedRendered} &&
          bulkCount().includes(String(${expectedEntries})) &&
          scope().includes(String(${expectedEntries}))
      )
      const selectedNodes = document.querySelectorAll('.clipboard-item.selected').length
      const selectedTotal = bulkCount()
      const scopeText = scope()
      const elapsedMs = performance.now() - start
      return selected
        ? {
            ok: true,
            elapsedMs,
            selectedCount: ${expectedEntries},
            selectedNodes,
            selectedTotal,
            scopeText
          }
        : {
            ok: false,
            error: '全选后选中条目数或范围提示不符',
            elapsedMs,
            selectedCount: ${expectedEntries},
            selectedNodes,
            selectedTotal,
            scopeText
          }
    })()`,
    60000
  )
}

async function measureClipboardLoadMore(client, expectedEntries, expectedRendered) {
  const expectedNext = Math.min(expectedRendered * 2, expectedEntries)
  if (expectedNext === expectedRendered) {
    return { ok: true, skipped: true, before: expectedRendered, after: expectedRendered }
  }
  return evaluate(
    client,
    `(async () => {
      const waitFor = async (predicate, timeout = 5000) => {
        const deadline = performance.now() + timeout
        while (performance.now() < deadline) {
          if (predicate()) return true
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
        return predicate()
      }
      const button = document.querySelector('.clipboard-load-more')
      if (!button) return { ok: false, error: '未找到“显示更多”按钮' }
      const before = document.querySelectorAll('.clipboard-item').length
      if (before !== ${expectedRendered}) {
        return { ok: false, error: '点击显示更多前渲染条目数不符', before }
      }
      const start = performance.now()
      button.click()
      const expanded = await waitFor(
        () =>
          document.querySelectorAll('.clipboard-item').length === ${expectedNext} &&
          document.querySelectorAll('.clipboard-item.selected').length === ${expectedNext}
      )
      return expanded
        ? {
            ok: true,
            before,
            after: document.querySelectorAll('.clipboard-item').length,
            selectedNodes: document.querySelectorAll('.clipboard-item.selected').length,
            hasMore: Boolean(document.querySelector('.clipboard-load-more')),
            elapsedMs: performance.now() - start
          }
        : {
            ok: false,
            error: '显示更多后渲染条目数或已选节点不符',
            before,
            after: document.querySelectorAll('.clipboard-item').length,
            selectedNodes: document.querySelectorAll('.clipboard-item.selected').length
          }
    })()`,
    30000
  )
}

async function runClipboardScenario(entryCount = DEFAULT_CLIPBOARD_ENTRIES) {
  const entries = makeClipboardEntries(entryCount)
  const renderedWindow = Math.min(DEFAULT_CLIPBOARD_RENDER_WINDOW, entries.length)
  return withSession(
    'clipboard',
    { fileManagerRoot: '', clipboardEntries: entries, clipboardMaxEntries: entryCount },
    async ({ client, visibilityState, animationFrameMode }) => {
      await ensureHome(client)
      log('[clipboard] 测量 clipboardHistory IPC')
      const history = await measureClipboardHistory(client)
      if (!history.ok) fail('剪贴板历史读取失败')
      if (history.entries !== entries.length) {
        fail(`剪贴板条目数不符：期望 ${entries.length}，实际 ${history.entries}`)
      }
      const heapBeforeMB = await getHeapUsedMB(client)

      const ready = `location.hash === '#/clipboard' && document.querySelectorAll('.clipboard-item').length === ${renderedWindow}`
      const timeoutMs = routeTimeoutOverride || 90000
      log(`[clipboard] 初次挂载（${history.entries} 条）`)
      const initialMountMs = await measureRouteMount(client, '#/clipboard', ready, timeoutMs)
      const warmMountSamplesMs = []
      for (let index = 0; index < 4; index += 1) {
        await navigateHome(client, "!document.querySelector('.clipboard-item')")
        log(`[clipboard] 预热挂载 ${index + 1}/4`)
        warmMountSamplesMs.push(await measureRouteMount(client, '#/clipboard', ready, timeoutMs))
      }

      const dom = await getDomStats(client, '.clipboard-item')
      const heapAfterMB = await getHeapUsedMB(client)
      if (dom.itemNodes !== renderedWindow) {
        fail(`Clipboard 初始渲染窗口不符：期望 ${renderedWindow}，实际 ${dom.itemNodes}`)
      }

      log('[clipboard] 测量搜索过滤')
      let search
      try {
        search = await measureClipboardSearch(client, history.entries, renderedWindow)
      } catch (error) {
        search = { ok: false, error: errorMessage(error), samples: [] }
      }
      log('[clipboard] 测量全选')
      let selection
      try {
        selection = await measureClipboardSelection(client, history.entries, renderedWindow)
      } catch (error) {
        selection = { ok: false, error: errorMessage(error) }
      }
      log('[clipboard] 测量显示更多')
      let loadMore
      try {
        loadMore = await measureClipboardLoadMore(client, history.entries, renderedWindow)
      } catch (error) {
        loadMore = { ok: false, error: errorMessage(error) }
      }

      return {
        requestedEntries: entries.length,
        loadedEntries: history.entries,
        renderWindow: {
          batch: DEFAULT_CLIPBOARD_RENDER_WINDOW,
          initialItems: renderedWindow,
          domItems: dom.itemNodes
        },
        historyRead: {
          ...summarize(history.samples),
          samplesMs: history.samples.map((value) => roundTo(value, 2)),
          bytes: history.bytes
        },
        mount: {
          initialMs: initialMountMs,
          warm: {
            ...summarize(warmMountSamplesMs),
            samplesMs: warmMountSamplesMs
          }
        },
        search: {
          ok: search.ok,
          ...(search.error ? { error: search.error } : {}),
          ...summarize(search.samples),
          samplesMs: (search.samples || []).map((value) => roundTo(value, 2))
        },
        selection,
        loadMore,
        dom,
        heap: { beforeMB: heapBeforeMB, afterMB: heapAfterMB },
        visibilityState,
        animationFrameMode,
        notes: [
          '剪贴板数据集条数由 --clipboard-entries 指定（默认 1000），写入旧版 clipboard-history.json 导入，且以 paused=true 初始化，避免轮询系统剪贴板。',
          'DOM 只保留初始 120 条渲染窗口；搜索覆盖全部历史并在清空后恢复 120 条窗口；全选作用于当前筛选结果的全部条目（包含未渲染项），随后点击“显示更多”验证窗口内选中状态保留。',
          '未执行复制动作，以免覆盖用户系统剪贴板。'
        ]
      }
    }
  )
}

async function measureReadDirectory(client, dir, expectedEntries) {
  return evaluate(
    client,
    `(async () => {
      const samples = []
      let items = 0
      let directories = 0
      let bytes = 0
      for (let index = 0; index < 5; index += 1) {
        const start = performance.now()
        const result = await window.electronAPI.readDirectory(${JSON.stringify(dir)}, { scope: 'file-manager' })
        samples.push(performance.now() - start)
        if (!result?.success) {
          return { ok: false, error: result?.error || '读取目录失败', samples }
        }
        const files = Array.isArray(result.files) ? result.files : []
        const dirs = Array.isArray(result.directories) ? result.directories : []
        items = files.length
        directories = dirs.length
        if (index === 0) bytes = new TextEncoder().encode(JSON.stringify(result)).length
      }
      if (items !== ${expectedEntries} || directories !== 0) {
        return { ok: false, error: '目录内容与预期不符', samples, items, directories }
      }
      return { ok: true, samples, items, directories, bytes }
    })()`,
    240000
  )
}

async function runFileExplorerScenario(size, dir) {
  return withSession(
    `files-${size}`,
    { fileManagerRoot: dir, clipboardEntries: [] },
    async ({ client, visibilityState, animationFrameMode }) => {
      await ensureHome(client)
      log(`[files-${size}] 测量 readDirectory IPC`)
      const read = await measureReadDirectory(client, dir, size)
      if (!read.ok) fail(`读取目录失败：${read.error || '未知错误'}`)
      const heapBeforeMB = await getHeapUsedMB(client)

      const ready = `location.hash === '#/file-manager' && (() => {
        const list = document.querySelector('.file-list')
        if (!list) return false
        if (list.dataset.totalItems !== undefined) {
          return list.dataset.totalItems === '${size}' && document.querySelectorAll('.file-item').length > 0
        }
        return document.querySelectorAll('.file-item').length === ${size}
      })()`
      const timeoutMs = routeTimeoutOverride || (size >= 50000 ? 180000 : 90000)
      log(`[files-${size}] 初次挂载`)
      const initialMountMs = await measureRouteMount(client, '#/file-manager', ready, timeoutMs)
      const warmMountSamplesMs = []
      const warmCount = size >= 50000 ? 2 : 4
      for (let index = 0; index < warmCount; index += 1) {
        await navigateHome(client, "!document.querySelector('.file-item')")
        log(`[files-${size}] 预热挂载 ${index + 1}/${warmCount}`)
        warmMountSamplesMs.push(await measureRouteMount(client, '#/file-manager', ready, timeoutMs))
      }

      await waitForRouteTransitionToFinish(client)
      await evaluate(client, 'new Promise((resolve) => setTimeout(resolve, 50))')
      const listState = await getFileListState(client)
      const dom = await getDomStats(client, '.file-item')
      const heapAfterMB = await getHeapUsedMB(client)

      if (screenshotDir) {
        await captureScreenshot(client, path.join(screenshotDir, `files-${size}-list.png`))
      }

      const scrollCheck = listState.virtualized ? await verifyListScroll(client) : null
      if (scrollCheck) {
        log(
          `[files-${size}] 虚拟列表滚动检查${scrollCheck.ok ? '通过' : '未通过'}：${scrollCheck.initialFirst} → ${scrollCheck.afterFirst}，自动事件=${scrollCheck.automaticScrollUpdated}，手动事件=${scrollCheck.manualScrollUpdated}`
        )
      }

      let grid = null
      if (includeGrid) {
        log(`[files-${size}] 切换到网格视图`)
        await switchViewMode(client, 'grid')
        await evaluate(client, 'new Promise((resolve) => setTimeout(resolve, 50))')
        const gridListState = await getFileListState(client)
        const gridDom = await getDomStats(client, '.file-item')
        const gridHeapAfterMB = await getHeapUsedMB(client)
        if (screenshotDir) {
          await captureScreenshot(client, path.join(screenshotDir, `files-${size}-grid.png`))
        }
        const gridScrollCheck = gridListState.virtualized ? await verifyListScroll(client) : null
        if (gridScrollCheck) {
          log(
            `[files-${size}] 虚拟网格滚动检查${gridScrollCheck.ok ? '通过' : '未通过'}：${gridScrollCheck.initialFirst} → ${gridScrollCheck.afterFirst}，自动事件=${gridScrollCheck.automaticScrollUpdated}，手动事件=${gridScrollCheck.manualScrollUpdated}`
          )
        }
        grid = {
          list: gridListState,
          dom: gridDom,
          heap: { beforeMB: heapBeforeMB, afterMB: gridHeapAfterMB },
          scroll: gridScrollCheck
        }
      }

      return {
        size,
        read: {
          ...summarize(read.samples),
          samplesMs: read.samples.map((value) => roundTo(value, 2)),
          items: read.items,
          bytes: read.bytes
        },
        mount: {
          initialMs: initialMountMs,
          warm: {
            ...summarize(warmMountSamplesMs),
            samplesMs: warmMountSamplesMs
          }
        },
        list: listState,
        dom,
        heap: { beforeMB: heapBeforeMB, afterMB: heapAfterMB },
        scroll: scrollCheck,
        grid,
        visibilityState,
        animationFrameMode,
        notes: [
          '当前目录是单层合成文件；未包含子目录、递归搜索或文件读取内容。',
          '新构建以 .file-list[data-total-items] 相等且首批 .file-item 出现作为列表就绪；虚拟化时 DOM 只覆盖可见窗口。',
          '虚拟列表滚动检查会滚到底部确认窗口切换后再回到顶部；网格视图按 --grid 额外测量。'
        ]
      }
    }
  )
}

function environmentInfo() {
  const cpus = os.cpus()
  return {
    generatedAt: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    electronVersion: electronPackage.version,
    appVersion: rootPackage.version,
    cpuModel: cpus[0]?.model || '',
    cpuCount: cpus.length,
    totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024)),
    display: process.env.DISPLAY || process.env.WAYLAND_DISPLAY || '',
    theme: themeOverride || 'window-default',
    viewport: viewportOverride ? `${viewportOverride.width}x${viewportOverride.height}` : 'window-default'
  }
}

async function main() {
  ensureBuild()
  const requestedSizes = argValue('sizes')
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0)
  const skipFiles = process.argv.includes('--skip-files')
  const fileSizes = skipFiles
    ? []
    : [...new Set(requestedSizes.length ? requestedSizes : DEFAULT_FILE_SIZES)].sort((a, b) => a - b)
  const outPath = argValue('out')
  const requestedClipboardEntries = argValue('clipboard-entries')
  let clipboardEntries = DEFAULT_CLIPBOARD_ENTRIES
  if (requestedClipboardEntries) {
    clipboardEntries = Number(requestedClipboardEntries)
    if (!Number.isInteger(clipboardEntries) || clipboardEntries <= 0) {
      fail('--clipboard-entries 需为正整数')
    }
  }
  routeTimeoutOverride = Number(argValue('route-timeout')) || 0
  includeGrid = process.argv.includes('--grid')
  forceTimerShim = process.argv.includes('--force-timer-shim')
  screenshotDir = argValue('screenshot-dir')
  themeOverride = argValue('theme')
  if (themeOverride && !['light', 'dark', 'system'].includes(themeOverride)) {
    fail('--theme 只能是 light、dark 或 system')
  }
  const viewport = argValue('viewport')
  if (viewport) {
    const match = /^(\d+)x(\d+)$/.exec(viewport)
    if (!match) fail('--viewport 需为 宽x高，例如 1280x800')
    viewportOverride = { width: Number(match[1]), height: Number(match[2]) }
    if (viewportOverride.width <= 0 || viewportOverride.height <= 0) fail('--viewport 宽高必须为正整数')
  }
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-list-baseline-'))
  const dataRoot = path.join(tempRoot, 'data')

  try {
    log(`临时目录：${tempRoot}`)
    const dirs = new Map()
    for (const size of fileSizes) {
      const dir = path.join(dataRoot, `files-${size}`)
      const start = Date.now()
      createSyntheticFiles(dir, size)
      log(`生成合成文件 ${size} 个：${Date.now() - start}ms`)
      dirs.set(size, dir)
    }

    const results = {
      environment: environmentInfo(),
      clipboard: null,
      fileExplorer: []
    }

    log(`开始剪贴板基线（${clipboardEntries} 条）`)
    try {
      results.clipboard = await runClipboardScenario(clipboardEntries)
    } catch (error) {
      results.clipboard = { error: errorMessage(error) }
      log(`剪贴板基线失败：${errorMessage(error)}`)
    }

    for (const size of fileSizes) {
      log(`开始文件管理器基线（${size} 个目录项）`)
      try {
        results.fileExplorer.push(await runFileExplorerScenario(size, dirs.get(size)))
      } catch (error) {
        results.fileExplorer.push({ size, error: errorMessage(error) })
        log(`文件管理器基线 ${size} 失败：${errorMessage(error)}`)
      }
    }

    if (outPath) {
      fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true })
      fs.writeFileSync(path.resolve(outPath), JSON.stringify(results, null, 2))
      log(`结果已写入：${path.resolve(outPath)}`)
    }
    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`)
  } finally {
    if (tempRoot) {
      fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    }
  }
}

main().catch((error) => {
  process.stderr.write(`[list-baseline] 失败：${errorMessage(error)}\n`)
  process.exit(1)
})
