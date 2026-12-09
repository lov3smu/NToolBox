import path from 'node:path'
import { buildConnectionConfig } from '../../../shared/databaseConnection'
import { getConfig } from '../config'
import { t } from '../i18n'
import { createConnection, isConnectionActive } from './index'

// 外部入口（CLI / MCP Server）按名称直接使用已保存连接：未激活时建立只读连接，
// 避免必须在界面上先手动连接；可写连接只来自用户自己在应用中建立的会话。
const connecting = new Map<any, any>()

export async function ensureReadOnlyConnection(name) {
  if (typeof name !== 'string' || !name.trim()) {
    return { ok: false, error: t('缺少必填参数：{p0}', { p0: 'connection' }) }
  }
  if (isConnectionActive(name)) return { ok: true, saved: null }
  const saved = (getConfig().database?.connections || []).find((item) => item?.name === name)
  if (!saved) return { ok: false, error: t('未找到数据库连接：{p0}', { p0: name }) }

  if (!connecting.has(name)) {
    const task = createConnection(name, buildConnectionConfig(saved, { forceReadOnly: true }))
      .catch((error) => ({ success: false, error: error.message }))
      .finally(() => connecting.delete(name))
    connecting.set(name, task)
  }
  const result: any = await connecting.get(name)
  if (!result?.success) return { ok: false, error: result?.error || t('数据库连接失败') }
  return { ok: true, saved }
}

export async function prepareConnectionSkillParams(skill, params) {
  const connection = await ensureReadOnlyConnection(params.connection_name)
  if (!connection.ok) return { ok: false, error: connection.error }
  // SQLite 的库名就是文件名，未显式传数据库时按保存的连接推导
  if (skill === 'db-schema' && !params.database && connection.saved?.engine === 'sqlite') {
    const filePath = String(connection.saved.filePath || '').trim()
    if (filePath) params.database = path.basename(filePath)
  }
  return { ok: true }
}
