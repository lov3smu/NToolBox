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

function log(message: string) {
  process.stdout.write(`[ipc-bench] ${message}\n`)
}

function fail(message: string): never {
  throw new Error(message)
}

function ensureBuild() {
  if (fs.existsSync(mainEntry) && !process.argv.includes('--build')) return
  log('out/ 不存在或指定 --build，先执行 electron-vite build')
  const result = spawnSync('npx', ['electron-vite', 'build'], { cwd: rootDir, stdio: 'inherit' })
  if (result.status !== 0) fail('electron-vite build 失败')
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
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

  return { opened, send, close: () => socket.close() }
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
    if (await evaluate(client, expression)) return
    await sleep(250)
  }
  fail(message)
}

const WORKLOAD = [
  { method: 'getConfig', args: [] as any[] },
  { method: 'credentialsOverview', args: [] },
  { method: 'getAiProviders', args: [] },
  { method: 'getPackageInfo', args: [] },
  { method: 'pluginsList', args: [] },
  { method: 'scheduledTasksList', args: [] },
  { method: 'clipboardHistory', args: [] },
  { method: 'sqlTemplatesList', args: [] },
  { method: 'terminalListShells', args: [] },
  { method: 'readDirectory', args: [] },
  { method: 'searchDirectory', args: [] }
]

const ITERATIONS = 50

function topTable(snapshot: any) {
  const rows = snapshot.topHotspots.map((item: any) => [
    item.channel,
    String(item.calls),
    String(item.errors),
    String(item.p50Ms),
    String(item.p95Ms),
    String(item.totalMs),
    String(Number((item.cpuUserMs + item.cpuSystemMs).toFixed(3))),
    String(item.avgRequestBytes),
    String(item.avgResponseBytes)
  ])
  const headers = ['channel', 'calls', 'errors', 'p50ms', 'p95ms', 'totalms', 'cpuMs', 'avgReqB', 'avgResB']
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row: string[]) => row[index].length))
  )
  const line = (cells: string[]) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ')
  return [line(headers), line(widths.map((width) => '-'.repeat(width))), ...rows.map(line)].join('\n')
}

async function main() {
  ensureBuild()
  const port = await getFreePort()
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-ipc-bench-'))
  const filesDir = path.join(tempRoot, 'files')
  fs.mkdirSync(filesDir, { recursive: true })
  for (let index = 0; index < 40; index += 1) {
    fs.writeFileSync(
      path.join(filesDir, `sample-${String(index).padStart(2, '0')}.sql`),
      `select ${index} as sample;`,
      'utf8'
    )
  }
  const metricsFile = path.join(tempRoot, 'ipc-metrics.json')
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: path.join(tempRoot, 'config'),
    XDG_DATA_HOME: path.join(tempRoot, 'data'),
    XDG_CACHE_HOME: path.join(tempRoot, 'cache'),
    XDG_STATE_HOME: path.join(tempRoot, 'state'),
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
    NTB_IPC_METRICS_FILE: metricsFile,
    NTB_IPC_METRICS_INTERVAL_MS: '200'
  }

  let child: ReturnType<typeof spawn> | null = null
  let client: ReturnType<typeof createCdpClient> | null = null
  let stderr = ''
  try {
    child = spawn(electronPath, [rootDir, `--remote-debugging-port=${port}`, '--no-sandbox', '--hidden'], {
      cwd: rootDir,
      env,
      stdio: ['ignore', 'ignore', 'pipe']
    })
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + String(chunk)).slice(-4000)
    })

    const target = await waitForTarget(port, 60000)
    client = createCdpClient(target.webSocketDebuggerUrl)
    await client.opened
    await client.send('Runtime.enable')
    await client.send('Page.enable')
    await waitForCondition(
      client,
      "typeof window.electronAPI === 'object' && typeof window.electronAPI.getConfig === 'function'",
      30000,
      'preload 桥接未生效'
    )
    await waitForCondition(
      client,
      "document.readyState === 'complete' && Boolean(document.querySelector('#app')?.children.length)",
      30000,
      'Vue 应用未挂载'
    )
    const configReady = await evaluate(
      client,
      'window.electronAPI.getConfig().then((config) => Boolean(config && config.app && config.sql_generator))'
    )
    if (!configReady) fail('getConfig 未返回有效配置')
    const patched = await evaluate(
      client,
      `window.electronAPI.patchConfig({ sql_generator: { base_path: ${JSON.stringify(filesDir)} } }).then((ok) => ok === true)`
    )
    if (!patched) fail('设置临时 sql_generator.base_path 失败')

    await sleep(1500)
    const scenarios = WORKLOAD.map((scenario) => {
      if (scenario.method === 'readDirectory') return { ...scenario, args: [filesDir, { scope: 'sql' }] }
      if (scenario.method === 'searchDirectory') return { ...scenario, args: [filesDir, 'sample', { scope: 'sql' }] }
      return scenario
    })
    for (const scenario of scenarios) {
      const call = await evaluate(
        client,
        `(async () => {
          const method = window.electronAPI[${JSON.stringify(scenario.method)}]
          if (typeof method !== 'function') return { ok: 0, failed: ${ITERATIONS}, missing: true }
          const args = ${JSON.stringify(scenario.args)}
          let ok = 0
          let failed = 0
          for (let index = 0; index < ${ITERATIONS}; index += 1) {
            try {
              await method(...args)
              ok += 1
            } catch {
              failed += 1
            }
          }
          return { ok, failed }
        })()`
      )
      if (call?.missing || call?.failed) {
        fail(`${scenario.method} 调用失败：${JSON.stringify(call)}`)
      }
    }

    await sleep(600)
    if (!fs.existsSync(metricsFile)) fail(`未生成 IPC 指标文件：${metricsFile}`)
    const snapshot = JSON.parse(fs.readFileSync(metricsFile, 'utf8'))
    log(`基准场景：冷启动 + ${ITERATIONS} 次/通道只读调用（临时 XDG 与目录）`)
    log(
      `内存（进程级）：rss=${(snapshot.memory.rss / 1024 / 1024).toFixed(1)}MiB ` +
        `heapUsed=${(snapshot.memory.heapUsed / 1024 / 1024).toFixed(1)}MiB`
    )
    log(`CPU（进程级累计）：user=${snapshot.cpu.userMs}ms system=${snapshot.cpu.systemMs}ms`)
    log(`延迟与负载 Top 10（按 totalms 降序）：\n${topTable(snapshot)}`)
    log(`说明：${snapshot.scope}`)
  } catch (error) {
    if (stderr) process.stderr.write(`[ipc-bench stderr]\n${stderr}\n`)
    throw error
  } finally {
    client?.close()
    if (child && child.exitCode === null) {
      child.kill('SIGTERM')
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          child?.kill('SIGKILL')
          resolve()
        }, 5000)
        child?.once('exit', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    }
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
}

main().catch((error) => {
  process.stderr.write(`[ipc-bench] 失败：${error.message}\n`)
  process.exit(1)
})
