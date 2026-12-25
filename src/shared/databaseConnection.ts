import { normalizeDatabaseEngine } from './databaseEngines.js'

// 由保存的连接配置生成主进程 createConnection 所需参数；渲染进程与 CLI 伴生共用。
// forceReadOnly 用于 CLI：即使保存的连接可写，也只建立只读连接。
function toText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function toPort(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.floor(value)
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed)
  }
  return fallback
}

function normalizeSsh(value) {
  const ssh = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return {
    enabled: ssh.enabled === true,
    host: toText(ssh.host),
    port: toPort(ssh.port, 22),
    user: toText(ssh.user),
    keyPath: toText(ssh.keyPath)
  }
}

function normalizeSsl(value) {
  const ssl = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return {
    enabled: ssl.enabled === true,
    verify: ssl.verify !== false,
    caPath: toText(ssl.caPath)
  }
}

export function buildConnectionConfig(source, options: any = {}) {
  const input = source && typeof source === 'object' && !Array.isArray(source) ? source : {}
  const engine = normalizeDatabaseEngine(input.engine)
  const config: any = {
    engine,
    host: toText(input.host) || undefined,
    port: toPort(input.port, undefined),
    user: toText(input.user),
    password: typeof input.password === 'string' ? input.password : '',
    database: typeof input.database === 'string' ? input.database : '',
    schema: typeof input.schema === 'string' ? input.schema : '',
    filePath: typeof input.filePath === 'string' ? input.filePath : ''
  }

  if (engine === 'sqlite') {
    if (input.readOnly === true || options.forceReadOnly) config.readOnly = true
    return config
  }

  if (engine === 'jdbc') {
    config.jdbcUrl = String(input.jdbcUrl || '').trim()
    config.jdbcDriverClass = String(input.jdbcDriverClass || '').trim()
    config.jdbcDriverPaths = Array.isArray(input.jdbcDriverPaths)
      ? input.jdbcDriverPaths.map((item) => String(item || '').trim()).filter(Boolean)
      : []
    if (input.enableConnectTimeout === true) config.connectTimeout = input.connectTimeout
    if (input.readOnly === true || options.forceReadOnly) config.readOnly = true
    return config
  }

  config.ssh = normalizeSsh(input.ssh)
  config.ssl = normalizeSsl(input.ssl)

  const charset = toText(input.charset)
  if (charset) config.charset = charset
  if (input.enableKeepAlive === true) config.keepAliveInterval = input.keepAliveInterval
  if (input.enableConnectTimeout === true) config.connectTimeout = input.connectTimeout
  if (input.enableReadTimeout === true) config.readTimeout = input.readTimeout
  if (input.enableWriteTimeout === true) config.writeTimeout = input.writeTimeout
  if (input.readOnly === true || options.forceReadOnly) config.readOnly = true

  return config
}
