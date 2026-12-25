import { IPC_CHANNELS } from '../../../shared/ipc'
import { getConfig } from '../../services/config'
import { t } from '../../services/i18n'
import {
  closeAllRedisSessions,
  connectRedis,
  disconnectRedis,
  getRedisKeyInfo,
  getRedisServerInfo,
  getRedisValuePage,
  listRedisSessions,
  mutateRedis,
  redisPubsub,
  runRedisCommand,
  scanRedisKeys,
  testRedisConnection
} from '../../services/redis/index'

function resolveRedisConnection(name) {
  const connections = getConfig()?.redis?.connections || []
  const connection = connections.find((item) => item.name === name)
  if (!connection) throw new Error(t('Redis 连接不存在: {name}', { name }))
  return connection
}

export function registerRedisHandlers(handle) {
  handle(IPC_CHANNELS.redisTestConnection, async (_event, connection) => testRedisConnection(connection))

  handle(IPC_CHANNELS.redisConnect, async (_event, name, db) => connectRedis(resolveRedisConnection(name), db))

  handle(IPC_CHANNELS.redisDisconnect, async (_event, name) => disconnectRedis(name))

  handle(IPC_CHANNELS.redisCloseAll, async () => {
    await closeAllRedisSessions()
    return { success: true }
  })

  handle(IPC_CHANNELS.redisScan, async (_event, name, options) =>
    scanRedisKeys(resolveRedisConnection(name), options || {})
  )

  handle(IPC_CHANNELS.redisCommand, async (_event, name, command, db) =>
    runRedisCommand(resolveRedisConnection(name), { command, db })
  )

  handle(IPC_CHANNELS.redisKeyInfo, async (_event, name, key, db) =>
    getRedisKeyInfo(resolveRedisConnection(name), key, db)
  )

  handle(IPC_CHANNELS.redisGetValue, async (_event, name, options) =>
    getRedisValuePage(resolveRedisConnection(name), options || {})
  )

  handle(IPC_CHANNELS.redisMutate, async (_event, name, payload) =>
    mutateRedis(resolveRedisConnection(name), payload || {})
  )

  handle(IPC_CHANNELS.redisPubsub, async (event, name, payload) =>
    redisPubsub(event.sender, resolveRedisConnection(name), payload || {})
  )

  handle(IPC_CHANNELS.redisServer, async (_event, name, db) => getRedisServerInfo(resolveRedisConnection(name), { db }))

  handle(IPC_CHANNELS.redisSessions, async () => listRedisSessions())
}
