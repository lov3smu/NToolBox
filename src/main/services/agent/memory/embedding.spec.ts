import { describe, expect, it } from 'vitest'
import { cosineSimilarity, embedLocalText, isLocalEmbeddingEnabled } from './embedding'

describe('local knowledge embedding', () => {
  it('builds deterministic normalized vectors and ranks related text higher', () => {
    const query = embedLocalText('Docker 部署流程与发布脚本')
    const related = embedLocalText('使用 Docker 部署服务')
    const unrelated = embedLocalText('数据库连接池配置')
    expect(embedLocalText('Docker 部署流程与发布脚本')).toEqual(query)
    expect(Math.hypot(...query)).toBeCloseTo(1, 6)
    expect(cosineSimilarity(query, related)).toBeGreaterThan(cosineSimilarity(query, unrelated))
    expect(embedLocalText('maxFileMb')).toEqual(embedLocalText('max file mb'))
  })

  it('is opt-in through the environment flag', () => {
    expect(isLocalEmbeddingEnabled({})).toBe(false)
    expect(isLocalEmbeddingEnabled({ NTOOLBOX_KNOWLEDGE_LOCAL_EMBEDDING: 'off' })).toBe(false)
    expect(isLocalEmbeddingEnabled({ NTOOLBOX_KNOWLEDGE_LOCAL_EMBEDDING: '1' })).toBe(true)
    expect(isLocalEmbeddingEnabled({ NTOOLBOX_KNOWLEDGE_LOCAL_EMBEDDING: 'true' })).toBe(true)
  })
})
