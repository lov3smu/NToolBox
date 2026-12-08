// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import Toast from './Toast.vue'

describe('Toast', () => {
  it('renders message and type', () => {
    mount(Toast, { props: { visible: true, message: 'saved', type: 'success', size: 'sm' }, attachTo: document.body })
    expect(document.body.textContent).toContain('saved')
    expect(document.body.textContent).toContain('✓')
  })
})
