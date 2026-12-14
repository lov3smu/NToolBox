import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  highlight: 0,
  fail: false
}))

vi.mock('highlight.js/lib/common', async (importOriginal) => {
  state.highlight += 1
  if (state.fail) throw new Error('highlight chunk failed')
  return await importOriginal()
})

async function loadModule() {
  return import('./yamlEditorUtils')
}

describe('yamlEditorUtils lazy highlight', () => {
  it('does not load highlight.js on import or for empty code', async () => {
    const { highlight } = await loadModule()
    await expect(highlight('', 'yaml')).resolves.toBe('')
    expect(state.highlight).toBe(0)
  })

  it('loads highlight.js on first use and recovers after a rejected chunk load', async () => {
    state.fail = true
    const { highlight } = await loadModule()
    await expect(highlight('server:\n  port: 8080', 'yaml')).rejects.toThrow()
    expect(state.highlight).toBe(1)

    state.fail = false
    const html = await highlight('server:\n  port: 8080', 'yaml')
    expect(state.highlight).toBe(2)
    expect(html).toContain('hljs-')
    expect(html.endsWith('\n')).toBe(true)
  })

  it('supports json highlighting and keeps unknown languages non-fatal', async () => {
    const { highlight } = await loadModule()
    await expect(highlight('{"a":1}', 'json')).resolves.toContain('hljs-')
    const loaded = state.highlight
    await expect(highlight('content', 'unknown-language')).resolves.toBe('')
    await expect(highlight('port: 1', 'yaml')).resolves.toContain('hljs-')
    expect(state.highlight).toBe(loaded)
  })

  it('keeps tree rendering escaped and unchanged', async () => {
    const { renderTree } = await loadModule()
    const html = renderTree({ name: '<script>' })
    expect(html).toContain('tree-key')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
  })
})
