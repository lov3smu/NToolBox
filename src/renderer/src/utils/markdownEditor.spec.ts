// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  marked: 0,
  dompurify: 0,
  highlight: 0,
  failMarked: false,
  failHighlight: false
}))

vi.mock('marked', async (importOriginal) => {
  state.marked += 1
  if (state.failMarked) throw new Error('marked chunk failed')
  return await importOriginal()
})

vi.mock('dompurify', async (importOriginal) => {
  state.dompurify += 1
  return await importOriginal()
})

vi.mock('highlight.js/lib/common', async (importOriginal) => {
  state.highlight += 1
  if (state.failHighlight) throw new Error('highlight chunk failed')
  return await importOriginal()
})

async function loadModule() {
  return import('./markdownEditor')
}

describe('markdownEditor lazy loading', () => {
  it('does not load markdown dependencies when the module is imported', async () => {
    await loadModule()
    expect(state.marked).toBe(0)
    expect(state.dompurify).toBe(0)
    expect(state.highlight).toBe(0)
  })

  it('loads marked and DOMPurify on first render and recovers from a rejected chunk load', async () => {
    state.failMarked = true
    const { renderMarkdownPreview } = await loadModule()
    await expect(renderMarkdownPreview('# title')).rejects.toThrow()
    expect(state.marked).toBe(1)

    state.failMarked = false
    const html = await renderMarkdownPreview('# title')
    expect(html).toContain('<h1>title</h1>')
    expect(state.marked).toBe(2)
    expect(state.dompurify).toBeGreaterThanOrEqual(1)
    expect(state.highlight).toBe(0)
  })

  it('sanitizes unsafe html and preserves link and checkbox hooks', async () => {
    const { renderMarkdownPreview } = await loadModule()
    const html = await renderMarkdownPreview(
      [
        '[链接](https://example.com/a?b=1&c=2)',
        '',
        '- [x] done',
        '',
        '<script>window.electronAPI</script>',
        '',
        '<input type="text" value="x">',
        '',
        '<input type="checkbox" checked>',
        '',
        '<p style="color:red">styled</p>'
      ].join('\n')
    )
    expect(html).toContain('href="https://example.com/a?b=1&amp;c=2"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('disabled')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('type="text"')
    expect(html).not.toContain('style=')
  })
})

describe('decorateMarkdownPreview', () => {
  it('adds unique heading ids without loading highlight when there is no code block', async () => {
    const { decorateMarkdownPreview } = await loadModule()
    const root = document.createElement('div')
    root.innerHTML = '<h2>Hello World</h2><h2>Hello World</h2>'

    await decorateMarkdownPreview(root)
    const headings = root.querySelectorAll('h2')
    expect(headings[0].id).toBe('hello-world')
    expect(headings[1].id).toBe('hello-world-2')
    expect(state.highlight).toBe(0)
  })

  it('loads highlight for the first code block, preserves output and recovers from a rejected chunk load', async () => {
    state.failHighlight = true
    const { decorateMarkdownPreview } = await loadModule()
    const root = document.createElement('div')
    root.innerHTML = '<pre><code class="language-js">const value = 1</code></pre>'

    await expect(decorateMarkdownPreview(root)).rejects.toThrow()
    expect(state.highlight).toBe(1)

    state.failHighlight = false
    await decorateMarkdownPreview(root)
    const code = root.querySelector('code')
    expect(state.highlight).toBe(2)
    expect(code.dataset.highlighted).toBe('yes')
    expect(code.className).toContain('hljs')
    expect(code.innerHTML).toContain('hljs-keyword')
  })
})
