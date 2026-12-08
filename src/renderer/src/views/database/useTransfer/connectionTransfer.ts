// 连接配置迁移：把已保存连接导出为 JSON 文件，或从文件导入并合并到 config.database.connections
import { t } from '@/i18n'
import { dbSaveConnectionFile, dbSelectConnectionFile, getConfig, patchConfig } from '@/api'
import { normalizeDatabaseEngine } from '@shared/databaseEngines'
import { timestamp } from './exportFormat'

export function createConnectionTransfer({ connectionTransferDialog, connections, api }) {
  function openConnectionTransferDialog(mode) {
    connectionTransferDialog.value = {
      show: true,
      mode,
      includePasswords: false,
      content: '',
      fileName: '',
      importing: false,
      error: ''
    }
    if (mode === 'import') {
      selectConnectionImportFile()
    }
  }

  function closeConnectionTransferDialog() {
    connectionTransferDialog.value.show = false
  }

  async function executeConnectionExport() {
    const dialog = connectionTransferDialog.value
    const list = connections.value.map((conn) => {
      const item: any = {
        name: conn.name,
        engine: normalizeDatabaseEngine(conn.engine),
        group: conn.group || '',
        color: conn.color || '',
        host: conn.host,
        port: conn.port,
        user: conn.user,
        database: conn.database || '',
        schema: conn.schema || '',
        filePath: conn.filePath || '',
        jdbcUrl: conn.jdbcUrl || '',
        jdbcDriverClass: conn.jdbcDriverClass || '',
        jdbcDriverPaths: Array.isArray(conn.jdbcDriverPaths) ? conn.jdbcDriverPaths : [],
        readOnly: conn.readOnly === true,
        savePassword: conn.savePassword !== false,
        charset: conn.charset || '',
        enableKeepAlive: conn.enableKeepAlive,
        keepAliveInterval: conn.keepAliveInterval,
        enableConnectTimeout: conn.enableConnectTimeout,
        connectTimeout: conn.connectTimeout,
        enableReadTimeout: conn.enableReadTimeout,
        readTimeout: conn.readTimeout,
        enableWriteTimeout: conn.enableWriteTimeout,
        writeTimeout: conn.writeTimeout,
        autoConnect: conn.autoConnect,
        ssh: conn.ssh,
        ssl: conn.ssl
      }
      if (dialog.includePasswords) item.password = conn.password || ''
      return item
    })

    const content = JSON.stringify(
      { type: 'ntoolbox-connections', version: 1, exportedAt: new Date().toISOString(), connections: list },
      null,
      2
    )

    const result = await dbSaveConnectionFile(`connections_${timestamp()}.json`, content)
    if (result?.canceled) return
    if (result?.error) {
      await api.showMessage(t('导出失败: ') + result.error, 'error')
      return
    }
    closeConnectionTransferDialog()
    await api.showMessage(t('已导出 {p0} 个连接', { p0: list.length }), 'success')
  }

  async function selectConnectionImportFile() {
    const dialog = connectionTransferDialog.value
    const result = await dbSelectConnectionFile()
    if (!result || result.canceled) {
      if (!dialog.content) closeConnectionTransferDialog()
      return
    }

    try {
      const parsed = JSON.parse(result.content || '')
      const list = Array.isArray(parsed) ? parsed : parsed.connections
      if (!Array.isArray(list) || list.length === 0) {
        dialog.error = t('文件中未找到连接配置')
        return
      }
      dialog.content = result.content
      dialog.fileName = result.filePath.split(/[\\/]/).pop()
      dialog.previewCount = list.length
      dialog.error = ''
    } catch (error) {
      dialog.error = t('连接配置文件解析失败: {p0}', { p0: error.message })
    }
  }

  async function executeConnectionImport() {
    const dialog = connectionTransferDialog.value
    if (dialog.importing) return

    try {
      const parsed = JSON.parse(dialog.content || '')
      const list = Array.isArray(parsed) ? parsed : parsed.connections
      if (!Array.isArray(list) || list.length === 0) {
        dialog.error = t('文件中未找到连接配置')
        return
      }

      dialog.importing = true
      const config = await getConfig()
      const existing = config.database?.connections || []
      const names = new Set(existing.map((conn) => conn.name))
      let imported = 0

      for (const item of list) {
        if (!item || typeof item !== 'object' || !item.name) continue
        const engine = normalizeDatabaseEngine(item.engine)
        if (engine !== 'jdbc' && !item.host && !item.filePath) continue
        if (engine === 'jdbc' && !item.jdbcUrl) continue
        const defaultPort = engine === 'postgres' ? 5432 : engine === 'sqlite' || engine === 'jdbc' ? 0 : 3306
        const defaultUser = engine === 'postgres' ? 'postgres' : engine === 'sqlite' || engine === 'jdbc' ? '' : 'root'
        let name = String(item.name)
        let suffix = 1
        while (names.has(name)) {
          name = `${item.name}_imported${suffix > 1 ? suffix : ''}`
          suffix++
        }
        names.add(name)
        existing.push({
          name,
          engine,
          group: item.group || '',
          color: item.color || '',
          host: item.host || '',
          port: item.port || defaultPort,
          user: item.user || defaultUser,
          database: item.database || '',
          schema: item.schema || '',
          filePath: item.filePath || '',
          jdbcUrl: item.jdbcUrl || '',
          jdbcDriverClass: item.jdbcDriverClass || '',
          jdbcDriverPaths: Array.isArray(item.jdbcDriverPaths)
            ? item.jdbcDriverPaths.map((entry) => String(entry || '')).filter(Boolean)
            : [],
          password: item.password || '',
          savePassword: item.savePassword !== false,
          charset: item.charset || '',
          enableKeepAlive: item.enableKeepAlive !== false,
          keepAliveInterval: item.keepAliveInterval || 240,
          enableConnectTimeout: item.enableConnectTimeout !== false,
          connectTimeout: item.connectTimeout || 30,
          enableReadTimeout: Boolean(item.enableReadTimeout),
          readTimeout: item.readTimeout || 30,
          enableWriteTimeout: item.enableWriteTimeout !== false,
          writeTimeout: item.writeTimeout || 30,
          autoConnect: Boolean(item.autoConnect),
          readOnly: item.readOnly === true,
          ssh: {
            enabled: item.ssh?.enabled === true,
            host: item.ssh?.host || '',
            port: item.ssh?.port || 22,
            user: item.ssh?.user || '',
            keyPath: item.ssh?.keyPath || ''
          },
          ssl: {
            enabled: item.ssl?.enabled === true,
            verify: item.ssl?.verify !== false,
            caPath: item.ssl?.caPath || ''
          }
        })
        imported++
      }

      await patchConfig({ database: { connections: existing } })
      await api.loadConnections()
      closeConnectionTransferDialog()
      await api.showMessage(t('已导入 {p0} 个连接', { p0: imported }), 'success')
    } catch (error) {
      dialog.error = t('导入失败: {p0}', { p0: error.message })
    } finally {
      dialog.importing = false
    }
  }

  return {
    openConnectionTransferDialog,
    closeConnectionTransferDialog,
    executeConnectionExport,
    selectConnectionImportFile,
    executeConnectionImport
  }
}
