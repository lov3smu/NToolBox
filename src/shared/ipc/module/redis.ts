import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    redisTestConnection: 'redis-test-connection',
    redisConnect: 'redis-connect',
    redisDisconnect: 'redis-disconnect',
    redisCloseAll: 'redis-close-all',
    redisScan: 'redis-scan',
    redisCommand: 'redis-command',
    redisKeyInfo: 'redis-key-info',
    redisGetValue: 'redis-get-value',
    redisMutate: 'redis-mutate',
    redisPubsub: 'redis-pubsub',
    redisServer: 'redis-server',
    redisSessions: 'redis-sessions'
  },
  methods: [
    ['redisTestConnection', API_UNAVAILABLE],
    ['redisConnect', API_UNAVAILABLE],
    ['redisDisconnect', API_UNAVAILABLE],
    ['redisCloseAll', API_UNAVAILABLE],
    ['redisScan', API_UNAVAILABLE],
    ['redisCommand', API_UNAVAILABLE],
    ['redisKeyInfo', API_UNAVAILABLE],
    ['redisGetValue', API_UNAVAILABLE],
    ['redisMutate', API_UNAVAILABLE],
    ['redisPubsub', API_UNAVAILABLE],
    ['redisServer', API_UNAVAILABLE],
    ['redisSessions', { success: false, sessions: [] }]
  ],
  events: {
    redisMessage: 'redis-message',
    redisStateChanged: 'redis-state-changed'
  },
  listeners: [
    ['onRedisMessage', 'redisMessage'],
    ['onRedisStateChanged', 'redisStateChanged']
  ]
}
