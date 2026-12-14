import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TRUSTED_RENDERER_FILE = path.join('renderer', 'index.html')

// 只接受应用自身渲染页面发起的 IPC；子帧、about:srcdoc、外部页面一律拒绝
export function isTrustedSenderFrame(frame) {
  const rawUrl = frame?.url
  if (typeof rawUrl !== 'string' || !rawUrl) return false

  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }

  if (parsed.protocol === 'file:') {
    try {
      const filePath = fileURLToPath(parsed)
      return filePath.split(path.sep).slice(-2).join(path.sep) === TRUSTED_RENDERER_FILE
    } catch {
      return false
    }
  }

  const devServerUrl = process.env.ELECTRON_RENDERER_URL
  if (!devServerUrl) return false
  try {
    return parsed.origin === new URL(devServerUrl).origin
  } catch {
    return false
  }
}
