// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import SettingModelPicker from './SettingModelPicker.vue'

describe('SettingModelPicker', () => {
  it('opens options and emits the selected value', async () => {
    const wrapper = mount(SettingModelPicker, {
      props: { modelValue: '', options: [{ value: 'a', label: 'A' }] },
      attachTo: document.body
    })
    await wrapper.find('.setting-combo-toggle').trigger('click')
    const option = document.body.querySelector('[role="option"]')
    option?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['a'])
    wrapper.unmount()
  })

  it('flips above using the clamped panel height on first open', async () => {
    const original = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.classList?.contains('setting-combo')) {
        return {
          left: 800,
          top: 600,
          right: 980,
          bottom: 632,
          width: 180,
          height: 32,
          x: 800,
          y: 600,
          toJSON: () => ({})
        }
      }
      if (this.getAttribute?.('role') === 'listbox') {
        return { left: 800, top: 0, right: 980, bottom: 600, width: 180, height: 600, x: 800, y: 0, toJSON: () => ({}) }
      }
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    const wrapper = mount(SettingModelPicker, {
      props: { modelValue: '', options: [{ value: 'a', label: 'A' }] },
      attachTo: document.body
    })
    await wrapper.find('.setting-combo-toggle').trigger('click')
    await nextTick()
    await nextTick()
    const style = document.body.querySelector('[role="listbox"]')?.getAttribute('style')
    expect(style).toContain('top: 294px')
    expect(style).toContain('max-height: 300px')
    expect(style).not.toContain('visibility')
    Element.prototype.getBoundingClientRect = original
    wrapper.unmount()
    document.body.innerHTML = ''
  })
})
