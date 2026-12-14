import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { isTrustedSenderFrame } from './trust'

const originalRendererUrl = process.env.ELECTRON_RENDERER_URL

afterEach(() => {
  if (originalRendererUrl === undefined) delete process.env.ELECTRON_RENDERER_URL
  else process.env.ELECTRON_RENDERER_URL = originalRendererUrl
})

describe('isTrustedSenderFrame', () => {
  it('accepts the packaged renderer index.html file', () => {
    const url = pathToFileURL(path.join('/opt/app/resources', 'renderer', 'index.html')).toString()
    expect(isTrustedSenderFrame({ url })).toBe(true)
    expect(isTrustedSenderFrame({ url: `${url}?tab=chat` })).toBe(true)
  })

  it('rejects other packaged files and non-app protocols', () => {
    const other = pathToFileURL(path.join('/opt/app/resources', 'renderer', 'other.html')).toString()
    expect(isTrustedSenderFrame({ url: other })).toBe(false)
    expect(isTrustedSenderFrame({ url: 'about:srcdoc' })).toBe(false)
    expect(isTrustedSenderFrame({ url: 'https://evil.example/renderer/index.html' })).toBe(false)
    expect(isTrustedSenderFrame({ url: 'not a url' })).toBe(false)
    expect(isTrustedSenderFrame({})).toBe(false)
    expect(isTrustedSenderFrame(null)).toBe(false)
  })

  it('accepts only the configured dev server origin', () => {
    process.env.ELECTRON_RENDERER_URL = 'http://localhost:5173/'
    expect(isTrustedSenderFrame({ url: 'http://localhost:5173/#/chat' })).toBe(true)
    expect(isTrustedSenderFrame({ url: 'http://localhost:5174/' })).toBe(false)
    expect(isTrustedSenderFrame({ url: 'http://localhost:5173.evil.example/' })).toBe(false)
  })

  it('rejects web origins when no dev server is configured', () => {
    delete process.env.ELECTRON_RENDERER_URL
    expect(isTrustedSenderFrame({ url: 'http://localhost:5173/' })).toBe(false)
  })
})
