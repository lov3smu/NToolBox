// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const copyToClipboard = vi.fn(async () => true)
const skillsExecute = vi.fn(async () => ({ success: true, content: 'skill result' }))
const pluginsRunAction = vi.fn(async () => ({ success: true, outputPreview: 'HELLO' }))

vi.mock('@/ipc', async (importOriginal) => ({
  ...(await importOriginal()),
  skillsExecute,
  pluginsRunAction
}))
vi.mock('@/utils/clipboard', () => ({ copyToClipboard }))
vi.mock('@/composables', async (importOriginal) => ({
  ...(await importOriginal()),
  useToast: () => ({ showSuccess: vi.fn(), showError: vi.fn() })
}))

const { default: PluginModuleUi } = await import('./PluginModuleUi.vue')

const inputNode = {
  type: 'input',
  id: 'note',
  label: '内容',
  inputType: 'textarea',
  placeholder: '输入内容',
  defaultValue: '',
  required: true
}

describe('PluginModuleUi', () => {
  it('runs copy actions with input interpolation', async () => {
    copyToClipboard.mockClear()
    const wrapper = mount(PluginModuleUi, {
      props: {
        nodes: [
          inputNode,
          {
            type: 'button',
            label: '复制',
            variant: 'primary',
            action: { type: 'copy', text: 'prefix {{note}}' }
          }
        ]
      }
    })
    await wrapper.find('textarea').setValue('hello')
    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(copyToClipboard).toHaveBeenCalledWith('prefix hello')
    expect(wrapper.text()).toContain('已复制到剪贴板')
  })

  it('runs plugin skill actions only when the skill belongs to the plugin', async () => {
    skillsExecute.mockClear()
    const nodes = [
      inputNode,
      {
        type: 'button',
        label: '执行',
        variant: 'primary',
        action: { type: 'skill', skill: 'demo-skill', action: 'run', params: { query: '{{note}}' } }
      }
    ]
    const wrapper = mount(PluginModuleUi, { props: { nodes, allowedSkills: ['demo-skill'] } })
    await wrapper.find('textarea').setValue('hello')
    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(skillsExecute).toHaveBeenCalledWith('demo-skill', { query: 'hello', action: 'run' })
    expect(wrapper.text()).toContain('skill result')

    skillsExecute.mockClear()
    const blocked = mount(PluginModuleUi, { props: { nodes, allowedSkills: ['other-skill'] } })
    await blocked.find('textarea').setValue('hello')
    await blocked.find('button').trigger('click')
    await nextTick()
    expect(skillsExecute).not.toHaveBeenCalled()
    expect(blocked.text()).toContain('该动作引用的技能不属于当前插件')
  })

  it('validates fields and runs declared sandbox actions with form text', async () => {
    pluginsRunAction.mockClear()
    const nodes = [
      {
        type: 'input',
        id: 'note',
        label: '内容',
        inputType: 'text',
        defaultValue: '',
        required: true,
        minLength: 2
      },
      { type: 'divider' },
      {
        type: 'button',
        label: '转大写',
        variant: 'ghost',
        action: { type: 'sandbox', actionId: 'upper', text: '{{note}}' }
      }
    ]
    const wrapper = mount(PluginModuleUi, {
      props: { nodes, pluginName: 'demo-plugin', allowedSandboxActions: ['upper'] }
    })
    await wrapper.find('button').trigger('click')
    expect(pluginsRunAction).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('内容为必填项')

    await wrapper.find('input[type="text"]').setValue('a')
    await wrapper.find('button').trigger('click')
    expect(pluginsRunAction).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('内容至少需要 2 个字符')

    await wrapper.find('input[type="text"]').setValue('hello')
    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(pluginsRunAction).toHaveBeenCalledWith('demo-plugin', 'upper', { text: 'hello' })
    expect(wrapper.text()).toContain('HELLO')
  })

  it('renders nested sections and markdown results', async () => {
    skillsExecute.mockResolvedValueOnce({ success: true, content: '**bold result**' })
    const nodes = [
      {
        type: 'section',
        title: '分组',
        nodes: [
          { type: 'input', id: 'note', label: '内容', inputType: 'text', defaultValue: 'hello' },
          {
            type: 'button',
            label: '运行',
            resultFormat: 'markdown',
            action: { type: 'skill', skill: 'demo-skill' }
          }
        ]
      }
    ]
    const wrapper = mount(PluginModuleUi, {
      props: { nodes, pluginName: 'demo-plugin', allowedSkills: ['demo-skill'] }
    })
    expect(wrapper.text()).toContain('分组')
    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(wrapper.find('.plugin-ui-result-markdown strong').exists()).toBe(true)
    expect(wrapper.text()).toContain('bold result')
  })

  it('validates safe input formats, renders columns and resets the form', async () => {
    copyToClipboard.mockClear()
    const nodes = [
      {
        type: 'columns',
        columns: [
          [{ type: 'input', id: 'email', label: '邮箱', inputType: 'text', format: 'email', defaultValue: 'bad' }],
          [{ type: 'input', id: 'count', label: '数量', inputType: 'number', format: 'integer', defaultValue: '3' }]
        ]
      },
      { type: 'button', label: '复制', action: { type: 'copy', text: '{{email}}' } },
      { type: 'button', label: '重置', variant: 'ghost', action: { type: 'reset' } }
    ]
    const wrapper = mount(PluginModuleUi, { props: { nodes } })
    expect(wrapper.find('.plugin-ui-columns').exists()).toBe(true)
    expect(wrapper.text()).toContain('邮箱')

    const buttons = wrapper.findAll('button')
    const copyButton = buttons.find((button) => button.text() === '复制')
    const resetButton = buttons.find((button) => button.text() === '重置')
    await copyButton.trigger('click')
    expect(copyToClipboard).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('邮箱不是有效的邮箱地址')

    await wrapper.find('input[type="text"]').setValue('a@b.com')
    await copyButton.trigger('click')
    await nextTick()
    expect(copyToClipboard).toHaveBeenCalledWith('a@b.com')

    await wrapper.find('input[type="text"]').setValue('changed@example.com')
    await resetButton.trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('表单已重置')
    expect((wrapper.find('input[type="text"]').element as HTMLInputElement).value).toBe('bad')
  })

  it('hides conditional nodes and skips validation for hidden fields', async () => {
    copyToClipboard.mockClear()
    const nodes = [
      { type: 'input', id: 'mode', label: '模式', inputType: 'text', defaultValue: 'basic' },
      {
        type: 'input',
        id: 'advanced',
        label: '高级内容',
        inputType: 'text',
        required: true,
        when: { input: 'mode', op: 'equals', value: 'advanced' }
      },
      { type: 'button', label: '运行', action: { type: 'copy', text: 'ok' } }
    ]
    const wrapper = mount(PluginModuleUi, { props: { nodes } })
    expect(wrapper.text()).not.toContain('高级内容')
    await wrapper.find('button').trigger('click')
    expect(copyToClipboard).toHaveBeenCalledWith('ok')

    copyToClipboard.mockClear()
    await wrapper.find('input[type="text"]').setValue('advanced')
    await nextTick()
    expect(wrapper.text()).toContain('高级内容')
    await wrapper.find('button').trigger('click')
    expect(copyToClipboard).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('高级内容为必填项')
  })

  it('supports all/any condition groups and conditional button disabling', async () => {
    const nodes = [
      { type: 'input', id: 'mode', label: '模式', inputType: 'text', defaultValue: '' },
      {
        type: 'text',
        text: '组合显示',
        when: {
          all: [
            { input: 'mode', op: 'notEmpty' },
            {
              any: [
                { input: 'mode', op: 'contains', value: 'x' },
                { input: 'mode', op: 'equals', value: 'y' }
              ]
            }
          ]
        }
      },
      {
        type: 'button',
        label: '执行',
        disabledWhen: { input: 'mode', op: 'isEmpty' },
        action: { type: 'copy', text: 'ok' }
      }
    ]
    const wrapper = mount(PluginModuleUi, { props: { nodes } })
    expect(wrapper.text()).not.toContain('组合显示')
    expect((wrapper.find('button').element as HTMLButtonElement).disabled).toBe(true)

    await wrapper.find('input[type="text"]').setValue('x')
    await nextTick()
    expect(wrapper.text()).toContain('组合显示')
    expect((wrapper.find('button').element as HTMLButtonElement).disabled).toBe(false)
  })

  it('validates the current step before moving forward', async () => {
    const nodes = [
      {
        type: 'steps',
        title: '补充信息',
        steps: [
          {
            title: '第一步',
            nodes: [
              {
                type: 'input',
                id: 'first',
                label: '内容',
                inputType: 'text',
                defaultValue: '',
                required: true
              }
            ]
          },
          { title: '第二步', nodes: [{ type: 'text', text: '完成步骤' }] }
        ]
      }
    ]
    const wrapper = mount(PluginModuleUi, { props: { nodes } })
    expect(wrapper.text()).toContain('步骤 1 / 2')
    const nextButton = wrapper.findAll('button').find((button) => button.text() === '下一步')
    await nextButton.trigger('click')
    expect(wrapper.text()).toContain('内容为必填项')
    expect(wrapper.text()).not.toContain('完成步骤')

    await wrapper.find('input[type="text"]').setValue('ok')
    await nextButton.trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('步骤 2 / 2')
    expect(wrapper.text()).toContain('完成步骤')
  })

  it('renders sanitized static HTML in a sandboxed iframe', () => {
    const nodes = [
      {
        type: 'html',
        title: '自定义卡片',
        height: 120,
        html: '<div class="card" onclick="alert(1)"><script>alert(2)</script><a href="https://example.com">link</a>hello</div>'
      }
    ]
    const wrapper = mount(PluginModuleUi, { props: { nodes } })
    const iframe = wrapper.find('iframe')
    expect(iframe.exists()).toBe(true)
    expect(iframe.attributes('sandbox')).toBe('')
    expect(iframe.attributes('inert')).toBeDefined()
    expect(iframe.attributes('title')).toBe('自定义卡片')
    const srcdoc = iframe.attributes('srcdoc') || ''
    expect(srcdoc).toContain('Content-Security-Policy')
    expect(srcdoc).not.toContain('<script')
    expect(srcdoc).not.toContain('onclick')
    expect(srcdoc).not.toContain('href=')
    expect(srcdoc).toContain('hello')
  })
})
