// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ImagePreviewDialog from './ImagePreviewDialog.vue'
import { closeImagePreview, previewImage } from '@/composables'

vi.mock('@/ipc', () => ({ imageDownload: vi.fn(async () => ({ success: true })) }))

describe('ImagePreviewDialog', () => {
  it('renders the global preview state and closes it', async () => {
    previewImage('data:image/png;base64,AA==', 'demo.png')
    const wrapper = mount(ImagePreviewDialog, { attachTo: document.body })
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy()
    expect(document.body.textContent).toContain('demo.png')
    closeImagePreview()
    await wrapper.vm.$nextTick()
    expect(document.body.querySelector('[role="dialog"]')).toBeFalsy()
    wrapper.unmount()
  })
})
