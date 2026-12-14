export function normalizeMultilineText(value: any, maxLength = Infinity) {
  if (typeof value !== 'string') return ''
  return value.replace(/\r\n/g, '\n').slice(0, maxLength)
}

export function firstNonEmptyLine(text: string) {
  return (
    String(text || '')
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) || ''
  )
}
