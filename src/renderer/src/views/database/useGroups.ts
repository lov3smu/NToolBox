import { t } from '@/i18n'
import { getConfig, patchConfig } from '@/ipc'
import { logError } from '@/utils/log'
export function createGroups(state, api) {
  const {
    activeTabId,
    editingGroup,
    expandedDatabases,
    expandedObjectCategories,
    newGroupName,
    openedDatabases,
    selectedDatabase,
    showGroupDialog,
    showManageDialog,
    tables,
    tabs
  } = state

  function openNewGroupDialog() {
    editingGroup.value = null
    newGroupName.value = ''
    showGroupDialog.value = true
  }

  function editGroup(group) {
    editingGroup.value = group
    newGroupName.value = group.name
    showGroupDialog.value = true
  }

  function closeGroupDialog() {
    showGroupDialog.value = false
    editingGroup.value = null
    newGroupName.value = ''
  }

  async function saveGroup() {
    if (!newGroupName.value) {
      await api.showMessage(t('请输入分组名称'), 'warning')
      return
    }

    try {
      const config = await getConfig()
      const dbConnectionGroups = config.database?.connection_groups || []

      if (editingGroup.value) {
        const index = dbConnectionGroups.indexOf(editingGroup.value.name)
        if (index >= 0) {
          if (newGroupName.value !== editingGroup.value.name && dbConnectionGroups.includes(newGroupName.value)) {
            await api.showMessage(t('分组名称已存在'), 'error')
            return
          }
          dbConnectionGroups[index] = newGroupName.value

          const dbConnections = config.database?.connections || []
          dbConnections.forEach((conn) => {
            if (conn.group === editingGroup.value.name) {
              conn.group = newGroupName.value
            }
          })
        }
      } else {
        if (dbConnectionGroups.includes(newGroupName.value)) {
          await api.showMessage(t('分组名称已存在'), 'error')
          return
        }
        dbConnectionGroups.push(newGroupName.value)
      }

      await patchConfig({ database: { connection_groups: dbConnectionGroups } })

      showGroupDialog.value = false
      editingGroup.value = null
      newGroupName.value = ''
      await api.loadConnections()
    } catch (error) {
      logError('保存分组失败:', error)
      await api.showMessage(t('保存分组失败: ') + error.message, 'error')
    }
  }

  async function deleteGroup(groupName) {
    const confirmed = await api.showConfirm(
      t('确定要删除分组 "{p0}" 吗？分组内的连接将变为未分组状态。', { p0: groupName })
    )
    if (!confirmed) return

    try {
      const config = await getConfig()
      const dbConnectionGroups = config.database?.connection_groups || []
      const index = dbConnectionGroups.indexOf(groupName)

      if (index >= 0) {
        dbConnectionGroups.splice(index, 1)

        const dbConnections = config.database?.connections || []
        dbConnections.forEach((conn) => {
          if (conn.group === groupName) {
            conn.group = ''
          }
        })

        await patchConfig({ database: { connection_groups: dbConnectionGroups } })
        await api.loadConnections()
      }
    } catch (error) {
      logError('删除分组失败:', error)
      await api.showMessage(t('删除分组失败: ') + error.message, 'error')
    }
  }

  function openManageDialog() {
    showManageDialog.value = true
  }

  function closeManageDialog() {
    showManageDialog.value = false
  }

  function openNewQuery(conn) {
    if (!conn.active) {
      api.selectConnection(conn)
      api.connectToDatabase()
    } else {
      api.selectConnection(conn)
    }
    api.createQueryTab(conn.name)
  }

  async function moveToGroup(conn, groupName) {
    try {
      const config = await getConfig()
      const dbConnections = config.database?.connections || []
      const index = dbConnections.findIndex((c) => c.name === conn.name)

      if (index >= 0) {
        dbConnections[index].group = groupName
        await patchConfig({ database: { connections: dbConnections } })
        await api.loadConnections()
      }
    } catch (error) {
      logError('移动连接失败:', error)
      await api.showMessage(t('移动连接失败: ') + error.message, 'error')
    }
  }

  async function removeFromGroup(conn) {
    try {
      const config = await getConfig()
      const dbConnections = config.database?.connections || []
      const index = dbConnections.findIndex((c) => c.name === conn.name)

      if (index >= 0) {
        dbConnections[index].group = ''
        await patchConfig({ database: { connections: dbConnections } })
        await api.loadConnections()
      }
    } catch (error) {
      logError('从组中删除失败:', error)
      await api.showMessage(t('从组中删除失败: ') + error.message, 'error')
    }
  }

  async function openDatabase(target) {
    if (!target.connection || !target.database) return
    await api.openDatabaseFromSidebar(target.connection, target.database)
  }

  async function closeDatabase(target) {
    if (!target.connection || !target.database) return
    const connName = target.connection.name
    const dbName = target.database
    const key = `${connName}_${dbName}`

    const tabsToClose = tabs.value.filter(
      (t) => t.type === 'query' && t.connectionName === connName && t.database === dbName
    )

    const work = api.collectTabWork(tabsToClose)
    if (work.total > 0) {
      const confirmed = await api.showConfirm(
        t('数据库 "{p0}" 下还有未保存的内容：{p1}。关闭数据库将关闭相关查询标签并丢弃以上内容，是否继续？', {
          p0: dbName,
          p1: api.formatTabWork(work)
        }),
        t('关闭数据库')
      )
      if (!confirmed) return
    }

    await api.releaseTabTransactions(tabsToClose)

    openedDatabases.value = openedDatabases.value.filter((k) => k !== key)

    expandedDatabases.value = expandedDatabases.value.filter((k) => k !== key)

    expandedObjectCategories.value = expandedObjectCategories.value.filter((k) => !k.startsWith(`${key}_`))

    tabsToClose.forEach((t) => {
      const index = tabs.value.findIndex((tab) => tab.id === t.id)
      if (index >= 0) {
        tabs.value.splice(index, 1)
      }
    })

    if (tabsToClose.length > 0 && tabsToClose.some((t) => t.id === activeTabId.value)) {
      const remainingTabs = tabs.value.filter((t) => t.id !== activeTabId.value)
      if (remainingTabs.length > 0) {
        activeTabId.value = remainingTabs[remainingTabs.length - 1].id
      } else {
        activeTabId.value = 'object'
      }
    }

    if (selectedDatabase.value === target.database) {
      selectedDatabase.value = ''
      tables.value = []
      api.clearObjectInfo()
    }
  }

  return {
    openNewGroupDialog,
    editGroup,
    closeGroupDialog,
    saveGroup,
    deleteGroup,
    openManageDialog,
    closeManageDialog,
    openNewQuery,
    moveToGroup,
    removeFromGroup,
    openDatabase,
    closeDatabase
  }
}
