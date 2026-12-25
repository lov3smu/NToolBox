import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const rootDir = path.resolve(import.meta.dirname, '..')
const mainEntry = path.join(rootDir, 'out', 'main', 'index.js')

function log(message) {
  process.stdout.write(`[e2e] ${message}\n`)
}

function fail(message) {
  throw new Error(message)
}

function ensureBuild() {
  if (fs.existsSync(mainEntry)) return
  log('out/ 不存在，先执行 electron-vite build')
  const result = spawnSync('npx', ['electron-vite', 'build'], { cwd: rootDir, stdio: 'inherit' })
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

async function waitForTarget(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`)
      const targets = await response.json()
      const page = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl)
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

function startLocalServer(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((request, response) => {
      let body = ''
      request.on('data', (chunk) => {
        body += String(chunk)
      })
      request.on('end', () => {
        response.setHeader('Content-Type', 'application/json')
        response.end(
          JSON.stringify({ ok: true, method: request.method, url: request.url, headers: request.headers, body })
        )
      })
    })
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve({ server, port: typeof address === 'object' && address ? address.port : 0 })
    })
  })
}

function pageExceptions(events) {
  return events
    .filter((event) => event.method === 'Runtime.exceptionThrown')
    .map((event) => event.params?.exceptionDetails?.exception?.description || event.params?.exceptionDetails?.text)
    .filter(Boolean)
}

async function runBusinessFlows(client, { localPort, filesDir }) {
  const baseUrl = `http://127.0.0.1:${localPort}/echo`

  const httpFlow = await evaluate(
    client,
    `window.electronAPI.httpRequest({
      method: 'POST',
      url: '${baseUrl}?source=e2e',
      headers: { 'X-E2E': 'smoke' },
      body: '{"hello":"e2e"}',
      timeoutMs: 5000
    }).then((result) => {
      let echo = null
      try {
        echo = JSON.parse(result?.body || '')
      } catch {
        echo = null
      }
      return {
        success: result?.success === true,
        status: result?.status === 200,
        echoed: Boolean(echo && echo.url === '/echo?source=e2e' && echo.method === 'POST' && echo.body === '{"hello":"e2e"}' && echo.headers?.['x-e2e'] === 'smoke')
      }
    })`
  )
  if (!httpFlow?.success || !httpFlow.status || !httpFlow.echoed) {
    fail(`本地 HTTP 请求流程失败：${JSON.stringify(httpFlow)}`)
  }
  log('业务流程通过：HTTP 请求')

  const httpStateFlow = await evaluate(
    client,
    `(async () => {
      const loaded = await window.electronAPI.httpStateLoad()
      if (!loaded?.success || !loaded.state) return { saved: false, reason: 'load' }
      const state = loaded.state
      state.collections = [{
        id: 'e2e-col',
        name: 'E2E Collection',
        requests: [{ id: 'e2e-req', name: 'Ping', method: 'GET', url: '${baseUrl}', headersText: '', body: '', timeoutSeconds: 5 }]
      }]
      const saved = await window.electronAPI.httpStateSave(state)
      const reloaded = await window.electronAPI.httpStateLoad()
      const collection = (reloaded?.state?.collections || []).find((item) => item.name === 'E2E Collection')
      const persisted = Boolean(collection && (collection.requests || []).some((item) => item.name === 'Ping'))
      return { saved: saved === true, persisted }
    })()`
  )
  if (!httpStateFlow?.saved || !httpStateFlow.persisted) {
    fail(`HTTP 工作区保存/读取流程失败：${JSON.stringify(httpStateFlow)}`)
  }
  log('业务流程通过：HTTP 工作区持久化')

  const scheduledFlow = await evaluate(
    client,
    `(async () => {
      const saved = await window.electronAPI.scheduledTasksSave({
        name: 'E2E 任务',
        action: 'http',
        method: 'GET',
        url: '${baseUrl}',
        mode: 'interval',
        intervalMinutes: 60
      })
      const id = saved?.task?.id || ''
      if (!saved?.success || !id) return { saved: false, error: saved?.error }
      const run = await window.electronAPI.scheduledTasksRun(id)
      const list = await window.electronAPI.scheduledTasksList()
      const task = (list?.tasks || []).find((item) => item.id === id)
      const removed = await window.electronAPI.scheduledTasksDelete(id)
      const listAfter = await window.electronAPI.scheduledTasksList()
      return {
        saved: true,
        ran: run?.success === true && task?.lastStatus === 'success',
        deleted: removed?.success === true && !(listAfter?.tasks || []).some((item) => item.id === id)
      }
    })()`
  )
  if (!scheduledFlow?.saved || !scheduledFlow.ran || !scheduledFlow.deleted) {
    fail(`计划任务保存/立即执行/删除流程失败：${JSON.stringify(scheduledFlow)}`)
  }
  log('业务流程通过：计划任务生命周期')

  const snippetsFlow = await evaluate(
    client,
    `(async () => {
      const now = Date.now()
      const items = [{ id: 'e2e-snippet', title: 'E2E 暂存', text: 'ntoolbox-e2e-snippet', pinned: false, createdAt: now, updatedAt: now }]
      const saved = await window.electronAPI.userSnippetsSave('staging', items)
      const loaded = await window.electronAPI.userSnippetsLoad('staging')
      const persisted = (loaded?.items || []).some((item) => item.id === 'e2e-snippet' && item.text === 'ntoolbox-e2e-snippet')
      await window.electronAPI.userSnippetsSave('staging', [])
      return { saved: saved?.success === true, persisted }
    })()`
  )
  if (!snippetsFlow?.saved || !snippetsFlow.persisted) {
    fail(`暂存架持久化流程失败：${JSON.stringify(snippetsFlow)}`)
  }
  log('业务流程通过：暂存架持久化')

  const filesFlow = await evaluate(
    client,
    `(async () => {
      const patched = await window.electronAPI.patchConfig({ sql_generator: { base_path: ${JSON.stringify(filesDir)} } })
      if (!patched) return { patched: false }
      const listing = await window.electronAPI.readDirectory(${JSON.stringify(filesDir)})
      const marker = (listing?.files || []).find((item) => item.name === 'e2e-marker.sql')
      return { patched: true, listed: listing?.success === true && Boolean(marker) }
    })()`
  )
  if (!filesFlow?.patched || !filesFlow.listed) {
    fail(`文件管理器读取流程失败：${JSON.stringify(filesFlow)}`)
  }
  log('业务流程通过：文件管理器读取（base_path 沙箱内）')
}

async function main() {
  ensureBuild()
  const port = await getFreePort()
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-e2e-'))
  const filesDir = path.join(tempRoot, 'files')
  fs.mkdirSync(filesDir, { recursive: true })
  fs.writeFileSync(path.join(filesDir, 'e2e-marker.sql'), 'select 1;', 'utf8')
  const { server: localServer, port: localPort } = await startLocalServer()
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: path.join(tempRoot, 'config'),
    XDG_DATA_HOME: path.join(tempRoot, 'data'),
    XDG_CACHE_HOME: path.join(tempRoot, 'cache'),
    XDG_STATE_HOME: path.join(tempRoot, 'state'),
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1'
  }
  let child = null
  let client = null
  try {
    child = spawn(electronPath, [rootDir, `--remote-debugging-port=${port}`, '--no-sandbox'], {
      cwd: rootDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    child.stderr.on('data', (chunk) => log(`stderr: ${String(chunk).trimEnd()}`))

    const target = await waitForTarget(port, 60000)
    log(`CDP 已就绪：${target.url}`)
    client = createCdpClient(target.webSocketDebuggerUrl)
    await client.opened
    log('CDP WebSocket 已连接')
    await client.send('Runtime.enable')
    await client.send('Page.enable')
    await client.send('Page.bringToFront')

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
    const helpMenuOpened = await evaluate(
      client,
      `(() => {
        const trigger = Array.from(document.querySelectorAll('button[aria-haspopup="menu"]')).find((button) =>
          ['帮助', 'Help'].includes(button.innerText.trim())
        )
        if (!trigger) return false
        trigger.click()
        return true
      })()`
    )
    if (!helpMenuOpened) fail('未找到顶部帮助菜单')
    await waitForCondition(
      client,
      'Array.from(document.querySelectorAll(\'[role=\\"menuitem\\"]\')).some((item) => /插件开发说明|Plugin development guide/.test(item.innerText))',
      15000,
      '插件开发说明菜单项未渲染'
    )
    const helpMenuItemClicked = await evaluate(
      client,
      `(() => {
        const item = Array.from(document.querySelectorAll('[role="menuitem"]')).find((element) =>
          /插件开发说明|Plugin development guide/.test(element.innerText)
        )
        if (!item) return false
        item.click()
        return true
      })()`
    )
    if (!helpMenuItemClicked) fail('未能点击插件开发说明菜单项')
    await waitForCondition(
      client,
      "location.hash === '#/help/plugin-development' && document.body.innerText.includes('plugin.json') && document.body.innerText.includes('快速开始') && document.body.innerText.indexOf(String.fromCharCode(0xe000)) === -1",
      15000,
      '插件开发说明帮助页未渲染'
    )
    log('帮助菜单通过：插件开发说明打开插件开发文档')

    await evaluate(client, "location.hash = '#/settings'")
    await waitForCondition(
      client,
      "location.hash === '#/settings' && document.body.innerText.length > 20",
      15000,
      '设置页未在 15 秒内渲染'
    )

    const settingsChecks = [
      ['#/settings?tab=general', '凭据概览', '通用设置凭据概览'],
      ['#/settings?tab=storage', '保留策略', '存储设置保留策略'],
      ['#/settings?tab=about', '导出诊断信息', '关于页诊断导出入口'],
      ['#/settings?tab=modules', '核心模块始终启用', '模块管理页']
    ]
    for (const [hash, text, label] of settingsChecks) {
      await evaluate(client, `location.hash = '${hash}'`)
      await waitForCondition(
        client,
        `location.hash === '${hash}' && document.body.innerText.includes('${text}')`,
        15000,
        `${label}未在 15 秒内渲染`
      )
      log(`设置检查通过：${label}`)
    }

    const toggled = await evaluate(
      client,
      `(() => {
        const panel = document.querySelector('[data-settings-tab="modules"]')
        const row = Array.from(panel?.querySelectorAll('.setting-row') || []).find((item) =>
          item.innerText.includes('JSON解析器')
        )
        const input = row?.querySelector('input.switch')
        if (!input) return false
        if (input.checked) input.click()
        return true
      })()`
    )
    if (!toggled) fail('未找到 JSON 解析器模块开关')
    await waitForCondition(
      client,
      "window.electronAPI.getConfig().then((config) => (config?.app?.disabled_modules || []).includes('json-parser'))",
      15000,
      '禁用工具模块配置未生效'
    )
    await evaluate(client, "location.hash = '#/json-parser'")
    await waitForCondition(client, "location.hash === '#/'", 15000, '禁用模块后对应路由未撤销')
    const restored = await evaluate(
      client,
      'window.electronAPI.patchConfig({ app: { disabled_modules: [] } }).then((ok) => ok === true)'
    )
    if (!restored) fail('恢复工具模块配置失败')
    log('模块生命周期通过：禁用后路由撤销')

    const pluginSource = path.join(rootDir, 'resources', 'plugin-samples', 'readonly-module')
    const pluginInstalled = await evaluate(
      client,
      `window.electronAPI.pluginsInstallSource({ input: ${JSON.stringify(pluginSource)} }).then((result) => result?.success === true)`
    )
    if (!pluginInstalled) fail('只读插件模块示例安装失败')
    await evaluate(client, "location.hash = '#/plugin-modules'")
    await waitForCondition(
      client,
      "location.hash === '#/plugin-modules' && document.body.innerText.includes('团队规范速览')",
      15000,
      '插件模块列表未渲染'
    )
    await evaluate(client, "location.hash = '#/plugin-module/readonly-module-example/team-guide'")
    await waitForCondition(
      client,
      "location.hash === '#/plugin-module/readonly-module-example/team-guide' && document.body.innerText.includes('提交前运行测试')",
      15000,
      '只读插件模块页面未渲染'
    )
    log('第三方模块协议通过：安装插件后打开只读模块页面')

    const interactiveSource = path.join(rootDir, 'resources', 'plugin-samples', 'interactive-module')
    const interactiveInstalled = await evaluate(
      client,
      `window.electronAPI.pluginsInstallSource({ input: ${JSON.stringify(interactiveSource)} }).then((result) => result?.success === true)`
    )
    if (!interactiveInstalled) fail('交互插件模块示例安装失败')
    await evaluate(client, "location.hash = '#/plugin-module/interactive-module-example/quick-note'")
    await waitForCondition(
      client,
      "location.hash === '#/plugin-module/interactive-module-example/quick-note' && document.body.innerText.includes('快捷笔记') && Boolean(document.querySelector('textarea'))",
      15000,
      '声明式交互模块页面未渲染'
    )
    log('权限化 UI 插件宿主通过：交互模块表单渲染')

    const sandboxedHtmlSource = path.join(rootDir, 'resources', 'plugin-samples', 'sandboxed-html-module')
    const sandboxedHtmlInstalled = await evaluate(
      client,
      `window.electronAPI.pluginsInstallSource({ input: ${JSON.stringify(sandboxedHtmlSource)} }).then((result) => result?.success === true)`
    )
    if (!sandboxedHtmlInstalled) fail('沙箱 HTML 插件模块示例安装失败')
    await evaluate(client, "location.hash = '#/plugin-module/sandboxed-html-module-example/custom-card'")
    await waitForCondition(
      client,
      "location.hash === '#/plugin-module/sandboxed-html-module-example/custom-card' && document.body.innerText.includes('自定义 HTML 组件') && Boolean(document.querySelector('iframe')) && Boolean(document.querySelector('iframe').getAttribute('srcdoc')?.includes('Hello from plugin HTML'))",
      15000,
      '沙箱 HTML 模块页面未渲染'
    )
    log('沙箱自定义 HTML 组件宿主通过：静态 iframe 渲染')

    const pluginModuleDisabled = await evaluate(
      client,
      `window.electronAPI.patchConfig({ app: { disabled_plugin_modules: ['interactive-module-example/quick-note'] } }).then((ok) => ok === true)`
    )
    if (!pluginModuleDisabled) fail('禁用插件模块配置未生效')
    await evaluate(client, "location.hash = '#/plugin-modules'")
    await waitForCondition(
      client,
      "location.hash === '#/plugin-modules' && document.body.innerText.includes('团队规范速览') && !document.body.innerText.includes('快捷笔记')",
      15000,
      '禁用插件模块后列表未更新'
    )
    await evaluate(client, "location.hash = '#/plugin-module/interactive-module-example/quick-note'")
    await waitForCondition(
      client,
      "location.hash === '#/plugin-module/interactive-module-example/quick-note' && document.body.innerText.includes('该模块已停用，可在设置 → 工具模块中重新启用。') && !document.querySelector('textarea')",
      15000,
      '禁用插件模块后直接路由未显示停用状态'
    )
    const pluginModuleRestored = await evaluate(
      client,
      'window.electronAPI.patchConfig({ app: { disabled_plugin_modules: [] } }).then((ok) => ok === true)'
    )
    if (!pluginModuleRestored) fail('恢复插件模块配置失败')
    await evaluate(client, "location.hash = '#/plugin-modules'")
    await waitForCondition(
      client,
      "location.hash === '#/plugin-modules' && document.body.innerText.includes('快捷笔记')",
      15000,
      '恢复插件模块后入口未恢复'
    )
    log('插件模块生命周期通过：禁用后入口与页面不可用')

    await evaluate(client, "location.hash = '#/chat'")
    await waitForCondition(
      client,
      "location.hash === '#/chat' && document.body.innerText.length > 20",
      15000,
      '对话页未在 15 秒内渲染'
    )

    await runBusinessFlows(client, { localPort, filesDir })

    const exceptions = pageExceptions(client.events)
    if (exceptions.length > 0) fail(`页面出现未捕获异常：\n${exceptions.join('\n')}`)

    log('冒烟通过：应用挂载、preload 桥接、配置读取、设置页与对话页路由正常')
    log('业务流通过：HTTP 请求、HTTP 工作区、计划任务、暂存架、文件管理器')
  } finally {
    client?.close()
    localServer.closeAllConnections?.()
    await new Promise((resolve) => localServer.close(resolve))
    if (child && child.exitCode === null) {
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
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
}

main().catch((error) => {
  process.stderr.write(`[e2e] 失败：${error.message}\n`)
  process.exit(1)
})
