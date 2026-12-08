import { getEngineCapabilities, normalizeDatabaseEngine } from '../../../../shared/databaseEngines'
import { t } from '../../i18n'
import { getDialect } from './dialect'
import { getEngineAdapter } from './registry'
import { jdbcTableRef } from './jdbc'

export { dialectOf, getDialect, qualifyTable } from './dialect'

export function engineOf(entry) {
  return normalizeDatabaseEngine(entry?.engine)
}

export function capabilitiesOf(entry) {
  return getEngineCapabilities(engineOf(entry))
}

export function capabilityError() {
  return { success: false, error: t('当前数据库引擎暂不支持该功能') }
}

export function assertCapability(entry, feature) {
  const capabilities = capabilitiesOf(entry)
  if (capabilities[feature] === false) {
    throw new Error(t('当前数据库引擎暂不支持该功能'))
  }
}

export function tableRefOf(entry, database, tableName) {
  const engine = engineOf(entry)
  if (engine === 'jdbc') return jdbcTableRef(entry, database, tableName)
  const dialect = getDialect(engine)
  if (engine === 'postgres') {
    const schema = String(entry.config?.schema || '').trim() || 'public'
    return `${dialect.quote(schema)}.${dialect.quote(tableName)}`
  }
  if (engine === 'mysql' && database) {
    return `${dialect.quote(database)}.${dialect.quote(tableName)}`
  }
  return dialect.quote(tableName)
}

export async function openEngineSession(entry, database) {
  return getEngineAdapter(engineOf(entry)).openSession(entry, database)
}

export async function queryEngineSession(session, sql, params: any[] = [], timeout = undefined) {
  return getEngineAdapter(session.engine).querySession(session, sql, params, timeout)
}

export async function runOnEntry(entry, database, sql, params: any[] = [], timeout) {
  const session = await openEngineSession(entry, database)
  try {
    return await queryEngineSession(session, sql, params, timeout)
  } finally {
    session.release()
  }
}
