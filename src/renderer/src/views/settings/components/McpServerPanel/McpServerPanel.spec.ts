// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import McpServerPanel from './McpServerPanel.vue'

vi.mock('@/ipc', () => ({
  getConfig: vi.fn(async () => ({ extensions: { mcp_servers: [] } })),
  mcpServerStatus: vi.fn(async () => ({ running: false })),
  patchConfig: vi.fn(async () => true),
  skillsList: vi.fn(async () => [{ name: 'toolbox', description: '工具箱', enabled: true }])
}))

describe('McpServerPanel', () => {
  it('renders the MCP server settings section', async () => {
    const wrapper = mount(McpServerPanel)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.text()).toContain('MCP')
    expect(wrapper.text()).toContain('允许破坏性操作')
  })
})
