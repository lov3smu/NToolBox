// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderWechatArticle } from './wechatFormatter'

describe('renderWechatArticle', () => {
  it('renders markdown with lazy highlight and MathJax output', async () => {
    const result = await renderWechatArticle(
      ['# 标题', '', '```js', 'const answer = 42', '```', '', '行内公式 $x^2$'].join('\n'),
      {},
      {}
    )
    expect(result.html).toContain('标题')
    expect(result.html).toContain('hljs-keyword')
    expect(result.html).toContain('data-wx-math-rendered')
    expect(result.html).toContain('<svg')
    expect(result.highlightFailed).toBe(false)
    expect(result.mathFailed).toBe(false)
  })
})
