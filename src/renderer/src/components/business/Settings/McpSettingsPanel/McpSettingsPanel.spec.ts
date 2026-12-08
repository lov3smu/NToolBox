// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import McpSettingsPanel from './McpSettingsPanel.vue'

vi.mock('@/ipc', () => ({
  getConfig: vi.fn(async () => ({ extensions: { mcp_servers: [] } })),
  mcpStatus: vi.fn(async () => []),
  mcpReload: vi.fn(async () => true),
  mcpTest: vi.fn(async () => ({ success: true })),
  patchConfig: vi.fn(async () => true)
}))

describe('McpSettingsPanel', () => {
  it('renders the MCP connector settings section', async () => {
    const wrapper = mount(McpSettingsPanel)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.text()).toContain('MCP')
  })
})
