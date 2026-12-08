export function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function resolveMcpEndpointUrl(data, base) {
  try {
    const origin = new URL(base).origin
    const target = new URL(String(data || '').trim(), base)
    if (target.origin !== origin) return ''
    return target.toString()
  } catch {
    return ''
  }
}
