import fs from 'fs'
import path from 'path'
import { t } from '../i18n'
import { netFetch } from '../network'
import { getDataDir } from '../../utils/path'
import { writeFileAtomic } from '../../utils/atomicFile'
import toolboxHandler from '../../skills/builtin/toolbox/handler'
import { isSandboxHostAllowed, SANDBOX_HTTP_PREVIEW, SANDBOX_STORAGE_MAX_BYTES } from '../../../shared/pluginSandbox'

const HTTP_MAX_BYTES = 2 * 1024 * 1024
const HTTP_MAX_REDIRECTS = 5
const storageQueues = new Map<string, Promise<void>>()

// 同一插件的 storage 读改写必须串行，否则并发 increment 会基于旧快照互相覆盖
function withStorageLock<T>(pluginName: string, task: () => Promise<T>): Promise<T> {
  const key = String(pluginName || '')
  const previous = storageQueues.get(key) || Promise.resolve()
  const run = previous.catch(() => {}).then(task)
  const tail = run.then(
    () => {},
    () => {}
  )
  storageQueues.set(key, tail)
  tail.then(() => {
    if (storageQueues.get(key) === tail) storageQueues.delete(key)
  })
  return run
}

function getStorageDirectory() {
  return path.join(getDataDir(), 'plugin-storage')
}

function getStoragePath(pluginName) {
  return path.join(getStorageDirectory(), `${pluginName}.json`)
}

async function readStorage(pluginName) {
  try {
    const content = await fs.promises.readFile(getStoragePath(pluginName), 'utf8')
    const parsed = JSON.parse(content)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

async function runToolboxAction(action, text) {
  const params = { ...action.params }
  if (action.input === 'clipboard') {
    if (!text.trim()) {
      return { success: false, error: t('剪贴板中没有可用的文本') }
    }
    params.text = text
  }
  const result = await toolboxHandler(params)
  return result.success ? { success: true, output: result.content } : result
}

// 手动跟随重定向，每一跳都重新校验主机，避免先请求后校验
async function requestSandboxUrl(params) {
  let target = params.url
  let redirected = false

  for (let hop = 0; ; hop += 1) {
    let url
    try {
      url = new URL(target)
    } catch {
      return { error: t('沙箱请求返回了无效地址') }
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { error: t('沙箱请求返回了无效地址') }
    }
    if (!isSandboxHostAllowed(url.hostname, params.hosts)) {
      return {
        error: redirected ? t('沙箱请求被重定向到未授权的主机') : t('沙箱动作的主机不在允许范围内')
      }
    }

    let response
    try {
      response = await netFetch(url.href, {
        method: params.method,
        headers: { 'user-agent': 'NToolBox', ...params.headers },
        body: params.method === 'POST' ? params.body : undefined,
        redirect: 'manual',
        signal: globalThis.AbortSignal.timeout(params.timeoutMs)
      })
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError'
      return { error: timedOut ? t('沙箱请求超时') : t('沙箱请求失败：{p0}', { p0: error.message }) }
    }

    let finalHost
    try {
      finalHost = new URL(response.url).hostname
    } catch {
      return { error: t('沙箱请求返回了无效地址') }
    }
    if (!isSandboxHostAllowed(finalHost, params.hosts)) {
      return { error: t('沙箱请求被重定向到未授权的主机') }
    }

    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      if (hop >= HTTP_MAX_REDIRECTS) {
        return { error: t('沙箱请求重定向次数过多') }
      }
      try {
        target = new URL(location, url).href
      } catch {
        return { error: t('沙箱请求返回了无效地址') }
      }
      redirected = true
      continue
    }

    return { response }
  }
}

async function runHttpAction(action) {
  const params = action.params
  const requested = await requestSandboxUrl(params)
  if (requested.error) {
    return { success: false, error: requested.error }
  }
  const { response } = requested

  const declared = Number(response.headers.get('content-length')) || 0
  if (declared > HTTP_MAX_BYTES) {
    return { success: false, error: t('沙箱请求的响应超过大小限制') }
  }
  const body = await response.text()
  if (Buffer.byteLength(body) > HTTP_MAX_BYTES) {
    return { success: false, error: t('沙箱请求的响应超过大小限制') }
  }
  const preview = body.length > SANDBOX_HTTP_PREVIEW ? `${body.slice(0, SANDBOX_HTTP_PREVIEW)}\n…[内容已截断]` : body
  return { success: true, output: `HTTP ${response.status} ${response.statusText}\n\n${preview}` }
}

async function runStorageAction(pluginName, action) {
  return withStorageLock(pluginName, () => runStorageActionLocked(pluginName, action))
}

async function runStorageActionLocked(pluginName, action) {
  const { key, mode, value, delta } = action.params
  const store = await readStorage(pluginName)

  if (mode === 'get') {
    return { success: true, output: JSON.stringify(store[key] ?? null) }
  }
  if (mode === 'set') {
    store[key] = value
  } else {
    const current = typeof store[key] === 'number' && Number.isFinite(store[key]) ? store[key] : 0
    store[key] = current + (delta ?? 1)
  }

  const serialized = JSON.stringify(store)
  if (Buffer.byteLength(serialized) > SANDBOX_STORAGE_MAX_BYTES) {
    return { success: false, error: t('插件本地数据超过大小限制') }
  }
  await fs.promises.mkdir(getStorageDirectory(), { recursive: true, mode: 0o700 })
  await writeFileAtomic(getStoragePath(pluginName), serialized, 'utf8')
  return { success: true, output: JSON.stringify(store[key] ?? null) }
}

export async function executeSandboxAction(pluginName, action, { text = '' } = {}) {
  if (!action || !action.op) {
    return { success: false, error: t('沙箱动作无效') }
  }
  if (action.op === 'toolbox') return runToolboxAction(action, text)
  if (action.op === 'http') return runHttpAction(action)
  if (action.op === 'storage') return runStorageAction(pluginName, action)
  return { success: false, error: t('不支持的沙箱动作类型') }
}

export async function clearPluginSandboxStorage(pluginName) {
  await withStorageLock(pluginName, () => fs.promises.rm(getStoragePath(pluginName), { force: true }).catch(() => {}))
}
