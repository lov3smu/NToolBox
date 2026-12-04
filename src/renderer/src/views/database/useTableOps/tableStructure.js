import { t } from '@/i18n'
import { dbExportTable, dbGetTableMeta, saveSqlFile, writeFile } from '@/api'
import { logError } from '@/utils/log'

export function createTableStructure({ api }) {
  async function deleteTable(target) {
    if (!target.connection || !target.database || !target.table) return

    const confirmed = await api.showConfirm(t('确定要删除表 "{p0}" 吗？此操作不可恢复！', { p0: target.table }))
    if (!confirmed) return

    api.selectConnection(target.connection)

    const result = await api.executeSqlDirect(
      `DROP TABLE \`${target.database}\`.\`${target.table}\`;`,
      target.connection.name
    )

    if (result.success) {
      await api.loadDatabaseObjects(target.connection.name, target.database, { force: true })
      await api.showMessage(t('表 "{p0}" 已删除', { p0: target.table }), 'success')
    } else {
      await api.showMessage(t('删除表失败: ') + result.error, 'error')
    }
  }

  async function emptyTable(target) {
    if (!target.connection || !target.database || !target.table) return

    const confirmed = await api.showConfirm(
      t('确定要清空表 "{p0}" 的所有数据吗？此操作不可恢复！', { p0: target.table })
    )
    if (!confirmed) return

    api.selectConnection(target.connection)

    const result = await api.executeSqlDirect(
      `DELETE FROM \`${target.database}\`.\`${target.table}\`;`,
      target.connection.name
    )

    if (result.success) {
      await api.showMessage(t('表 "{p0}" 已清空', { p0: target.table }), 'success')
    } else {
      await api.showMessage(t('清空表失败: ') + result.error, 'error')
    }
  }

  async function truncateTable(target) {
    if (!target.connection || !target.database || !target.table) return

    const confirmed = await api.showConfirm(
      t('确定要截断表 "{p0}" 吗？此操作将删除所有数据并重置自增ID，不可恢复！', { p0: target.table })
    )
    if (!confirmed) return

    api.selectConnection(target.connection)

    const result = await api.executeSqlDirect(
      `TRUNCATE TABLE \`${target.database}\`.\`${target.table}\`;`,
      target.connection.name
    )

    if (result.success) {
      await api.showMessage(t('表 "{p0}" 已截断', { p0: target.table }), 'success')
    } else {
      await api.showMessage(t('截断表失败: ') + result.error, 'error')
    }
  }

  async function copyTable(target, type) {
    if (!target.connection || !target.database || !target.table) return

    const newTableName = `${target.table}_copy`

    api.selectConnection(target.connection)

    if (type === 'structure') {
      const result = await api.executeSqlDirect(
        `CREATE TABLE \`${target.database}\`.\`${newTableName}\` LIKE \`${target.database}\`.\`${target.table}\`;`,
        target.connection.name
      )

      if (result.success) {
        await api.loadDatabaseObjects(target.connection.name, target.database, { force: true })
        await api.showMessage(t('表结构已复制到 "{p0}"', { p0: newTableName }), 'success')
      } else {
        await api.showMessage(t('复制表结构失败: ') + result.error, 'error')
      }
    } else {
      const createResult = await api.executeSqlDirect(
        `CREATE TABLE \`${target.database}\`.\`${newTableName}\` LIKE \`${target.database}\`.\`${target.table}\`;`,
        target.connection.name
      )

      if (!createResult.success) {
        await api.showMessage(t('复制表结构失败: ') + createResult.error, 'error')
        return
      }

      const insertResult = await api.executeSqlDirect(
        `INSERT INTO \`${target.database}\`.\`${newTableName}\` SELECT * FROM \`${target.database}\`.\`${target.table}\`;`,
        target.connection.name
      )

      if (insertResult.success) {
        await api.loadDatabaseObjects(target.connection.name, target.database, { force: true })
        await api.showMessage(t('表已复制到 "{p0}"（包含数据）', { p0: newTableName }), 'success')
      } else {
        await api.showMessage(t('复制表数据失败: ') + insertResult.error, 'error')
      }
    }
  }

  async function dumpTable(target, type) {
    if (!target.connection || !target.database || !target.table) return

    try {
      api.selectConnection(target.connection)

      if (!target.connection.active) {
        await api.connectToDatabase()
      }

      const header = [
        t('-- 表转储: {p0}', { p0: target.table }),
        t('-- 数据库: {p0}', { p0: target.database }),
        t('-- 生成时间: {p0}', { p0: new Date().toISOString() }),
        t('-- 连接: {p0}:{p1}', { p0: target.connection.host, p1: target.connection.port }),
        '',
        `USE \`${target.database}\`;`,
        ''
      ].join('\n')

      let body = ''
      if (type === 'structure') {
        const meta = await dbGetTableMeta(target.connection.name, target.database, target.table)
        if (!meta.success) {
          await api.showMessage(t('获取表结构失败: ') + meta.error, 'error')
          return
        }
        body = `DROP TABLE IF EXISTS \`${target.table}\`;\n${meta.ddl};\n`
      } else {
        const result = await dbExportTable(target.connection.name, target.database, target.table, {
          format: 'sql',
          includeStructure: true,
          maxRows: 1000000
        })
        if (!result.success) {
          await api.showMessage(t('转储表失败: ') + result.error, 'error')
          return
        }
        body = result.content
        if (result.truncated) {
          body += '\n' + t('-- 提示: 数据量超过导出上限，已截断') + '\n'
        }
      }

      const defaultFileName = `${target.table}_${type}_${Date.now()}.sql`
      const saveResult = await saveSqlFile(defaultFileName)
      if (saveResult.canceled || !saveResult.filePath) return

      const writeResult = await writeFile(saveResult.filePath, `${header}${body}\n`)
      if (writeResult.success) {
        await api.showMessage(t('转储文件已保存到: {p0}', { p0: saveResult.filePath }), 'success')
      } else {
        await api.showMessage(t('保存文件失败: ') + writeResult.error, 'error')
      }
    } catch (error) {
      logError('转储表失败:', error)
      await api.showMessage(t('转储表失败: ') + error.message, 'error')
    }
  }

  async function renameTable(target) {
    if (!target.connection || !target.database || !target.table) return

    const newTableName = await api.showPrompt('请输入新的表名：', target.table)
    if (!newTableName || newTableName === target.table) return

    const confirmed = await api.showConfirm(
      t('确定要将表 "{p0}" 重命名为 "{p1}" 吗？', { p0: target.table, p1: newTableName })
    )
    if (!confirmed) return

    api.selectConnection(target.connection)

    const result = await api.executeSqlDirect(
      `RENAME TABLE \`${target.database}\`.\`${target.table}\` TO \`${target.database}\`.\`${newTableName}\`;`,
      target.connection.name
    )

    if (result.success) {
      await api.loadDatabaseObjects(target.connection.name, target.database, { force: true })
      await api.showMessage(t('表已重命名为 "{p0}"', { p0: newTableName }), 'success')
    } else {
      await api.showMessage(t('重命名表失败: ') + result.error, 'error')
    }
  }

  async function refreshTable(target) {
    if (!target.connection || !target.database) return

    api.selectConnection(target.connection)
    await api.loadDatabaseObjects(target.connection.name, target.database, { force: true })
    await api.showMessage(t('表列表已刷新'), 'success')
  }

  return {
    deleteTable,
    emptyTable,
    truncateTable,
    copyTable,
    dumpTable,
    renameTable,
    refreshTable
  }
}
