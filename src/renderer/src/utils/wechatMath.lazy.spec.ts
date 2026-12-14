import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  mathjaxAttempts: 0,
  conversions: 0,
  lastDisplay: null,
  fail: false
}))

vi.mock('mathjax-full/js/mathjax.js', () => {
  state.mathjaxAttempts += 1
  if (state.fail) throw new Error('mathjax chunk failed')
  return {
    mathjax: {
      document: (_input, config) => ({
        convert: (source, options) => {
          state.conversions += 1
          state.lastDisplay = options.display
          return { source, config }
        }
      })
    }
  }
})

vi.mock('mathjax-full/js/input/tex.js', () => ({
  TeX: class {
    constructor(options) {
      this.options = options
    }
  }
}))

vi.mock('mathjax-full/js/output/svg.js', () => ({
  SVG: class {
    constructor(options) {
      this.options = options
    }
  }
}))

vi.mock('mathjax-full/js/adaptors/liteAdaptor.js', () => ({
  liteAdaptor: () => ({
    outerHTML: (node) => `<svg data-source="${node.source}"></svg>`
  })
}))

vi.mock('mathjax-full/js/handlers/html.js', () => ({
  RegisterHTMLHandler: () => {}
}))

vi.mock('mathjax-full/js/input/tex/AllPackages.js', () => ({
  AllPackages: ['base']
}))

async function loadModule() {
  return import('./wechatMath')
}

describe('wechatMath lazy loading', () => {
  it('does not load MathJax on module import or empty input', async () => {
    const { renderMathToSvg } = await loadModule()
    await expect(renderMathToSvg('   ')).resolves.toBe('')
    expect(state.mathjaxAttempts).toBe(0)
    expect(state.conversions).toBe(0)
  })

  it('loads MathJax on the first conversion and recovers after a rejected chunk load', async () => {
    state.fail = true
    const { renderMathToSvg } = await loadModule()
    await expect(renderMathToSvg('x^2')).rejects.toThrow()
    expect(state.mathjaxAttempts).toBe(1)

    state.fail = false
    const html = await renderMathToSvg('x^2')
    expect(state.mathjaxAttempts).toBe(2)
    expect(state.conversions).toBe(1)
    expect(html).toContain('<svg')
    expect(html).toContain('max-width:100%;height:auto;')
    expect(html).toContain('data-source="x^2"')
  })

  it('caches repeated conversions', async () => {
    const { renderMathToSvg } = await loadModule()
    const first = await renderMathToSvg('x^2')
    const attempts = state.mathjaxAttempts
    const conversions = state.conversions
    const second = await renderMathToSvg('x^2')
    expect(second).toBe(first)
    expect(state.mathjaxAttempts).toBe(attempts)
    expect(state.conversions).toBe(conversions)
  })

  it('passes the display flag to the MathJax conversion', async () => {
    const { renderMathToSvg } = await loadModule()
    await renderMathToSvg('x', true)
    expect(state.lastDisplay).toBe(true)
  })

  it('builds an escaped fallback without loading MathJax', async () => {
    const { buildMathFallbackHtml } = await loadModule()
    const attempts = state.mathjaxAttempts
    expect(buildMathFallbackHtml(' <script>alert(1)</script> ')).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(state.mathjaxAttempts).toBe(attempts)
  })
})
