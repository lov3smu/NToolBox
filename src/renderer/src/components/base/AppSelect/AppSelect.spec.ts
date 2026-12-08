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
