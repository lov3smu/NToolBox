// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clampViewportDirective } from './clampViewport'

describe('clampViewportDirective', () => {
  let rafSpy
  let cafSpy
  let elements: HTMLElement[] = []

  beforeEach(() => {
    rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 7 as any)
    cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  })

  afterEach(() => {
    for (const el of elements) el.remove()
    elements = []
    vi.restoreAllMocks()
  })

  function createElement() {
    const el = document.createElement('div')
    el.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as any
    document.body.appendChild(el)
    elements.push(el)
    return el
  }

  it('cancels pending animation frames and clears listeners on update and unmount', () => {
    const el = createElement()
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')
    const removeListenerSpy = vi.spyOn(window, 'removeEventListener')

    clampViewportDirective.mounted(el, { value: 12 })
    expect(el.__clampHandler).toBeTypeOf('function')
    expect(rafSpy).toHaveBeenCalledTimes(1)

    clampViewportDirective.updated(el)
    expect(cafSpy).toHaveBeenCalledWith(7)
    expect(rafSpy).toHaveBeenCalledTimes(2)

    clampViewportDirective.unmounted(el)
    expect(cafSpy).toHaveBeenCalledWith(7)
    expect(clearTimeoutSpy).toHaveBeenCalled()
    expect(removeListenerSpy).toHaveBeenCalledWith('resize', el.__clampHandler)
  })
})
