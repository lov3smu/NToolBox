import { nextTick } from 'vue'
import { t } from '@/i18n'
import {
  getConfig,
  patchConfig,
  redisCloseAll,
  redisConnect,
  redisDisconnect,
  redisSessions,
  redisTestConnection
} from '@/ipc'
import { normalizeRedisConnection } from '@shared/redisClient'
import { applyLiveSessions, buildLiveSessionMap, resolveLiveDb } from './redisConnectionsModel'
import { recordConnectionActive, toPlainRecord, unwrapResult } from './redisState'

export function useRedisConnections(state, hooks: any = {}) {
  const { connections, selectedName, activeDb, busy, showSuccess, showError } = state

  async function loadConnections() {
    try {
      const [config, live] = await Promise.all([getConfig(), redisSessions()])
      const saved = config.redis?.connections || []
      // 主进程会话常驻：重新进入页面或刷新时按存活会话恢复在线状态与当前库
      const liveMap = buildLiveSessionMap(live, connections.value)
      connections.value = applyLiveSessions(saved, liveMap)
      if (!selectedName.value && connections.value.length) {
        selectedName.value = connections.value[0].name
        activeDb.value = resolveLiveDb(liveMap, selectedName.value) ?? connections.value[0].db ?? 0
      }
      for (const connection of connections.value) {
        if (connection.autoConnect) {
          selectedName.value = connection.name
          await connectToConnection(connection, { silent: true, db: resolveLiveDb(liveMap, connection.name) })
        }
      }
      const current = connections.value.find((item) => item.name === selectedName.value)
      const currentDb = current?.active ? resolveLiveDb(liveMap, current.name) : null
      if (currentDb !== null) {
        // 等 selectedName 的 watcher 先按其配置库重置，再用会话库覆盖
        await nextTick()
        activeDb.value = currentDb
      }
    } catch (error) {
      showError(error?.message || t('加载 Redis 连接失败'))
    }
  }

  function startCreate(group = '') {
    state.editingName.value = ''
    state.draft.value = state.createDraft()
    const preset = String(group || '').trim()
    if (preset) state.draft.value.group = preset
    state.showDialog.value = true
  }

  function startCreateFromDraft(draft) {
    startCreate()
    if (!draft || typeof draft !== 'object') return
    const connection = normalizeRedisConnection({ ...toPlainRecord(state.draft.value), ...draft })
    connection.password = ''
    state.draft.value = connection
  }

  function startEdit(connection) {
    state.editingName.value = connection.name
    state.draft.value = normalizeRedisConnection(toPlainRecord(connection))
    state.showDialog.value = true
  }

  function closeDialog() {
    state.showDialog.value = false
  }

  async function testDraft() {
    busy.value = true
    try {
      const result = await redisTestConnection(toPlainRecord(state.draft.value))
      if (result?.success) showSuccess(result.message || t('连接成功'))
      else showError(result?.error || t('连接失败'))
    } finally {
      busy.value = false
    }
  }

  async function saveConnection({ connect = false } = {}) {
    const connection = normalizeRedisConnection(toPlainRecord(state.draft.value))
    if (!connection.name) {
      connection.name = `${connection.host}:${connection.port}`
    }
    busy.value = true
    try {
      const config = await getConfig()
      const list = (config.redis?.connections || []).map((item) => normalizeRedisConnection(item))
      const editing = state.editingName.value
      if (editing && editing !== connection.name) {
        await redisDisconnect(editing)
        recordConnectionActive(connections.value, editing, false)
        const index = list.findIndex((item) => item.name === editing)
        if (index >= 0) list.splice(index, 1)
      }
      const conflict = list.find((item) => item.name === connection.name && item.name !== editing)
      if (conflict) {
        showError(t('连接名称已存在'))
        return false
      }
      const index = list.findIndex((item) => item.name === connection.name)
      if (index >= 0) list[index] = connection
      else list.push(connection)
      const liveSameName = connections.value.find((item) => item.name === connection.name && item.active)
      const endpointChanged = Boolean(
        liveSameName &&
        (liveSameName.host !== connection.host ||
          liveSameName.port !== connection.port ||
          Boolean(liveSameName.ssh?.enabled) !== Boolean(connection.ssh?.enabled) ||
          Boolean(liveSameName.tls?.enabled) !== Boolean(connection.tls?.enabled))
      )
      const saved = await patchConfig({ redis: { connections: list } })
      if (!saved) {
        showError(t('保存连接失败'))
        return false
      }
      state.showDialog.value = false
      const wasEditing = Boolean(editing)
      await loadConnections()
      if (wasEditing && editing !== connection.name) {
        await redisDisconnect(editing)
      }
      if (endpointChanged) {
        // 主进程按名称复用会话，端点变了必须关掉旧会话，否则界面显示的是旧实例
        await redisDisconnect(connection.name)
        recordConnectionActive(connections.value, connection.name, false)
        hooks.onDisconnected?.(connection)
      }
      selectedName.value = connection.name
      activeDb.value = connection.db ?? 0
      if (connect) await connectToConnection(connection)
      hooks.onSaved?.(connection)
      return true
    } catch (error) {
      showError(error?.message || t('保存连接失败'))
      return false
    } finally {
      busy.value = false
    }
  }

  async function connectToConnection(connection, { silent = false, db = null } = {}) {
    if (!connection) return false
    try {
      const targetDb = typeof db === 'number' ? db : activeDb.value
      const result = unwrapResult(await redisConnect(connection.name, targetDb))
      recordConnectionActive(connections.value, connection.name, true)
      activeDb.value = result.db
      if (!silent) showSuccess(t('已连接 {name}', { name: connection.name }))
      hooks.onConnected?.(connection)
      return true
    } catch (error) {
      recordConnectionActive(connections.value, connection.name, false)
      showError(error?.message || t('连接失败'))
      return false
    }
  }

  async function connect() {
    if (!state.selectedConnection.value) return
    await connectToConnection(state.selectedConnection.value)
  }

  async function disconnect(connection = undefined) {
    const target = connection || state.selectedConnection.value
    if (!target) return
    await redisDisconnect(target.name)
    recordConnectionActive(connections.value, target.name, false)
    hooks.onDisconnected?.(target)
  }

  async function closeAll() {
    try {
      unwrapResult(await redisCloseAll())
      for (const connection of connections.value) recordConnectionActive(connections.value, connection.name, false)
      hooks.onAllClosed?.()
      showSuccess(t('已关闭所有连接'))
      return true
    } catch (error) {
      showError(error?.message || t('关闭连接失败'))
      return false
    }
  }

  async function deleteConnection(connection) {
    const target = connection || state.selectedConnection.value
    if (!target) return
    await redisDisconnect(target.name)
    const config = await getConfig()
    const list = (config.redis?.connections || []).filter((item) => item.name !== target.name)
    const saved = await patchConfig({ redis: { connections: list } })
    if (!saved) {
      showError(t('删除连接失败'))
      return
    }
    if (selectedName.value === target.name) selectedName.value = ''
    await loadConnections()
    showSuccess(t('连接已删除'))
  }

  // 分组只是连接上的 group 字段：改字段重新保存即可，会话仍按名称存活
  // 返回 false 失败、null 无变化、true 已保存
  async function patchConnectionGroups(mutate) {
    try {
      const config = await getConfig()
      const list = (config.redis?.connections || []).map((item) => normalizeRedisConnection(item))
      const next = mutate(list)
      if (!next) return null
      const saved = await patchConfig({ redis: { connections: next } })
      if (!saved) {
        showError(t('保存连接失败'))
        return false
      }
      await loadConnections()
      return true
    } catch (error) {
      showError(error?.message || t('保存连接失败'))
      return false
    }
  }

  async function moveConnectionToGroup(connection, group) {
    const name = connection?.name
    const target = String(group || '').trim()
    if (!name) return false
    const result = await patchConnectionGroups((list) => {
      const item = list.find((entry) => entry.name === name)
      if (!item || String(item.group || '') === target) return null
      item.group = target
      return list
    })
    if (result) showSuccess(target ? t('已移动到分组 {name}', { name: target }) : t('已移动到未分组'))
    return result !== false
  }

  async function renameGroup(oldName, newName) {
    const from = String(oldName || '').trim()
    const to = String(newName || '').trim()
    if (!from || !to || from === to) return false
    const result = await patchConnectionGroups((list) => {
      let changed = false
      for (const item of list) {
        if (String(item.group || '') !== from) continue
        item.group = to
        changed = true
      }
      return changed ? list : null
    })
    if (result) showSuccess(t('分组已重命名'))
    return result !== false
  }

  async function clearGroup(group) {
    const name = String(group || '').trim()
    if (!name) return false
    const result = await patchConnectionGroups((list) => {
      let changed = false
      for (const item of list) {
        if (String(item.group || '') !== name) continue
        item.group = ''
        changed = true
      }
      return changed ? list : null
    })
    if (result) showSuccess(t('分组已删除'))
    return result !== false
  }

  async function applyDb(db) {
    const value = Math.max(0, Math.min(255, Math.trunc(Number(db) || 0)))
    if (!state.selectedConnection.value) {
      activeDb.value = value
      return
    }
    activeDb.value = value
    if (state.connected.value) {
      try {
        unwrapResult(await redisConnect(state.selectedConnection.value.name, value))
        hooks.onDbChanged?.(value)
      } catch (error) {
        showError(error?.message || t('切换数据库失败'))
      }
    }
  }

  return {
    loadConnections,
    startCreate,
    startCreateFromDraft,
    startEdit,
    closeDialog,
    testDraft,
    saveConnection,
    connectToConnection,
    connect,
    disconnect,
    closeAll,
    deleteConnection,
    moveConnectionToGroup,
    renameGroup,
    clearGroup,
    applyDb
  }
}
