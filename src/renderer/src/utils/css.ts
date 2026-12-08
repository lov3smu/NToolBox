export function styleKey(prefix: string, value: string) {
  const text = String(value || '')
  return (
    prefix + text.charAt(0).toUpperCase() + text.slice(1).replace(/-([a-z0-9])/g, (_match, char) => char.toUpperCase())
  )
}
