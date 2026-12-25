// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PluginPanelDialog from './PluginPanelDialog.vue'

describe('PluginPanelDialog', () => {
  it('renders markdown panel content and emits close', () => {
    const wrapper = mount(PluginPanelDialog, {
      props: {
        visible: true,
        pluginName: 'readonly-panel-example',
        panel: {
          id: 'guide',
          title: '团队规范',
          description: '只读说明',
          content: '# 发布规范\n\n- 先跑测试'
        }
      },
      attachTo: document.body
    })

    expect(document.body.textContent).toContain('团队规范')
    expect(document.body.textContent).toContain('发布规范')
    expect(document.body.textContent).toContain('先跑测试')
    const close = document.body.querySelector('button[aria-label="关闭"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
