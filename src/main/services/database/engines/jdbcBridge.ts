// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import readline from 'readline'
import { getAssetsDir } from '../../../utils/path'
import { t } from '../../i18n'
import log from '../../../utils/logger'

const BRIDGE_CLASS = 'NtbJdbcBridge'
const DEFAULT_TIMEOUT_MS = 30000
const STDERR_TAIL_LINES = 40

export class JdbcBridgeError extends Error {
  [key: string]: any
  constructor(message, options = {}) {
    super(message)
    this.name = 'JdbcBridgeError'
    this.sqlState = options.sqlState || ''
    this.code = options.code || 0
  }
}

export function isBridgeConnectionLostError(error) {
  const state = String(error?.sqlState || '')
  return state.startsWith('08') || error?.bridgeExited === true
}

function resolveJavaCommand() {
  const exe = process.platform === 'win32' ? 'java.exe' : 'java'
  const home = String(process.env.JAVA_HOME || '').trim()
  if (home) {
    const candidate = path.join(home, 'bin', exe)
    if (fs.existsSync(candidate)) return candidate
  }
  return exe
}

function resolveClasspath(driverPaths) {
  const bridgeDir = path.join(getAssetsDir(), 'jdbc')
  const classFile = path.join(bridgeDir, `${BRIDGE_CLASS}.class`)
  if (!fs.existsSync(classFile)) {
    throw new JdbcBridgeError(t('找不到 JDBC 桥接程序，请重新安装应用'))
  }
  return [bridgeDir, ...driverPaths].join(path.delimiter)
}

export function validateJdbcDriverPaths(driverPaths) {
  const list = Array.isArray(driverPaths) ? driverPaths : []
  if (!list.length) {
    throw new JdbcBridgeError(t('请添加至少一个 JDBC 驱动 JAR 文件'))
  }
  for (const item of list) {
    const value = String(item || '').trim()
    if (!value || !path.isAbsolute(value)) {
      throw new JdbcBridgeError(t('驱动文件无效：{p0}', { p0: String(item || '') }))
    }
    if (path.extname(value).toLowerCase() !== '.jar') {
      throw new JdbcBridgeError(t('驱动文件必须是 .jar 文件：{p0}', { p0: value }))
    }
    if (!fs.existsSync(value)) {
      throw new JdbcBridgeError(t('驱动文件不存在：{p0}', { p0: value }))
    }
  }
  return list.map((item) => String(item).trim())
}

class BridgeProcess {
  [key: string]: any
  [key: string]: any

  constructor(key, config) {
    this.key = key
    this.config = config
    this.child = null
    this.pending = new Map<any, any>()
    this.nextId = 1
    this.stderrTail = []
    this.disposed = false
  }

  start() {
    const driverPaths = validateJdbcDriverPaths(this.config.jdbcDriverPaths)
    const classpath = resolveClasspath(driverPaths)
    const java = resolveJavaCommand()

    this.child = spawn(java, ['-cp', classpath, BRIDGE_CLASS], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, FILE_ENCODING: 'UTF-8' }
    })

    this.child.on('error', (error) => {
      const message =
        error.code === 'ENOENT'
          ? t('未找到 Java 运行环境（需要 JRE 8+），请安装后重试')
          : t('JDBC 桥接进程启动失败：{p0}', { p0: error.message })
      this.failAll(new JdbcBridgeError(message))
    })

    this.child.on('exit', (code, signal) => {
      const detail = this.stderrTail.length ? ` ${this.stderrTail[this.stderrTail.length - 1]}` : ''
      const message =
        code === 0 || this.disposed
          ? t('JDBC 桥接进程已退出')
          : t('JDBC 桥接进程异常退出（{p0}）{p1}', { p0: code ?? signal ?? '?', p1: detail })
      this.failAll(new JdbcBridgeError(message))
      this.child = null
    })

    const lines = readline.createInterface({ input: this.child.stdout })
    lines.on('line', (line) => this.handleLine(line))

    const errLines = readline.createInterface({ input: this.child.stderr })
    errLines.on('line', (line) => {
      this.stderrTail.push(line)
      if (this.stderrTail.length > STDERR_TAIL_LINES) this.stderrTail.shift()
    })

    this.child.stdin.on('error', () => {})
  }

  failAll(error) {
    error.bridgeExited = true
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer)
      reject(error)
    }
    this.pending.clear()
  }

  handleLine(line) {
    const text = String(line || '').trim()
    if (!text) return
    let message
    try {
      message = JSON.parse(text)
    } catch {
      log.warn('[jdbc-bridge] 无法解析桥接输出:', text.slice(0, 500))
      return
    }
    const entry = this.pending.get(message.id)
    if (!entry) return
    this.pending.delete(message.id)
    clearTimeout(entry.timer)
    if (message.ok) {
      entry.resolve(message.result || {})
      return
    }
    const error = message.error || {}
    entry.reject(
      new JdbcBridgeError(String(error.message || t('JDBC 操作失败')), {
        sqlState: error.sqlState,
        code: error.code
      })
    )
  }

  request(action, payload = {}, options = {}) {
    if (!this.child) {
      return Promise.reject(new JdbcBridgeError(t('JDBC 连接未建立或已关闭')))
    }
    const id = this.nextId++
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new JdbcBridgeError(t('JDBC 操作超时（{p0} 秒）', { p0: Math.round(timeoutMs / 1000) })))
        this.dispose()
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      try {
        this.child.stdin.write(`${JSON.stringify({ id, action, ...payload })}\n`)
      } catch (error) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(new JdbcBridgeError(t('JDBC 桥接写入失败：{p0}', { p0: error.message })))
      }
    })
  }

  dispose() {
    this.disposed = true
    this.failAll(new JdbcBridgeError(t('JDBC 连接已关闭')))
    if (this.child) {
      try {
        this.child.stdin.end()
      } catch {
        // ignore
      }
      try {
        this.child.kill()
      } catch {
        // ignore
      }
      this.child = null
    }
  }
}

const bridges = new Map<any, any>()

async function connectBridge(instance) {
  const config = instance.config
  const connectTimeout = Number(config.connectTimeout) > 0 ? Number(config.connectTimeout) : 0
  instance.start()
  return instance.request(
    'connect',
    {
      url: config.jdbcUrl,
      driverClass: config.jdbcDriverClass || '',
      user: config.user || '',
      password: config.password || '',
      readOnly: config.readOnly === true,
      loginTimeout: connectTimeout
    },
    { timeoutMs: (connectTimeout || 30) * 1000 + 5000 }
  )
}

export async function openJdbcBridge(key, config) {
  disposeJdbcBridge(key)
  const instance = new BridgeProcess(key, config)
  bridges.set(key, instance)
  try {
    const info = await connectBridge(instance)
    return { instance, info }
  } catch (error) {
    disposeJdbcBridge(key)
    throw error
  }
}

export function getJdbcBridge(key) {
  return bridges.get(key) || null
}

export function disposeJdbcBridge(key) {
  const instance = bridges.get(key)
  if (!instance) return
  bridges.delete(key)
  instance.dispose()
}

export function shutdownJdbcBridges() {
  for (const key of [...bridges.keys()]) disposeJdbcBridge(key)
}
