// 可选本地嵌入实验：不引入模型或新依赖，按词/字符 n-gram 特征哈希成固定维度向量。
// 默认关闭，仅在 NTOOLBOX_KNOWLEDGE_LOCAL_EMBEDDING=1 时参与知识检索。
const DIMENSIONS = 96
const ASCII_WORD_PATTERN = /[a-z0-9_]{2,}/g
const CJK_RUN_PATTERN = /[\u3400-\u9fff]+/g

function fnv1a(value) {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

function addFeature(map, feature, weight = 1) {
  if (!feature) return
  map.set(feature, (map.get(feature) || 0) + weight)
}

function collectFeatures(text) {
  const normalized = String(text || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
  const features = new Map()
  for (const match of normalized.matchAll(ASCII_WORD_PATTERN)) addFeature(features, match[0])
  for (const match of normalized.matchAll(CJK_RUN_PATTERN)) {
    const run = match[0]
    if (run.length === 1) {
      addFeature(features, run)
      continue
    }
    for (let index = 0; index < run.length - 1; index += 1) addFeature(features, run.slice(index, index + 2))
    for (let index = 0; index < run.length - 2; index += 1) addFeature(features, run.slice(index, index + 3))
  }
  return features
}

export function embedLocalText(text, dimensions = DIMENSIONS) {
  const size = Math.max(16, Math.floor(Number(dimensions) || DIMENSIONS))
  const vector = new Array(size).fill(0)
  for (const [feature, count] of collectFeatures(text)) {
    const hash = fnv1a(feature)
    const index = hash % size
    const sign = hash & 0x80000000 ? -1 : 1
    vector[index] += Math.sqrt(count) * sign
  }
  let norm = 0
  for (const value of vector) norm += value * value
  if (norm > 0) {
    const scale = 1 / Math.sqrt(norm)
    for (let index = 0; index < vector.length; index += 1) vector[index] *= scale
  }
  return vector
}

export function cosineSimilarity(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return 0
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < left.length; index += 1) {
    const a = Number(left[index]) || 0
    const b = Number(right[index]) || 0
    dot += a * b
    leftNorm += a * a
    rightNorm += b * b
  }
  if (leftNorm <= 0 || rightNorm <= 0) return 0
  return dot / Math.sqrt(leftNorm * rightNorm)
}

export function isLocalEmbeddingEnabled(env = process.env, configEnabled = false) {
  const value = String(env?.NTOOLBOX_KNOWLEDGE_LOCAL_EMBEDDING || '')
    .trim()
    .toLowerCase()
  if (value) return value === '1' || value === 'true' || value === 'on'
  return Boolean(configEnabled)
}
