import { describe, expect, it } from 'vitest'
import {
  buildSessionMarkdown,
  collectKnowledgeCitations,
  collectMessageCitations
} from '../src/shared/chatMarkdown.js'

describe('chatMarkdown', () => {
  it('builds a session export with roles and citations', () => {
    const markdown = buildSessionMarkdown(
      {
        title: '排障记录',
        workspace: '/tmp/ws',
        provider: 'bailian',
        model: 'qwen-max',
        messages: [
          { role: 'user', content: '看看这个报错', createdAt: 1700000000000 },
          {
            role: 'assistant',
            content: '已定位到问题。',
            createdAt: 1700000001000,
            steps: [
              { name: 'file-ops', status: 'success', arguments: '{"action":"read","path":"src/a.js"}' },
              {
                name: 'knowledge-search',
                status: 'success',
                arguments: '{"query":"部署"}',
                metadata: {
                  citations: [
                    {
                      id: 'kb:1',
                      path: '/docs/deploy.md',
                      label: 'deploy.md',
                      sourceLabel: 'docs',
                      line: 3,
                      excerpt: '使用 Docker 构建镜像',
                      score: 12
                    }
                  ]
                }
              },
              { name: 'web-fetch', status: 'error', arguments: '{"url":"https://example.com/doc"}' }
            ]
          },
          { role: 'assistant', content: '被暂停的回复', paused: true }
        ]
      },
      { exportedAt: 1700000002000 }
    )

    expect(markdown).toContain('# 排障记录')
    expect(markdown).toContain('- 工作区：`/tmp/ws`')
    expect(markdown).toContain('- 模型：bailian / qwen-max')
    expect(markdown).toContain('## 用户 1')
    expect(markdown).toContain('## 助手')
    expect(markdown).toContain('> 引用来源：')
    expect(markdown).toContain('`file-ops`（完成）：src/a.js')
    expect(markdown).toContain('`web-fetch`（失败）：https://example.com/doc')
    expect(markdown.match(/`file-ops`/g)).toHaveLength(1)
    expect(markdown).toContain('> 知识库引用：')
    expect(markdown).toContain('`/docs/deploy.md` 第 3 行（docs）：使用 Docker 构建镜像')
    expect(markdown).toContain('该轮回复被用户暂停')
  })

  it('deduplicates structured knowledge citations', () => {
    const message = {
      steps: [
        {
          metadata: {
            citations: [
              { id: 'kb:1', path: '/docs/a.md', line: 2, excerpt: 'A' },
              { id: 'kb:1', path: '/docs/a.md', line: 2, excerpt: 'A' },
              { path: '/docs/b.md', line: 0 }
            ]
          }
        }
      ]
    }
    const citations = collectKnowledgeCitations(message)
    expect(citations).toHaveLength(2)
    expect(citations[1]).toMatchObject({ path: '/docs/b.md', line: 1 })
  })

  it('falls back to summary tools when no steps exist', () => {
    const citations = collectMessageCitations({ summary: { tools: ['db-query', 'db-query', 'memory-search'] } })
    expect(citations).toEqual([
      { tool: 'db-query', status: '', target: '' },
      { tool: 'memory-search', status: '', target: '' }
    ])
  })

  it('handles array content and empty sessions', () => {
    const markdown = buildSessionMarkdown({
      title: '',
      messages: [{ role: 'user', content: [{ type: 'text', text: '第一段' }, { text: '第二段' }] }]
    })
    expect(markdown).toContain('# 新会话')
    expect(markdown).toContain('第一段\n第二段')
    expect(buildSessionMarkdown(null)).toContain('# 新会话')
  })
})
