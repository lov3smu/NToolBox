// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MarkdownEditor from './MarkdownEditor.vue'

describe('MarkdownEditor', () => {
  it('mounts the CodeMirror host', () => {
    const wrapper = mount(MarkdownEditor, { props: { modelValue: '# hello' } })
    expect(wrapper.find('.markdown-editor-host').exists()).toBe(true)
  })
})
