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
const viewsSourceDir = path.join(rootDir, 'src', 'renderer', 'src', 'views')
const outRenderer = path.join(rootDir, 'out', 'renderer')
const manifestPath = path.join(outRenderer, '.vite', 'manifest.json')

const ROUTE_SAMPLE = [
  '/',
  '/chat',
  '/database',
  '/file-manager',
  '/http-client',
  '/markdown-editor',
  '/settings',
  '/sql-generator',
  '/template-center',
  '/terminal',
  '/wechat-formatter',
  '/plugin-modules',
  '/help/plugin-development'
]

function parseArgs(argv: string[]) {
  const options = { noBuild: argv.includes('--no-build'), noNav: argv.includes('--no-nav'), out: '' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--no-build') options.noBuild = true
    else if (arg === '--no-nav') options.noNav = true
    else if (arg === '--out') {
      options.out = argv[index + 1] || ''
      index += 1
    } else if (arg.startsWith('--out=')) options.out = arg.slice('--out='.length)
  }
  if (argv.includes('--out') && !options.out) throw new Error('--out 需要一个输出路径')
  return options
}

function log(message: string) {
  process.stdout.write(`[bundle] ${message}\n`)
}

function fail(message: string): never {
  throw new Error(message)
}

function formatKiB(bytes: number) {
  return `${(bytes / 1024).toFixed(1)} KiB`
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function buildManifest() {
  log('构建 renderer 产物（NTB_BUILD_MANIFEST=1）...')
  const result = spawnSync('npx', ['electron-vite', 'build'], {
    cwd: rootDir,
    env: { ...process.env, NTB_BUILD_MANIFEST: '1' },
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
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`)
      const targets = await response.json()
      const page = targets.find((item: any) => item.type === 'page' && item.webSocketDebuggerUrl)
      if (page) return page
    } catch {
      // CDP 尚未就绪
    }
    await sleep(250)
  }
  fail(`等待 CDP 页面超时（端口 ${port}）`)
}

function createCdpClient(url: string) {
  const socket = new globalThis.WebSocket(url)
  const pending = new Map<number, { resolve: (_value: any) => void; reject: (_error: Error) => void }>()
  const events: any[] = []
  let nextId = 1

  socket.addEventListener('message', (event) => {
    const payload = JSON.parse(String(event.data))
    if (!payload.id) {
      if (payload.method) events.push(payload)
      return
    }
    if (!pending.has(payload.id)) return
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

  const send = (method: string, params: Record<string, any> = {}) =>
    new Promise<any>((resolvePromise, rejectPromise) => {
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        rejectPromise(new Error(`CDP 调用超时：${method}`))
      }, 30000)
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

  return { opened, send, events, close: () => socket.close() }
}

async function evaluate(client: ReturnType<typeof createCdpClient>, expression: string) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    timeout: 30000
  })
  if (result.exceptionDetails) {
    fail(`页面执行异常：${result.exceptionDetails.text || '未知错误'}`)
  }
  return result.result?.value
}

async function waitForCondition(
  client: ReturnType<typeof createCdpClient>,
  expression: string,
  timeoutMs: number,
  message: string
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      if (await evaluate(client, expression)) return
    } catch {
      // reload 期间执行上下文可能短暂失效
    }
    await sleep(250)
  }
  fail(message)
}

function resourceBasename(resourceUrl: string) {
  try {
    const pathname = new URL(resourceUrl).pathname
    return decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1))
  } catch {
    return resourceUrl.slice(resourceUrl.lastIndexOf('/') + 1)
  }
}

function collectStaticClosure(manifest: any, startKey: string, exclude: Set<string>) {
  const keys = new Set<string>()
  const visit = (key: string) => {
    const entry = manifest[key]
    if (!entry) return
    for (const importedKey of entry.imports || []) {
      if (exclude.has(importedKey) || keys.has(importedKey)) continue
      keys.add(importedKey)
      visit(importedKey)
    }
  }
  visit(startKey)
  return [...keys]
}

function inspectManifest(manifest: any) {
  const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry)
  if (!entryKey) fail('manifest 中没有 entry')
  const entry = manifest[entryKey]
  const fileSizeCache = new Map<string, number>()
  const fileSize = (file: string) => {
    if (!fileSizeCache.has(file)) {
      try {
        fileSizeCache.set(file, fs.statSync(path.join(outRenderer, file)).size)
      } catch {
        fileSizeCache.set(file, 0)
      }
    }
    return fileSizeCache.get(file)!
  }
  const viewKeys = fs
    .readdirSync(viewsSourceDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(viewsSourceDir, entry.name, 'index.vue')))
    .map((entry) => `src/views/${entry.name}/index.vue`)
  const pageEntries = viewKeys
    .map((key) => [key, manifest[key]])
    .filter(([, value]) => value && value.isDynamicEntry) as [string, any][]
  const missingDynamicPageKeys = viewKeys.filter((key) => !manifest[key] || !manifest[key].isDynamicEntry)
  const pageKeys = new Set(pageEntries.map(([key]) => key))
  const pageByFile = new Map(pageEntries.map(([key, entry]) => [path.basename(entry.file), key]))
  const entryStaticKeys = collectStaticClosure(manifest, entryKey, new Set([entryKey]))
  const entryStaticFiles = new Set(entryStaticKeys.map((key) => manifest[key]?.file).filter(Boolean))
  const entryStaticPageFiles = [...entryStaticFiles].filter((file) => pageByFile.has(path.basename(file)))

  const pages = pageEntries
    .map(([key, entry]) => {
      const closureKeys = collectStaticClosure(manifest, key, new Set([key, entryKey]))
      const deps = closureKeys
        .map((depKey) => ({ key: depKey, ...manifest[depKey] }))
        .filter((dep) => dep.file)
        .map((dep) => ({
          key: dep.key,
          file: dep.file,
          size: fileSize(dep.file),
          dynamic: Boolean(dep.isDynamicEntry)
        }))
      const css = (entry.css || []).map((file: string) => ({ file, size: fileSize(file) }))
      const dynamicImports = (entry.dynamicImports || []).map((depKey: string) => ({
        key: depKey,
        file: manifest[depKey]?.file || null,
        size: manifest[depKey]?.file ? fileSize(manifest[depKey].file) : 0
      }))
      return {
        key,
        file: entry.file,
        size: fileSize(entry.file),
        css,
        directImports: (entry.imports || [])
          .filter((depKey: string) => depKey !== entryKey && depKey !== 'index.html')
          .map((depKey: string) => ({ key: depKey, file: manifest[depKey]?.file || null })),
        staticDeps: deps,
        staticDepBytes: deps.reduce((total, dep) => total + dep.size, 0),
        dynamicImports
      }
    })
    .sort((left, right) => right.size - left.size)

  const files = new Map<string, { file: string; key: string; size: number; dynamic: boolean }>()
  for (const [key, entry] of Object.entries<any>(manifest)) {
    if (!entry.file || pageKeys.has(key) || key === entryKey) continue
    if (!/\.m?js$/.test(entry.file)) continue
    if (!files.has(entry.file)) {
      files.set(entry.file, {
        key,
        file: entry.file,
        size: fileSize(entry.file),
        dynamic: Boolean(entry.isDynamicEntry)
      })
    }
  }
  const majorDeps = [...files.values()].sort((left, right) => right.size - left.size)
  const entryCss = (entry.css || []).map((file: string) => ({ file, size: fileSize(file) }))

  return {
    entry: {
      key: entryKey,
      file: entry.file,
      size: fileSize(entry.file),
      css: entryCss,
      staticFiles: [...entryStaticFiles],
      dynamicImportCount: (entry.dynamicImports || []).length
    },
    pages,
    pageByFile,
    majorDeps,
    lazyCheck: {
      pageCount: viewKeys.length,
      dynamicPageCount: pageEntries.length,
      missingDynamicPageKeys,
      entryStaticPageFiles
    }
  }
}

async function runNavigation(manifest: any, inspected: ReturnType<typeof inspectManifest>, samplePaths: string[]) {
  const port = await getFreePort()
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-bundle-bench-'))
  const child = spawn(electronPath, [rootDir, `--remote-debugging-port=${port}`, '--no-sandbox', '--hidden'], {
    cwd: rootDir,
    env: {
      ...process.env,
      XDG_CONFIG_HOME: path.join(tempRoot, 'config'),
      XDG_DATA_HOME: path.join(tempRoot, 'data'),
      XDG_CACHE_HOME: path.join(tempRoot, 'cache'),
      XDG_STATE_HOME: path.join(tempRoot, 'state'),
      ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
      NTB_IPC_METRICS_FILE: ''
    },
    stdio: ['ignore', 'ignore', 'pipe']
  })
  let client: ReturnType<typeof createCdpClient> | null = null
  let stderr = ''
  child.stderr?.on('data', (chunk) => {
    stderr = (stderr + String(chunk)).slice(-4000)
  })

  try {
    const target = await waitForTarget(port, 60000)
    client = createCdpClient(target.webSocketDebuggerUrl)
    await client.opened
    await client.send('Runtime.enable')
    await client.send('Page.enable')
    await client.send('Network.enable')
    await client.send('Network.setCacheDisabled', { cacheDisabled: true })
    await waitForCondition(
      client,
      "typeof window.electronAPI === 'object' && Boolean(document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$router)",
      30000,
      '应用路由未在 30 秒内挂载'
    )
    client.events.length = 0
    await client.send('Page.reload', { ignoreCache: true })
    await waitForCondition(
      client,
      "typeof window.electronAPI === 'object' && Boolean(document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$router)",
      30000,
      '应用重载后路由未在 30 秒内挂载'
    )
    await evaluate(
      client,
      "(async () => { const router = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$router; await router.isReady(); await new Promise((resolve) => setTimeout(resolve, 600)); return true })()"
    )

    const routerPaths = await evaluate(
      client,
      "document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$router.getRoutes().map((route) => route.path)"
    )
    const availablePaths = new Set<string>(Array.isArray(routerPaths) ? routerPaths : [])
    const paths = samplePaths.filter((routePath) => {
      if (availablePaths.has(routePath)) return true
      log(`跳过未注册的样本路由：${routePath}`)
      return false
    })

    const knownScriptFiles = new Set(
      Object.values<any>(manifest)
        .map((entry) => entry.file)
        .filter(Boolean)
        .map((file: string) => path.basename(file))
    )
    const scriptRequestsSince = (startIndex: number) => {
      const files: string[] = []
      for (const event of client!.events.slice(startIndex)) {
        if (event.method !== 'Network.requestWillBeSent') continue
        if (event.params?.type !== 'Script') continue
        const url = event.params?.request?.url
        if (typeof url !== 'string') continue
        const file = resourceBasename(url)
        if (knownScriptFiles.has(file)) files.push(file)
      }
      return [...new Set(files)]
    }
    const initialResources = scriptRequestsSince(0)
    const seen = new Set(initialResources)
    const initialPageKeys = [...seen]
      .filter((file) => inspected.pageByFile.has(file))
      .map((file) => inspected.pageByFile.get(file)!)
    const routes: any[] = []

    for (const routePath of paths) {
      const before = new Set(seen)
      const beforeEventIndex = client.events.length
      const result = await evaluate(
        client,
        `(async () => {
          const router = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$router
          try {
            await router.push(${JSON.stringify(routePath)})
            await new Promise((resolve) => setTimeout(resolve, 350))
            return { ok: true, current: router.currentRoute.value.path }
          } catch (error) {
            return { ok: false, error: error?.message || String(error) }
          }
        })()`
      )
      const newFiles = scriptRequestsSince(beforeEventIndex).filter((file) => !before.has(file))
      for (const file of newFiles) seen.add(file)
      const newPageKeys = newFiles
        .filter((file) => inspected.pageByFile.has(file))
        .map((file) => inspected.pageByFile.get(file)!)
      routes.push({
        path: routePath,
        ok: result?.ok === true,
        current: result?.current || '',
        error: result?.error || '',
        newFiles,
        newPageKeys
      })
    }

    const loadedPageKeys = [...seen]
      .filter((file) => inspected.pageByFile.has(file))
      .map((file) => inspected.pageByFile.get(file)!)
    return {
      samplePaths: paths,
      initialFileCount: initialResources.length,
      initialFiles: initialResources,
      initialPageKeys,
      routes,
      loadedPageKeys
    }
  } catch (error) {
    if (stderr) process.stderr.write(`[bundle stderr]\n${stderr}\n`)
    throw error
  } finally {
    client?.close()
    if (child.exitCode === null) {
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

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!options.noBuild) buildManifest()
  if (!fs.existsSync(manifestPath)) {
    fail('缺少 out/renderer/.vite/manifest.json；先运行 NTB_BUILD_MANIFEST=1 npx electron-vite build')
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const inspected = inspectManifest(manifest)
  const navigation = options.noNav ? null : await runNavigation(manifest, inspected, ROUTE_SAMPLE)

  const initialPageKeys = navigation?.initialPageKeys || []
  const loadedPageKeys = navigation?.loadedPageKeys || []
  const staticLazy =
    inspected.lazyCheck.missingDynamicPageKeys.length === 0 &&
    inspected.lazyCheck.entryStaticPageFiles.length === 0 &&
    inspected.lazyCheck.pageCount === inspected.lazyCheck.dynamicPageCount
  const dynamicLazy = navigation
    ? navigation.routes.some((route) => route.ok && route.newPageKeys.length > 0) &&
      initialPageKeys.length < inspected.lazyCheck.pageCount
    : null

  log(
    `环境：node=${process.versions.node} electron=${electronVersion} nt${packageJson.version} platform=${process.platform}`
  )
  log(
    `entry（${inspected.entry.key}）：${inspected.entry.file} ${inspected.entry.size} B (${formatKiB(inspected.entry.size)})` +
      `；静态 imports=${inspected.entry.staticFiles.length}；CSS ${inspected.entry.css.map((css) => `${css.file} ${formatKiB(css.size)}`).join(', ') || '无'}`
  )
  log(
    `route lazy 静态确认：${inspected.lazyCheck.dynamicPageCount}/${inspected.lazyCheck.pageCount} 个 view 均为 dynamic entry；` +
      `缺失 dynamic entry=${inspected.lazyCheck.missingDynamicPageKeys.length}；entry 静态闭包中的页面文件=${inspected.lazyCheck.entryStaticPageFiles.length}`
  )
  log(
    `页面 chunk：${inspected.pages.length} 个，合计 ${formatKiB(inspected.pages.reduce((total, page) => total + page.size, 0))}；按大小倒序：`
  )
  for (const page of inspected.pages) {
    log(
      `  ${path.basename(page.file)} ${formatKiB(page.size)} ← ${page.key}；静态依赖 ${page.staticDeps.length} 个/${formatKiB(page.staticDepBytes)}；动态 import ${page.dynamicImports.length} 个`
    )
  }
  log('主要依赖 chunk（排除 entry 与页面 chunk，前 15 个）：')
  for (const dep of inspected.majorDeps.slice(0, 15)) {
    log(`  ${path.basename(dep.file)} ${formatKiB(dep.size)} ${dep.dynamic ? '[dynamic]' : '[static]'} ← ${dep.key}`)
  }
  if (navigation) {
    log(
      `真实导航样本（${navigation.samplePaths.length} 条路由）：初始 JS 资源 ${navigation.initialFileCount} 个，初始页面 chunk ${initialPageKeys.length}/${inspected.lazyCheck.pageCount}；导航后累计加载页面 chunk ${loadedPageKeys.length}/${inspected.lazyCheck.pageCount}`
    )
    for (const route of navigation.routes) {
      log(
        `  ${route.ok ? 'OK' : 'FAIL'} ${route.path} -> ${route.current || '(未跳转)'}` +
          `${route.error ? ` error=${route.error}` : ''}；新增页面 ${route.newPageKeys.map((key) => key.replace('src/views/', '')).join(', ') || '无'}；新增 JS ${route.newFiles.length}`
      )
    }
    log(`动态 lazy 验证：${dynamicLazy ? '通过' : '未通过'}`)
  } else {
    log('真实导航验证：跳过（--no-nav）')
  }
  if (!staticLazy) fail('路由静态 lazy 校验未通过')
  if (dynamicLazy === false) fail('真实导航后的动态 lazy 校验未通过')

  if (options.out) {
    const output = {
      generatedAt: new Date().toISOString(),
      environment: {
        platform: process.platform,
        arch: process.arch,
        node: process.versions.node,
        electron: electronVersion,
        ntb: packageJson.version
      },
      entry: inspected.entry,
      lazyCheck: inspected.lazyCheck,
      pages: inspected.pages,
      majorDeps: inspected.majorDeps,
      navigation,
      validations: { staticLazy, dynamicLazy }
    }
    const outputPath = path.resolve(process.cwd(), options.out)
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8')
    log(`性能基线 JSON 已写入：${outputPath}`)
  }
}

main().catch((error) => {
  process.stderr.write(`[bundle] 失败：${error.message}\n`)
  process.exit(1)
})
