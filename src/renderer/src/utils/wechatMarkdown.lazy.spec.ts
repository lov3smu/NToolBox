// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  marked: 0,
  purifier: 0,
  failMarked: false
}))

vi.mock('marked', async (importOriginal) => {
  state.marked += 1
  if (state.failMarked) throw new Error('marked chunk failed')
  return await importOriginal()
})

vi.mock('dompurify', async (importOriginal) => {
  state.purifier += 1
  return await importOriginal()
})

async function loadModule() {
  return import('./wechatMarkdown')
}

describe('wechatMarkdown lazy runtime', () => {
  it('does not load marked or DOMPurify when the module is imported', async () => {
    await loadModule()
    expect(state.marked).toBe(0)
    expect(state.purifier).toBe(0)
  })

  it('recovers from a rejected chunk load and renders sanitized markdown with hooks', async () => {
    state.failMarked = true
    const { sanitizeWechatHtml } = await loadModule()
    await expect(sanitizeWechatHtml('<b>x</b>')).rejects.toThrow()
    expect(state.marked).toBe(1)

    state.failMarked = false
    const { renderWechatMarkdown } = await loadModule()
    const { html } = await renderWechatMarkdown(
      '[链接](https://example.com)\n\n<script>alert(1)</script>\n\n<input type="text" value="x">\n\n- [x] done'
    )
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('target="_blank"')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('type="text"')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('disabled')
    expect(state.marked).toBeGreaterThanOrEqual(2)
    expect(state.purifier).toBeGreaterThanOrEqual(1)
  })

  it('awaits inline markdown in footnotes', async () => {
    const { buildFootnotesHtml } = await loadModule()
    const html = await buildFootnotesHtml([{ id: 'note-1', index: 1, text: '[site](https://example.com)' }])
    expect(html).toContain('data-wx-footnotes="1"')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('target="_blank"')
  })
})
