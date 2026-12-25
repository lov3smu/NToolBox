import { IMAGE_HOST_PROVIDERS, isSecretProviderField } from './imageHosts.js'
import { proxyUrlHasCredentials } from './secrets.js'

function isConfiguredValue(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function countConfiguredEntries(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return 0
  return Object.values(values).filter((value) => isConfiguredValue(value)).length
}

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

const SENSITIVE_NAME_PATTERN = /(token|key|secret|pass(word)?|auth|credential|cookie)/i

function countSensitiveEntries(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return 0
  return Object.entries(values).filter(
    ([key, value]) => isConfiguredValue(value) && SENSITIVE_NAME_PATTERN.test(String(key))
  ).length
}

function countScheduledSecrets(task) {
  let count = 0
  const headers = typeof task?.headers === 'string' ? task.headers : ''
  for (const line of headers.split(/\r?\n/)) {
    const separator = line.indexOf(':')
    if (separator <= 0) continue
    const name = line.slice(0, separator).trim()
    const value = line.slice(separator + 1).trim()
    if (value && SENSITIVE_NAME_PATTERN.test(name)) count += 1
  }
  const url = typeof task?.url === 'string' ? task.url.trim() : ''
  if (url) {
    try {
      const parsed = new URL(url)
      if (parsed.username || parsed.password) count += 1
    } catch {
      // 非 URL 的地址不计入凭据
    }
  }
  return count
}

export function buildCredentialOverview(source) {
  const config = asObject(source)
  const groups: any[] = []

  const aiKeys = asObject(config.ai?.keys)
  groups.push({
    id: 'ai',
    items: Object.entries(aiKeys)
      .filter(([, value]) => isConfiguredValue(value))
      .map(([name]) => ({ name }))
  })

  const imageProviders = asObject(config.image_hosting?.providers)
  groups.push({
    id: 'image-hosting',
    items: IMAGE_HOST_PROVIDERS.flatMap((provider) => {
      const values = asObject(imageProviders[provider.id])
      const secrets = provider.fields.filter(
        (field) => isSecretProviderField(field) && isConfiguredValue(values[field.key])
      )
      return secrets.length ? [{ name: provider.name, secretCount: secrets.length }] : []
    })
  })

  const proxyUrl = config.network?.proxy?.url
  groups.push({
    id: 'proxy',
    items: isConfiguredValue(proxyUrl) && proxyUrlHasCredentials(proxyUrl) ? [{ name: 'proxy', secretCount: 1 }] : []
  })

  groups.push({
    id: 'mcp',
    items: asArray(config.extensions?.mcp_servers).flatMap((server) => {
      const secretCount = countConfiguredEntries(server?.env) + countConfiguredEntries(server?.headers)
      return secretCount > 0 ? [{ name: String(server?.name || ''), secretCount }] : []
    })
  })

  groups.push({
    id: 'database',
    items: asArray(config.database?.connections).flatMap((connection) =>
      connection?.savePassword && isConfiguredValue(connection.password)
        ? [{ name: String(connection.name || connection.host || '') }]
        : []
    )
  })

  groups.push({
    id: 'http',
    items: asArray(config.http_environments).flatMap((environment) => {
      const secretCount = countSensitiveEntries(environment?.variables)
      return secretCount > 0 ? [{ name: String(environment?.name || ''), secretCount }] : []
    })
  })

  groups.push({
    id: 'scheduled',
    items: asArray(config.scheduled_tasks).flatMap((task) => {
      const secretCount = countScheduledSecrets(task)
      return secretCount > 0 ? [{ name: String(task?.name || task?.id || ''), secretCount }] : []
    })
  })

  return {
    total: groups.reduce((sum, group) => sum + group.items.length, 0),
    groups
  }
}
