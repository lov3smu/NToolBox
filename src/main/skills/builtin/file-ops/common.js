import { formatBytes } from '../../../../shared/format.js'

export function formatSize(size) {
  if (!Number.isFinite(size)) return ''
  return formatBytes(size, { decimals: 1, trimZeros: true })
}

export function isBinary(buffer) {
  return buffer.includes(0)
}

export function countOccurrences(text, search, limit = 1000) {
  let count = 0
  let index = 0
  while (count < limit) {
    index = text.indexOf(search, index)
    if (index === -1) break
    count += 1
    index += search.length
  }
  return count
}
