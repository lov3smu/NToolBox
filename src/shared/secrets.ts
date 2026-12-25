import { IMAGE_HOST_PROVIDERS, isSecretProviderField } from './imageHosts.js'

export const SECRET_MASK = '********'

export function isSecretMask(value) {
  return value === SECRET_MASK
}

export function maskSecret(value) {
  return typeof value === 'string' && value.trim() ? SECRET_MASK : ''
}

export function maskAiApiKeys(keys) {
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return {}
  const result: any = {}
  for (const [name, value] of Object.entries(keys)) result[name] = maskSecret(value)
  return result
}

export function maskImageHostSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return settings
  const result = JSON.parse(JSON.stringify(settings))
  if (!result.providers || typeof result.providers !== 'object') return result
  for (const provider of IMAGE_HOST_PROVIDERS) {
    const values = result.providers[provider.id]
    if (!values || typeof values !== 'object') continue
    for (const field of provider.fields) {
      if (!isSecretProviderField(field)) continue
      values[field.key] = maskSecret(values[field.key])
    }
  }
  return result
}

export const MCP_SECRET_FIELDS = ['env', 'headers']

function cloneMcpServers(servers) {
  return (Array.isArray(servers) ? servers : []).map((server) => ({
    ...server,
    env: server?.env && typeof server.env === 'object' ? { ...server.env } : server?.env,
    headers: server?.headers && typeof server.headers === 'object' ? { ...server.headers } : server?.headers
  }))
}

export function maskMcpServers(servers) {
  if (!Array.isArray(servers)) return []
  return cloneMcpServers(servers).map((server) => {
    for (const field of MCP_SECRET_FIELDS) {
      const values = server[field]
      if (!values || typeof values !== 'object' || Array.isArray(values)) continue
      for (const [key, value] of Object.entries(values)) values[key] = maskSecret(value)
    }
    return server
  })
}

export function maskConnectionPasswords(connections) {
  if (!Array.isArray(connections)) return connections
  return connections.map((connection) => {
    if (!connection || typeof connection !== 'object' || Array.isArray(connection)) return connection
    return { ...connection, password: maskSecret(connection.password) }
  })
}

export function maskConfigForRenderer(config) {
  if (!config || typeof config !== 'object') return config
  return {
    ...config,
    ai: {
      ...config.ai,
      keys: maskAiApiKeys(config.ai?.keys)
    },
    database: config.database
      ? {
          ...config.database,
          connections: maskConnectionPasswords(config.database.connections)
        }
      : config.database,
    redis: config.redis
      ? {
          ...config.redis,
          connections: maskConnectionPasswords(config.redis.connections)
        }
      : config.redis,
    image_hosting: maskImageHostSettings(config.image_hosting),
    network: config.network
      ? {
          ...config.network,
          proxy: config.network.proxy
            ? { ...config.network.proxy, url: maskProxyUrl(config.network.proxy.url) }
            : config.network.proxy
        }
      : config.network,
    extensions: {
      ...config.extensions,
      mcp_servers: maskMcpServers(config.extensions?.mcp_servers)
    }
  }
}

export function restoreMaskedAiApiKeys(input, stored) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input
  const result = { ...input }
  for (const [name, value] of Object.entries(result)) {
    if (!isSecretMask(value)) continue
    result[name] = typeof stored?.[name] === 'string' ? stored[name] : ''
  }
  return result
}

export function restoreMaskedImageHostSettings(input, stored) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input
  const result = JSON.parse(JSON.stringify(input))
  const providers = result.providers
  if (!providers || typeof providers !== 'object') return result
  for (const provider of IMAGE_HOST_PROVIDERS) {
    const values = providers[provider.id]
    if (!values || typeof values !== 'object') continue
    for (const field of provider.fields) {
      if (!isSecretProviderField(field) || !isSecretMask(values[field.key])) continue
      const storedValue = stored?.providers?.[provider.id]?.[field.key]
      values[field.key] = typeof storedValue === 'string' ? storedValue : ''
    }
  }
  return result
}

export function restoreMaskedMcpServers(input, stored) {
  if (!Array.isArray(input)) return input
  const storedByName = new Map(
    (Array.isArray(stored) ? stored : [])
      .filter((item) => item && typeof item.name === 'string')
      .map((item) => [item.name, item])
  )
  return cloneMcpServers(input).map((server) => {
    const source =
      storedByName.get(server?.name) || (server?.previousName ? storedByName.get(server.previousName) : null)
    for (const field of MCP_SECRET_FIELDS) {
      const values = server[field]
      if (!values || typeof values !== 'object' || Array.isArray(values)) continue
      for (const [key, value] of Object.entries(values)) {
        if (!isSecretMask(value)) continue
        const storedValue = source?.[field]?.[key]
        values[key] = typeof storedValue === 'string' ? storedValue : ''
      }
    }
    if (server && typeof server === 'object') delete server.previousName
    return server
  })
}

function restoreMaskedConnectionPasswords(input, stored) {
  if (!Array.isArray(input)) return input
  const storedConnections = Array.isArray(stored) ? stored : []
  return input.map((connection) => {
    if (!connection || typeof connection !== 'object' || Array.isArray(connection)) return connection
    const cleaned = { ...connection }
    const previousName = typeof cleaned.previousName === 'string' ? cleaned.previousName : ''
    if (previousName) delete cleaned.previousName
    if (!isSecretMask(cleaned.password)) return cleaned
    const source = storedConnections.find((item) => {
      if (!item || typeof item !== 'object') return false
      if (cleaned.id && item.id === cleaned.id) return true
      if (cleaned.name && item.name === cleaned.name) return true
      return Boolean(previousName && item.name === previousName)
    })
    return {
      ...cleaned,
      password: typeof source?.password === 'string' ? source.password : ''
    }
  })
}

export function restoreMaskedDatabaseConnectionPasswords(input, stored) {
  return restoreMaskedConnectionPasswords(input, stored)
}

export function restoreMaskedRedisConnectionPasswords(input, stored) {
  return restoreMaskedConnectionPasswords(input, stored)
}

function parseProxyUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    return new URL(value.trim())
  } catch {
    return null
  }
}

export function proxyUrlHasCredentials(value) {
  const url = parseProxyUrl(value)
  return Boolean(url && (url.username || url.password))
}

export function maskProxyUrl(value) {
  const url = parseProxyUrl(value)
  if (!url || (!url.username && !url.password)) return value
  if (url.password) url.password = SECRET_MASK
  else url.username = SECRET_MASK
  return url.toString()
}

export function restoreMaskedProxyUrl(input, stored) {
  if (typeof input !== 'string' || !input.includes(SECRET_MASK)) return input
  const incoming = parseProxyUrl(input)
  if (!incoming) return input
  const previous = parseProxyUrl(stored)
  const sameTarget = Boolean(previous && previous.protocol === incoming.protocol && previous.host === incoming.host)
  if (incoming.password === SECRET_MASK) incoming.password = sameTarget ? previous.password : ''
  if (incoming.username === SECRET_MASK) incoming.username = sameTarget ? previous.username : ''
  return incoming.toString()
}

export function transformImageHostSecrets(settings, transform) {
  if (!settings || typeof settings !== 'object') return settings
  const providers = settings.providers
  if (!providers || typeof providers !== 'object') return settings
  for (const provider of IMAGE_HOST_PROVIDERS) {
    const values = providers[provider.id]
    if (!values || typeof values !== 'object') continue
    for (const field of provider.fields) {
      if (!isSecretProviderField(field)) continue
      const value = values[field.key]
      if (typeof value === 'string' && value) values[field.key] = transform(value)
    }
  }
  return settings
}
