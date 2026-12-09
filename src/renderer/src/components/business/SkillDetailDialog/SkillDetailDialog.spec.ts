// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SkillDetailDialog from './SkillDetailDialog.vue'

describe('SkillDetailDialog', () => {
  it('renders skill metadata and emits close', async () => {
    const wrapper = mount(SkillDetailDialog, {
      props: { visible: true, skill: { name: 'demo', description: 'Demo skill', category: 'dev', version: '1.0.0' } },
      attachTo: document.body
    })
    expect(document.body.textContent).toContain('demo')
    expect(document.body.textContent).toContain('Demo skill')
    const close = document.body.querySelector('button[title="关闭"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
