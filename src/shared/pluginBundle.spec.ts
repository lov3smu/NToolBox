import { describe, expect, it } from 'vitest'
import {
  normalizePluginCommand,
  normalizePluginManifest,
  normalizePluginModule,
  normalizePluginPanel,
  normalizePluginProvider,
  normalizePluginUi,
  normalizePluginTemplate
} from './pluginBundle'

describe('插件包 manifest', () => {
  it('规范化技能与连接器', () => {
    const { manifest } = normalizePluginManifest({
      name: 'office-pack',
      version: '1.2.0',
      description: ' 办公插件 ',
      author: 'tester',
      skills: ['skills/excel', './skills/doc', 'skills/excel'],
      connectors: [
        {
          name: 'Notion',
          command: 'npx',
          args: ['-y', '@notionhq/notion-mcp-server'],
          env: { NOTION_TOKEN: 'x' }
        }
      ]
    })

    expect(manifest).toEqual({
      name: 'office-pack',
      version: '1.2.0',
      apiVersion: 4,
      description: '办公插件',
      author: 'tester',
      permissions: ['skills', 'connectors'],
      skills: ['skills/excel', 'skills/doc'],
      connectors: [
        {
          name: 'notion',
          type: 'stdio',
          command: 'npx',
          args: ['-y', '@notionhq/notion-mcp-server'],
          env: { NOTION_TOKEN: 'x' },
          enabled: true
        }
      ],
      commands: [],
      templates: [],
      sandbox: { actions: [], permissions: [] },
      panels: [],
      modules: [],
      providers: []
    })
  })

  it('拒绝非法名称、路径与重复连接器', () => {
    expect(normalizePluginManifest({ name: 'Bad Name', skills: ['a'] }).error).toContain('name')
    expect(normalizePluginManifest({ name: 'pack', skills: ['../escape'] }).error).toContain('路径无效')
    expect(normalizePluginManifest({ name: 'pack', skills: ['/abs'] }).error).toContain('路径无效')
    expect(
      normalizePluginManifest({
        name: 'pack',
        connectors: [
          { name: 'same', command: 'node' },
          { name: 'same', command: 'node' }
        ]
      }).error
    ).toContain('重复')
  })

  it('要求至少包含一个组件', () => {
    expect(normalizePluginManifest({ name: 'empty-pack', skills: [], connectors: [] }).error).toContain('至少')
    expect(normalizePluginManifest(null).error).toContain('格式无效')
  })

  it('接受沙箱动作并派生权限', () => {
    const { manifest } = normalizePluginManifest({
      name: 'sandbox-pack',
      sandbox: {
        actions: [{ id: 'fmt', title: '格式化', op: 'toolbox', params: { action: 'codec', mode: 'json' } }]
      }
    })
    expect(manifest.sandbox.actions[0]).toMatchObject({
      input: 'clipboard',
      output: 'clipboard',
      permissions: ['toolbox', 'clipboard.read', 'clipboard.write']
    })
    expect(manifest.sandbox.permissions).toEqual(['toolbox', 'clipboard.read', 'clipboard.write'])
    expect(
      normalizePluginManifest({
        name: 'bad-pack',
        sandbox: { actions: [{ id: 'x', title: 'x', op: 'http', params: { url: 'http://127.0.0.1/status' } }] }
      }).error
    ).toContain('沙箱动作')
  })

  it('接受仅含命令与模板的插件', () => {
    const { manifest } = normalizePluginManifest({
      name: 'snippets-pack',
      commands: [{ id: 'open-yaml', title: '打开 YAML', action: 'navigate', target: '/yaml-editor' }],
      templates: [{ id: 'note', name: '会议纪要', content: '# 会议纪要\n', category: 'docs' }]
    })
    expect(manifest.commands).toEqual([
      { id: 'open-yaml', title: '打开 YAML', subtitle: '', keywords: '', action: 'navigate', target: '/yaml-editor' }
    ])
    expect(manifest.templates).toEqual([
      {
        id: 'note',
        name: '会议纪要',
        description: '',
        category: 'docs',
        targetPath: null,
        tags: [],
        content: '# 会议纪要\n'
      }
    ])
  })

  it('规范化命令的三种动作', () => {
    expect(
      normalizePluginCommand({ id: 'to-settings', title: '网络设置', action: 'settings', target: 'network' })
    ).toMatchObject({ action: 'settings', target: 'network' })
    expect(
      normalizePluginCommand({
        id: 'to-md',
        title: '发送到文档',
        action: 'send',
        target: '/markdown-editor',
        text: '  # 标题  '
      })
    ).toMatchObject({ action: 'send', target: '/markdown-editor', text: '  # 标题  ' })
    expect(normalizePluginCommand({ id: 'bad', title: 'x', action: 'exec', target: '/chat' })).toBeNull()
    expect(normalizePluginCommand({ id: 'bad', title: 'x', action: 'navigate', target: '/not-a-tool' })).toBeNull()
    expect(normalizePluginCommand({ id: 'bad', title: 'x', action: 'settings', target: 'nope' })).toBeNull()
    expect(
      normalizePluginCommand({ id: 'bad', title: 'x', action: 'send', target: '/image-viewer', text: 'x' })
    ).toBeNull()
    expect(normalizePluginCommand({ id: 'bad', title: 'x', action: 'send', target: '/markdown-editor' })).toBeNull()
    expect(normalizePluginCommand({ id: 'Bad Id', title: 'x', action: 'navigate', target: '/chat' })).toBeNull()
  })

  it('规范化模板并拒绝未知分类与目标', () => {
    expect(
      normalizePluginTemplate({
        id: 'note',
        name: '会议纪要',
        category: 'data',
        targetPath: '/json-parser',
        tags: ['例会', ''],
        content: '{}'
      })
    ).toEqual({
      id: 'note',
      name: '会议纪要',
      description: '',
      category: 'data',
      targetPath: '/json-parser',
      tags: ['例会'],
      content: '{}'
    })
    expect(normalizePluginTemplate({ id: 'note', name: 'x', category: 'nope', content: 'y' })).toBeNull()
    expect(normalizePluginTemplate({ id: 'note', name: 'x', targetPath: '/image-viewer', content: 'y' })).toBeNull()
    expect(normalizePluginTemplate({ id: 'note', name: 'x', content: '   ' })).toBeNull()
    expect(normalizePluginTemplate({ id: 'note', content: 'x' })).toBeNull()
  })

  it('拒绝重复命令或模板 ID', () => {
    expect(
      normalizePluginManifest({
        name: 'dupe-pack',
        commands: [
          { id: 'same', title: 'A', action: 'navigate', target: '/chat' },
          { id: 'same', title: 'B', action: 'navigate', target: '/chat' }
        ]
      }).error
    ).toContain('命令 ID 重复')
    expect(
      normalizePluginManifest({
        name: 'dupe-pack',
        templates: [
          { id: 'same', name: 'A', content: 'a' },
          { id: 'same', name: 'B', content: 'b' }
        ]
      }).error
    ).toContain('模板 ID 重复')
  })

  it('默认插件 API 版本并按内容派生权限', () => {
    const { manifest } = normalizePluginManifest({
      name: 'legacy-pack',
      commands: [{ id: 'open', title: '打开', action: 'navigate', target: '/json-parser' }],
      templates: [{ id: 'note', name: '备注', content: 'x' }]
    })
    expect(manifest.apiVersion).toBe(4)
    expect(manifest.permissions).toEqual(['commands', 'templates'])
  })

  it('校验 apiVersion 与显式 permissions', () => {
    const base = {
      name: 'perm-pack',
      commands: [{ id: 'open', title: '打开', action: 'navigate', target: '/json-parser' }]
    }
    const declared = normalizePluginManifest({ ...base, apiVersion: '1', permissions: ['commands'] })
    expect(declared.manifest.apiVersion).toBe(1)
    expect(declared.manifest.permissions).toEqual(['commands'])
    expect(normalizePluginManifest({ ...base, permissions: [] }).error).toContain('permissions')
    expect(normalizePluginManifest({ ...base, permissions: ['commands', 'root'] }).error).toContain('未知的插件权限')
    expect(normalizePluginManifest({ ...base, permissions: 'commands' }).error).toContain('必须是数组')
    expect(normalizePluginManifest({ ...base, apiVersion: 5 }).error).toContain('仅支持')
    expect(normalizePluginManifest({ ...base, apiVersion: 'v1' }).error).toContain('apiVersion')
    expect(normalizePluginManifest({ ...base, apiVersion: 0 }).error).toContain('apiVersion')
  })

  it('接受只读面板声明并派生 panels 权限', () => {
    const { manifest } = normalizePluginManifest({
      name: 'panel-pack',
      apiVersion: 2,
      panels: [
        {
          id: 'team-guide',
          title: '团队规范',
          description: '只读说明',
          content: '# 发布规范\n\n- 先跑测试'
        }
      ]
    })
    expect(manifest.panels).toEqual([
      {
        id: 'team-guide',
        title: '团队规范',
        description: '只读说明',
        format: 'markdown',
        content: '# 发布规范\n\n- 先跑测试'
      }
    ])
    expect(manifest.permissions).toEqual(['panels'])
    expect(normalizePluginManifest({ name: 'panel-v1', apiVersion: 1, panels: manifest.panels }).error).toContain(
      'API v2'
    )
    expect(normalizePluginPanel({ id: 'x', title: 'x', content: '   ' })).toBeNull()
    expect(normalizePluginPanel({ id: 'x', title: 'x', format: 'html', content: '<b>x</b>' })).toBeNull()
  })

  it('接受引用只读面板的模块声明并要求 API v3', () => {
    const base = {
      name: 'module-pack',
      apiVersion: 3,
      panels: [{ id: 'team-guide', title: '团队规范', content: '# 规范' }],
      modules: [
        {
          id: 'team-guide',
          title: '团队规范',
          description: '只读模块',
          panelId: 'team-guide',
          keywords: '团队 规范'
        }
      ]
    }
    const { manifest } = normalizePluginManifest(base)
    expect(manifest.modules).toEqual([
      {
        id: 'team-guide',
        title: '团队规范',
        description: '只读模块',
        panelId: 'team-guide',
        keywords: '团队 规范'
      }
    ])
    expect(manifest.permissions).toEqual(['panels', 'modules'])
    expect(normalizePluginManifest({ ...base, apiVersion: 2 }).error).toContain('API v3')
    expect(normalizePluginManifest({ ...base, permissions: ['panels'] }).error).toContain('modules')
    expect(
      normalizePluginManifest({ ...base, modules: [{ id: 'x', title: 'X', panelId: 'missing' }] }).error
    ).toContain('面板不存在')
    expect(normalizePluginModule({ id: 'x', title: 'X' })).toBeNull()
  })

  it('接受声明式交互模块 UI 并要求 API v4 与 ui 权限', () => {
    const base = {
      name: 'ui-pack',
      apiVersion: 4,
      modules: [
        {
          id: 'form',
          title: '交互表单',
          ui: [
            { type: 'heading', text: '示例表单' },
            { type: 'input', id: 'name', label: '名称', required: true },
            {
              type: 'select',
              id: 'mode',
              label: '模式',
              options: [
                { label: '模式 A', value: 'a' },
                { label: '模式 B', value: 'b' }
              ]
            },
            { type: 'switch', id: 'flag', label: '开关' },
            { type: 'button', label: '复制', action: { type: 'copy', text: '{{name}}' } }
          ]
        }
      ]
    }
    const { manifest } = normalizePluginManifest(base)
    expect(manifest.modules[0].panelId).toBe('')
    expect(manifest.modules[0].ui).toHaveLength(5)
    expect(manifest.permissions).toEqual(['modules', 'ui'])
    expect(normalizePluginManifest({ ...base, apiVersion: 3 }).error).toContain('API v4')
    expect(normalizePluginManifest({ ...base, permissions: ['modules'] }).error).toContain('ui')
    expect(normalizePluginUi([{ type: 'button', label: 'X', action: { type: 'skill', skill: 'bad!' } }])).toBeNull()
    expect(
      normalizePluginUi([
        { type: 'input', id: 'a', label: 'A' },
        { type: 'input', id: 'a', label: 'B' }
      ])
    ).toBeNull()
  })

  it('接受字段校验规则、分隔线与沙箱动作绑定', () => {
    const { manifest } = normalizePluginManifest({
      name: 'validation-pack',
      apiVersion: 4,
      modules: [
        {
          id: 'form',
          title: '校验表单',
          ui: [
            { type: 'input', id: 'note', label: '内容', minLength: 2, maxLength: 20 },
            { type: 'input', id: 'count', label: '数量', inputType: 'number', min: 1, max: 5 },
            { type: 'divider' },
            {
              type: 'button',
              label: '执行',
              action: { type: 'sandbox', actionId: 'upper', text: '{{note}}' }
            }
          ]
        }
      ]
    })
    expect(manifest.modules[0].ui[0]).toMatchObject({ minLength: 2, maxLength: 20 })
    expect(manifest.modules[0].ui[1]).toMatchObject({ min: 1, max: 5 })
    expect(manifest.modules[0].ui[2]).toEqual({ type: 'divider' })
    expect(manifest.modules[0].ui[3].action).toEqual({
      type: 'sandbox',
      actionId: 'upper',
      text: '{{note}}'
    })
    expect(normalizePluginUi([{ type: 'input', id: 'q', label: 'Q', minLength: 5, maxLength: 2 }])).toBeNull()
    expect(normalizePluginUi([{ type: 'input', id: 'n', label: 'N', inputType: 'number', min: 5, max: 2 }])).toBeNull()
  })

  it('接受递归分组与结果展示格式', () => {
    const { manifest } = normalizePluginManifest({
      name: 'layout-pack',
      apiVersion: 4,
      modules: [
        {
          id: 'form',
          title: '分组表单',
          ui: [
            {
              type: 'section',
              title: '基础信息',
              description: '嵌套分组',
              nodes: [
                { type: 'input', id: 'note', label: '内容' },
                { type: 'section', title: '子分组', nodes: [{ type: 'text', text: '内部说明' }] }
              ]
            },
            {
              type: 'button',
              label: '运行',
              resultFormat: 'markdown',
              action: { type: 'copy', text: 'x' }
            }
          ]
        }
      ]
    })
    expect(manifest.modules[0].ui[0].nodes[1].nodes[0].type).toBe('text')
    expect(manifest.modules[0].ui[1].resultFormat).toBe('markdown')
    expect(normalizePluginUi([{ type: 'section', title: '空分组', nodes: [] }])).toBeNull()
    expect(
      normalizePluginUi([
        { type: 'section', title: 'A', nodes: [{ type: 'input', id: 'same', label: '内容' }] },
        { type: 'input', id: 'same', label: '内容' }
      ])
    ).toBeNull()
  })

  it('接受列布局、受控格式校验与重置动作', () => {
    const { manifest } = normalizePluginManifest({
      name: 'columns-pack',
      apiVersion: 4,
      modules: [
        {
          id: 'form',
          title: '列布局表单',
          ui: [
            {
              type: 'columns',
              columns: [
                [{ type: 'input', id: 'email', label: '邮箱', format: 'email' }],
                [{ type: 'input', id: 'count', label: '数量', inputType: 'number', format: 'integer' }]
              ]
            },
            { type: 'button', label: '重置', action: { type: 'reset' } }
          ]
        }
      ]
    })
    expect(manifest.modules[0].ui[0].columns).toHaveLength(2)
    expect(manifest.modules[0].ui[0].columns[0][0].format).toBe('email')
    expect(manifest.modules[0].ui[1].action).toEqual({ type: 'reset' })
    expect(normalizePluginUi([{ type: 'columns', columns: [[{ type: 'text', text: 'a' }]] }])).toBeNull()
    expect(normalizePluginUi([{ type: 'columns', columns: [[{ type: 'text', text: 'a' }], []] }])).toBeNull()
    expect(normalizePluginUi([{ type: 'input', id: 'x', label: 'X', format: 'regex' }])).toBeNull()
  })

  it('接受条件显示规则并拒绝无效条件', () => {
    const { manifest } = normalizePluginManifest({
      name: 'condition-pack',
      apiVersion: 4,
      modules: [
        {
          id: 'form',
          title: '条件表单',
          ui: [
            { type: 'input', id: 'mode', label: '模式', defaultValue: 'basic' },
            {
              type: 'input',
              id: 'advanced',
              label: '高级内容',
              required: true,
              when: { input: 'mode', op: 'equals', value: 'advanced' }
            },
            {
              type: 'button',
              label: '保存',
              when: { input: 'advanced', op: 'notEmpty' },
              action: { type: 'copy', text: 'x' }
            }
          ]
        }
      ]
    })
    expect(manifest.modules[0].ui[1].when).toEqual({ input: 'mode', op: 'equals', value: 'advanced' })
    expect(manifest.modules[0].ui[2].when).toEqual({ input: 'advanced', op: 'notEmpty' })
    expect(
      normalizePluginUi([{ type: 'text', text: 'x', when: { input: 'bad!', op: 'equals', value: 'a' } }])
    ).toBeNull()
    expect(normalizePluginUi([{ type: 'text', text: 'x', when: { input: 'mode', op: 'equals' } }])).toBeNull()
    expect(
      normalizePluginUi([{ type: 'text', text: 'x', when: { input: 'mode', op: 'unknown', value: 'a' } }])
    ).toBeNull()
  })

  it('接受 all/any 条件、按钮条件禁用与多步骤表单', () => {
    const { manifest } = normalizePluginManifest({
      name: 'workflow-pack',
      apiVersion: 4,
      modules: [
        {
          id: 'form',
          title: '流程表单',
          ui: [
            { type: 'input', id: 'mode', label: '模式' },
            {
              type: 'text',
              text: '组合条件',
              when: {
                all: [
                  { input: 'mode', op: 'notEmpty' },
                  {
                    any: [
                      { input: 'mode', op: 'contains', value: 'a' },
                      { input: 'mode', op: 'equals', value: 'b' }
                    ]
                  }
                ]
              }
            },
            {
              type: 'button',
              label: '提交',
              disabledWhen: { input: 'mode', op: 'isEmpty' },
              action: { type: 'copy', text: 'x' }
            },
            {
              type: 'steps',
              title: '补充信息',
              steps: [
                { title: '第一步', nodes: [{ type: 'input', id: 'first', label: '第一步内容' }] },
                { title: '第二步', nodes: [{ type: 'text', text: '完成' }] }
              ]
            }
          ]
        }
      ]
    })
    const nodes = manifest.modules[0].ui
    expect(nodes[1].when.all).toHaveLength(2)
    expect(nodes[1].when.all[1].any).toHaveLength(2)
    expect(nodes[2].disabledWhen).toEqual({ input: 'mode', op: 'isEmpty' })
    expect(nodes[3].steps).toHaveLength(2)
    expect(nodes[3].steps[0].title).toBe('第一步')
    expect(
      normalizePluginUi([{ type: 'steps', steps: [{ title: '唯一', nodes: [{ type: 'text', text: 'x' }] }] }])
    ).toBeNull()
    expect(
      normalizePluginUi([
        {
          type: 'steps',
          steps: [
            { title: '', nodes: [{ type: 'text', text: 'x' }] },
            { title: '二', nodes: [{ type: 'text', text: 'y' }] }
          ]
        }
      ])
    ).toBeNull()
    expect(
      normalizePluginUi([
        { type: 'button', label: 'B', disabledWhen: { input: 'x', op: 'bad' }, action: { type: 'copy', text: 'x' } }
      ])
    ).toBeNull()
    expect(
      normalizePluginUi([
        {
          type: 'text',
          text: 'x',
          when: { all: [{ input: 'mode', op: 'isEmpty' }], any: [{ input: 'mode', op: 'isEmpty' }] }
        }
      ])
    ).toBeNull()
  })

  it('接受沙箱 HTML 节点并要求 html 权限', () => {
    const base = {
      name: 'html-pack',
      apiVersion: 4,
      modules: [
        {
          id: 'custom',
          title: '自定义卡片',
          ui: [
            {
              type: 'html',
              title: '卡片',
              height: 120,
              html: '<div class="card">Hello</div><script>alert(1)</script>'
            }
          ]
        }
      ]
    }
    const { manifest } = normalizePluginManifest(base)
    expect(manifest.modules[0].ui[0]).toMatchObject({ type: 'html', height: 120, title: '卡片' })
    expect(manifest.permissions).toEqual(['modules', 'ui', 'html'])
    expect(normalizePluginManifest({ ...base, permissions: ['modules', 'ui'] }).error).toContain('html')
    expect(normalizePluginUi([{ type: 'html', html: '' }])).toBeNull()
    expect(normalizePluginUi([{ type: 'html', html: '<div>x</div>', height: 10 }])).toBeNull()
    expect(normalizePluginUi([{ type: 'html', html: '<div>x</div>', height: 601 }])).toBeNull()
  })

  it('接受 Provider 预设声明并只保留声明式字段', () => {
    const { manifest } = normalizePluginManifest({
      name: 'provider-pack',
      apiVersion: 2,
      providers: [
        {
          id: 'zerozero',
          kind: 'image-host',
          name: '0x0.st',
          description: '临时图床',
          url: 'https://0x0.st',
          field: 'file',
          responsePath: '',
          urlPrefix: '',
          docsUrl: 'https://0x0.st',
          docsLabel: '查看',
          script: 'rm -rf /'
        }
      ]
    })
    expect(manifest.providers).toEqual([
      {
        id: 'zerozero',
        kind: 'image-host',
        name: '0x0.st',
        description: '临时图床',
        url: 'https://0x0.st',
        field: 'file',
        responsePath: '',
        urlPrefix: '',
        docsUrl: 'https://0x0.st',
        docsLabel: '查看'
      }
    ])
    expect(manifest.permissions).toEqual(['providers'])
    expect(
      normalizePluginManifest({ name: 'provider-v1', apiVersion: 1, providers: manifest.providers }).error
    ).toContain('API v2')
    expect(
      normalizePluginManifest({
        name: 'provider-pack',
        providers: [{ id: 'x', name: 'X', url: 'file:///tmp/a' }]
      }).error
    ).toContain('Provider')
    expect(normalizePluginProvider({ id: 'x', name: 'X', url: 'https://example.com', field: 'bad field' })).toBeNull()
    expect(normalizePluginProvider({ id: 'x', name: 'X', url: 'https://example.com', kind: 'exec' })).toBeNull()
  })
})
