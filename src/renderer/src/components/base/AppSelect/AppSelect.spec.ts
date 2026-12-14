// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import AppSelect from '@/components/base/AppSelect/AppSelect.vue'

const OPTIONS = [
  { value: 'alpha', label: 'Alpha' },
  { value: 'beta', label: 'Beta', description: '第二个选项' },
  { value: 'gamma', label: 'Gamma', disabled: true }
]

let wrapper = null

beforeAll(() => {
  globalThis.Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function mountSelect(props = {}) {
  return mount(AppSelect, {
    props: { modelValue: 'alpha', options: OPTIONS, ...props },
    attachTo: document.body
  })
}

function panel() {
  return document.querySelector('[role="listbox"]')
}

function panelOptions() {
  return [...document.querySelectorAll('[role="listbox"] [role="option"]')]
}

function trigger() {
  return wrapper.find('[aria-haspopup="listbox"]')
}

describe('AppSelect', () => {
  it('opens the teleported panel and marks the selected option', async () => {
    wrapper = mountSelect()
    expect(panel()).toBeNull()

    await trigger().trigger('click')
    await nextTick()

    const options = panelOptions()
    expect(options).toHaveLength(3)
    expect(options[0].getAttribute('aria-selected')).toBe('true')
    expect(trigger().attributes('aria-expanded')).toBe('true')
  })

  it('exposes invalid state on the trigger', () => {
    wrapper = mountSelect({ invalid: true })
    expect(trigger().attributes('aria-invalid')).toBe('true')

    wrapper.unmount()
    wrapper = mountSelect()
    expect(trigger().attributes('aria-invalid')).toBeUndefined()
  })

  it('positions the panel from the trigger on first open', async () => {
    const original = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.classList?.contains('app-select')) {
        return {
          left: 200,
          top: 100,
          right: 360,
          bottom: 132,
          width: 160,
          height: 32,
          x: 200,
          y: 100,
          toJSON: () => ({})
        }
      }
      if (this.getAttribute?.('role') === 'listbox') {
        return { left: 200, top: 0, right: 360, bottom: 200, width: 160, height: 200, x: 200, y: 0, toJSON: () => ({}) }
      }
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    wrapper = mountSelect()
    await trigger().trigger('click')
    await nextTick()
    expect(panel()?.getAttribute('style')).toContain('top: 138px')
    expect(panel()?.getAttribute('style')).toContain('left: 200px')
    Element.prototype.getBoundingClientRect = original
  })

  it('uses the clamped height when flipping above a trigger near the viewport bottom', async () => {
    const original = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.classList?.contains('app-select')) {
        return {
          left: 200,
          top: 600,
          right: 360,
          bottom: 632,
          width: 160,
          height: 32,
          x: 200,
          y: 600,
          toJSON: () => ({})
        }
      }
      if (this.getAttribute?.('role') === 'listbox') {
        return { left: 200, top: 0, right: 360, bottom: 600, width: 160, height: 600, x: 200, y: 0, toJSON: () => ({}) }
      }
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    wrapper = mountSelect()
    await trigger().trigger('click')
    await nextTick()
    expect(panel()?.getAttribute('style')).toContain('top: 294px')
    expect(panel()?.getAttribute('style')).toContain('max-height: 300px')
    Element.prototype.getBoundingClientRect = original
  })

  it('flips above using the panel height measured at the final width', async () => {
    const original = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.classList?.contains('app-select')) {
        return {
          left: 200,
          top: 600,
          right: 360,
          bottom: 632,
          width: 160,
          height: 32,
          x: 200,
          y: 600,
          toJSON: () => ({})
        }
      }
      if (this.getAttribute?.('role') === 'listbox') {
        const height = this.style.width === '160px' ? 300 : 180
        return { left: 200, top: 0, right: 360, bottom: height, width: 160, height, x: 200, y: 0, toJSON: () => ({}) }
      }
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    wrapper = mountSelect()
    await trigger().trigger('click')
    await nextTick()
    const style = panel()?.getAttribute('style')
    expect(style).toContain('top: 294px')
    expect(style).toContain('max-height: 300px')
    expect(style).not.toContain('visibility')
    Element.prototype.getBoundingClientRect = original
  })

  it('repositions when the trigger moves after opening', async () => {
    let triggerTop = 100
    const original = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.classList?.contains('app-select')) {
        return {
          left: 200,
          top: triggerTop,
          right: 360,
          bottom: triggerTop + 32,
          width: 160,
          height: 32,
          x: 200,
          y: triggerTop,
          toJSON: () => ({})
        }
      }
      if (this.getAttribute?.('role') === 'listbox') {
        return { left: 200, top: 0, right: 360, bottom: 120, width: 160, height: 120, x: 200, y: 0, toJSON: () => ({}) }
      }
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    const frames = []
    vi.stubGlobal('requestAnimationFrame', (callback) => {
      frames.push(callback)
      return frames.length
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})

    wrapper = mountSelect()
    await trigger().trigger('click')
    await nextTick()
    expect(panel()?.getAttribute('style')).toContain('top: 138px')

    triggerTop = 150
    frames.shift()?.()
    await nextTick()
    expect(panel()?.getAttribute('style')).toContain('top: 188px')

    Element.prototype.getBoundingClientRect = original
    vi.unstubAllGlobals()
  })

  it('emits update:modelValue and change when picking an enabled option', async () => {
    wrapper = mountSelect()
    await trigger().trigger('click')
    await nextTick()

    panelOptions()[1].click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['beta'])
    expect(wrapper.emitted('change')[0]).toEqual(['beta'])
    expect(panel()).toBeNull()
  })

  it('ignores disabled options', async () => {
    wrapper = mountSelect()
    await trigger().trigger('click')
    await nextTick()

    panelOptions()[2].click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('does not open while disabled', async () => {
    wrapper = mountSelect({ disabled: true })
    await trigger().trigger('click')
    expect(panel()).toBeNull()
  })

  it('supports keyboard open, navigation and escape', async () => {
    wrapper = mountSelect({ modelValue: 'alpha' })
    const triggerEl = trigger()

    await triggerEl.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(panel()).not.toBeNull()

    await triggerEl.trigger('keydown', { key: 'ArrowDown' })
    await triggerEl.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['beta'])

    await triggerEl.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(panel()).not.toBeNull()
    await triggerEl.trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(panel()).toBeNull()
  })

  it('closes when the window is scrolled away from the trigger', async () => {
    wrapper = mountSelect()
    await trigger().trigger('click')
    await nextTick()
    expect(panel()).not.toBeNull()

    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(panel()).toBeNull()
  })
})
