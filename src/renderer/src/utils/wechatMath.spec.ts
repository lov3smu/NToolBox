import { beforeEach, describe, expect, it } from 'vitest'
import { buildMathFallbackHtml, clearMathCache, renderMathToSvg } from './wechatMath'

beforeEach(() => {
  clearMathCache()
})

describe('wechatMath', () => {
  it('renders inline math as decorated SVG', async () => {
    const svg = await renderMathToSvg('x^2')
    expect(svg).toContain('<svg')
    expect(svg).toContain('style="max-width:100%;height:auto;')
    expect(svg).toContain('</svg>')
  })

  it('renders display math as SVG', async () => {
    const svg = await renderMathToSvg('\\sum_{i=1}^{n} i', true)
    expect(svg).toContain('<svg')
    expect(svg).toContain('</svg>')
  })

  it('returns empty output for empty input', async () => {
    await expect(renderMathToSvg('   ')).resolves.toBe('')
  })

  it('caches identical expressions', async () => {
    const first = await renderMathToSvg('a + b')
    const second = await renderMathToSvg('a + b')
    expect(second).toBe(first)
  })

  it('escapes the fallback markup', () => {
    expect(buildMathFallbackHtml('<script>alert(1)</script>')).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })
})
