import { describe, expect, it } from 'vitest'
import {
  applyXmlToolCallsToResult,
  createToolCallContentGate,
  extractLocalToolCallsFromContent,
  extractXmlToolCallsFromContent,
  normalizeLocalToolCalls
} from './localToolAdapter'

describe('normalizeLocalToolCalls', () => {
  it('normalizes common local tool call shapes', () => {
    expect(
      normalizeLocalToolCalls([
        { name: 'file-ops', arguments: { action: 'list', path: '/tmp' } },
        { id: 'call_2', tool: 'toolbox', parameters: '{"action":"hash"}' },
        { function: { name: 'memory', arguments: '{"action":"search"}' } }
      ])
    ).toEqual([
      {
        id: 'call_local_1',
        type: 'function',
        function: { name: 'file-ops', arguments: '{"action":"list","path":"/tmp"}' }
      },
      {
        id: 'call_2',
        type: 'function',
        function: { name: 'toolbox', arguments: '{"action":"hash"}' }
      },
      {
        id: 'call_local_3',
        type: 'function',
        function: { name: 'memory', arguments: '{"action":"search"}' }
      }
    ])
  })

  it('skips invalid entries and assigns unique ids', () => {
    const calls = normalizeLocalToolCalls([
      { id: 'dup', name: 'file-ops', arguments: {} },
      { name: '', arguments: {} },
      { id: 'dup', name: 'memory', arguments: {} }
    ])
    expect(calls).toHaveLength(2)
    expect(calls[0].id).toBe('dup')
    expect(calls[1].id).not.toBe('dup')
  })

  it('keeps existing native tool calls alongside embedded ones', () => {
    const result = extractLocalToolCallsFromContent('done', [
      { id: 'a', function: { name: 'file-ops', arguments: '{}' } }
    ])
    expect(result.toolCalls).toHaveLength(1)
    expect(result.embeddedCount).toBe(0)
    expect(result.content).toBe('done')
  })
})

describe('extractLocalToolCallsFromContent', () => {
  it('extracts <tool_call> blocks and strips them from content', () => {
    const result = extractLocalToolCallsFromContent(
      '先查看目录 <tool_call>{"name":"file-ops","arguments":{"action":"list","path":"/tmp"}}</tool_call>'
    )
    expect(result.embeddedCount).toBe(1)
    expect(result.content).toBe('先查看目录')
    expect(result.toolCalls[0]).toMatchObject({
      type: 'function',
      function: { name: 'file-ops', arguments: '{"action":"list","path":"/tmp"}' }
    })
  })

  it('extracts fenced json tool calls', () => {
    const result = extractLocalToolCallsFromContent('```json\n{"tool":"toolbox","parameters":{"action":"uuid"}}\n```')
    expect(result.embeddedCount).toBe(1)
    expect(result.content).toBe('')
    expect(result.toolCalls[0].function.name).toBe('toolbox')
  })

  it('extracts whole-content JSON arrays and tool_calls envelopes', () => {
    const arrayResult = extractLocalToolCallsFromContent(
      '[{"name":"timestamp","arguments":{}},{"name":"memory","arguments":{"action":"list"}}]'
    )
    expect(arrayResult.embeddedCount).toBe(2)
    expect(arrayResult.content).toBe('')
    const envelope = extractLocalToolCallsFromContent(
      '{"tool_calls":[{"function":{"name":"file-ops","arguments":"{\\"action\\":\\"info\\"}"}}]}'
    )
    expect(envelope.toolCalls[0].function.name).toBe('file-ops')
  })

  it('leaves plain JSON and prose untouched', () => {
    expect(extractLocalToolCallsFromContent('{"ok":true}').toolCalls).toHaveLength(0)
    const prose = '这里是一段说明 {"name":"file-ops"} 但不是工具标记'
    const result = extractLocalToolCallsFromContent(prose)
    expect(result.toolCalls).toHaveLength(0)
    expect(result.content).toBe(prose)
  })
})

function tool(name, properties = {}) {
  return {
    type: 'function',
    function: {
      name,
      parameters: { type: 'object', properties }
    }
  }
}

describe('XML tool-call content', () => {
  it('extracts root-tag XML tool calls from the reported tool-search reply', () => {
    const raw = `<tool-search>
<query>文件读取 检索 编辑 写入 命令执行</query>
</tool-search>`
    const result = extractLocalToolCallsFromContent(raw)
    expect(result.embeddedCount).toBe(1)
    expect(result.content).toBe('')
    expect(result.toolCalls).toHaveLength(1)
    expect(result.toolCalls[0].function.name).toBe('tool-search')
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({
      query: '文件读取 检索 编辑 写入 命令执行'
    })
  })

  it('preserves prose, parses multiple calls, and decodes entities/inline JSON', () => {
    const result = extractXmlToolCallsFromContent(
      `先检查 <tool-search><query>a &amp; b</query></tool-search>
中间说明
<tool-search>{"query":"&lt;x&gt;"}</tool-search>
结束`
    )
    expect(result.embeddedCount).toBe(2)
    expect(result.content).toBe('先检查 \n中间说明\n\n结束')
    expect(result.toolCalls.map((call) => JSON.parse(call.function.arguments))).toEqual([
      { query: 'a & b' },
      { query: '<x>' }
    ])
  })

  it('uses offered tool names/schemas, keeps built-in names parseable, and rejects unknown/HTML tags', () => {
    const tools = [
      tool('file-ops', {
        action: { type: 'string' },
        paths: { type: 'array', items: { type: 'string' } },
        replace_all: { type: 'boolean' }
      })
    ]
    const parsed = extractXmlToolCallsFromContent(
      `<file-ops>
<action>read</action>
<paths><item>a.ts</item><item>b.ts</item></paths>
<replace_all>false</replace_all>
</file-ops>`,
      tools
    )
    expect(parsed.embeddedCount).toBe(1)
    expect(JSON.parse(parsed.toolCalls[0].function.arguments)).toEqual({
      action: 'read',
      paths: ['a.ts', 'b.ts'],
      replace_all: false
    })

    const restricted = extractXmlToolCallsFromContent('<tool-search><query>文件</query></tool-search>', [
      tool('file-ops', { action: { type: 'string' } })
    ])
    expect(restricted.embeddedCount).toBe(1)
    const unknown = extractXmlToolCallsFromContent('<my-custom><arg>x</arg></my-custom>', [tool('file-ops')])
    expect(unknown.embeddedCount).toBe(0)
    expect(extractXmlToolCallsFromContent('<tool-search><query>文件</query></tool-search>', []).embeddedCount).toBe(0)

    const html = '<div class="card"><span>普通内容</span></div>'
    expect(extractXmlToolCallsFromContent(html).embeddedCount).toBe(0)
    const unclosed = '普通文本 <tool-search><query>未闭合'
    expect(extractXmlToolCallsFromContent(unclosed).embeddedCount).toBe(0)
    expect(extractXmlToolCallsFromContent('<tool-search>无参数</tool-search>').embeddedCount).toBe(0)
  })

  it('supports attribute-style/self-closing invocations and dynamic tool names', () => {
    const tools = [tool('mcp__demo__search', { query: { type: 'string' }, limit: { type: 'integer' } })]
    const result = extractXmlToolCallsFromContent('<mcp__demo__search query="hello &amp; bye" limit="5"/>', tools)
    expect(result.embeddedCount).toBe(1)
    expect(result.content).toBe('')
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({ query: 'hello & bye', limit: 5 })
  })

  it('leaves plain prose and JSON tool payloads untouched when XML is absent', () => {
    const prose = '普通说明，没有工具标签'
    expect(extractXmlToolCallsFromContent(prose)).toEqual({
      toolCalls: [],
      content: prose,
      embeddedCount: 0
    })
    const jsonRaw = '{"name":"tool-search","arguments":{"query":"文件"}}'
    expect(extractLocalToolCallsFromContent(jsonRaw).embeddedCount).toBe(1)
  })

  it('extracts Qwen3 function/parameter XML dialects with prose around them', () => {
    const tools = [
      tool('get_weather', {
        location: { type: 'string' },
        days: { type: 'integer' },
        tags: { type: 'array', items: { type: 'string' } }
      })
    ]
    const raw = `先检查
<tool_call>
<function=get_weather>
<parameter=location>London &amp; Paris</parameter>
<parameter=days>3</parameter>
<parameter=tags>["a","b"]</parameter>
</function>
</tool_call>
结束`
    const result = extractXmlToolCallsFromContent(raw, tools)
    expect(result.embeddedCount).toBe(1)
    expect(result.content).toBe('先检查\n\n结束')
    expect(result.toolCalls[0].function.name).toBe('get_weather')
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({
      location: 'London & Paris',
      days: 3,
      tags: ['a', 'b']
    })

    const standard = extractXmlToolCallsFromContent(
      '<tool_call><function name="get_weather"><parameter name="location">Berlin</parameter></function></tool_call>',
      tools
    )
    expect(standard.embeddedCount).toBe(1)
    expect(JSON.parse(standard.toolCalls[0].function.arguments)).toEqual({ location: 'Berlin' })

    const directSpecial = extractXmlToolCallsFromContent(
      '<function=get_weather><parameter=location>Madrid</parameter></function>',
      tools
    )
    expect(directSpecial.embeddedCount).toBe(1)
    expect(JSON.parse(directSpecial.toolCalls[0].function.arguments)).toEqual({ location: 'Madrid' })
  })

  it('extracts Anthropic function_calls and MiniMax tool_call XML wrappers', () => {
    const tools = [tool('get_weather', { location: { type: 'string' }, days: { type: 'integer' } })]
    const anthropic = `<function_calls>
<invoke name="get_weather">
<parameter name="location">Paris</parameter>
<parameter name="days">2</parameter>
</invoke>
<invoke name="get_weather">
<parameter name="location">Rome</parameter>
</invoke>
</function_calls>`
    const anthropicResult = extractLocalToolCallsFromContent(anthropic, [], tools)
    expect(anthropicResult.embeddedCount).toBe(2)
    expect(anthropicResult.content).toBe('')
    expect(anthropicResult.toolCalls.map((call) => call.function.name)).toEqual(['get_weather', 'get_weather'])
    expect(JSON.parse(anthropicResult.toolCalls[0].function.arguments)).toEqual({ location: 'Paris', days: 2 })

    const fencedAnthropic = extractLocalToolCallsFromContent(`说明\n\`\`\`xml\n${anthropic}\n\`\`\`\n结束`, [], tools)
    expect(fencedAnthropic.embeddedCount).toBe(2)
    expect(fencedAnthropic.content).toBe('说明\n\n结束')

    const minimax = `前缀
<minimax:tool_call>
<invoke name="get_weather">
<parameter name="location">Tokyo</parameter>
</invoke>
</minimax:tool_call>
后缀`
    const minimaxResult = extractXmlToolCallsFromContent(minimax, tools)
    expect(minimaxResult.embeddedCount).toBe(1)
    expect(minimaxResult.content).toBe('前缀\n\n后缀')
    expect(JSON.parse(minimaxResult.toolCalls[0].function.arguments)).toEqual({ location: 'Tokyo' })
  })

  it('extracts XML <tool_calls><invoke> wrappers with typed parameter attributes', () => {
    const raw = `\n\n<tool_calls>
<invoke name="tool-search">
<parameter name="query" string="true">file ops read write edit search 文件读写</parameter>
</invoke>
</tool_calls>`
    const result = extractLocalToolCallsFromContent(raw)
    expect(result.embeddedCount).toBe(1)
    expect(result.content).toBe('')
    expect(result.toolCalls[0].function.name).toBe('tool-search')
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({
      query: 'file ops read write edit search 文件读写'
    })
  })

  it('extracts DeepSeek DSML calls/invoke/parameter markup and parameter type hints', () => {
    const bar = '\uFF5C'
    const raw = `\n\n<${bar}DSML${bar} calls>
<${bar}DSML${bar} invoke name="tool-search">
<${bar}DSML${bar} parameter name="query" string="true">file ops read write edit search 文件读写</${bar}DSML${bar} parameter>
</${bar}DSML${bar} invoke>
</${bar}DSML${bar} calls>`
    const result = extractLocalToolCallsFromContent(raw)
    expect(result.embeddedCount).toBe(1)
    expect(result.content).toBe('')
    expect(result.toolCalls[0].function.name).toBe('tool-search')
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({
      query: 'file ops read write edit search 文件读写'
    })

    const typed = `<${bar}DSML${bar} calls><${bar}DSML${bar} invoke name="get_weather"><${bar}DSML${bar} parameter name="days" integer="true">3</${bar}DSML${bar} parameter></${bar}DSML${bar} invoke></${bar}DSML${bar} calls>`
    const typedResult = extractXmlToolCallsFromContent(typed)
    expect(JSON.parse(typedResult.toolCalls[0].function.arguments)).toEqual({ days: 3 })
  })

  it('extracts direct invoke/function blocks in other provider text protocols', () => {
    const tools = [tool('search_notes', { query: { type: 'string' } })]
    const direct = extractXmlToolCallsFromContent(
      '说明 <invoke name="search_notes"><parameter name="query">计划</parameter></invoke> 结尾',
      tools
    )
    expect(direct.embeddedCount).toBe(1)
    expect(direct.content).toBe('说明  结尾')
    expect(JSON.parse(direct.toolCalls[0].function.arguments)).toEqual({ query: '计划' })
  })
})

describe('XML tool-call provider fallback', () => {
  it('merges XML calls into structured results and strips their markup', () => {
    const tools = [tool('file-ops', { action: { type: 'string' }, path: { type: 'string' } })]
    const result = applyXmlToolCallsToResult(
      {
        success: true,
        content: '开始 <file-ops><action>read</action><path>a.ts</path></file-ops> 结束',
        tool_calls: [{ id: 'native-1', type: 'function', function: { name: 'memory', arguments: '{}' } }]
      },
      tools
    )
    expect(result.content).toBe('开始  结束')
    expect(result.tool_calls.map((call) => call.function.name)).toEqual(['memory', 'file-ops'])
    expect(JSON.parse(result.tool_calls[1].function.arguments)).toEqual({ action: 'read', path: 'a.ts' })
  })
})

describe('createToolCallContentGate', () => {
  const tools = [tool('tool-search', { query: { type: 'string' } }), tool('file-ops', { action: { type: 'string' } })]

  it('holds XML tool calls across stream chunks and omits them from content events', () => {
    const emitted = []
    const gate = createToolCallContentGate(tools, (text) => emitted.push(text))
    gate.push('先看目录\n<tool-')
    expect(emitted.join('')).toBe('先看目录\n')
    gate.push('search><query>文件')
    gate.push('读取</query></tool-search>\n继续')
    gate.push(' <div>普通 HTML</div>')
    gate.flush()
    expect(emitted.join('')).toBe('先看目录\n\n继续 <div>普通 HTML</div>')
  })

  it('suppresses valid JSON/XML wrappers while leaving malformed or incomplete markup visible', () => {
    const emitted = []
    const gate = createToolCallContentGate(tools, (text) => emitted.push(text))
    gate.push('<tool_call>{"name":"file-ops","arguments":{"action":"read","path":"a"}}</tool_call>')
    gate.push(' 前文 ')
    gate.push('<tool-search><query>ok</query></tool-search>')
    gate.push(' 后文 ')
    gate.push('<tool-search><query>未闭合')
    expect(emitted.join('')).toBe(' 前文  后文 ')
    gate.flush()
    expect(emitted.join('')).toBe(' 前文  后文 <tool-search><query>未闭合')
  })

  it('holds dialect wrappers and fenced JSON across chunks', () => {
    const emitted = []
    const gate = createToolCallContentGate(tools, (text) => emitted.push(text))
    gate.push('前 ')
    gate.push('<tool_call>\n<function=get_w')
    gate.push('eather>\n<parameter=location>London</parameter>\n</function>\n</tool_call>')
    gate.push(' 中 ')
    gate.push(
      '<function_calls>\n<invoke name="get_weather"><parameter name="location">Paris</parameter></invoke>\n</function_calls>'
    )
    gate.push(' 后 ')
    gate.push('```json\n{"name":"file-ops","arguments":{"action":"list"}}\n```')
    gate.flush()
    expect(emitted.join('')).toBe('前  中  后 ')
  })

  it('holds DeepSeek DSML blocks across chunks', () => {
    const bar = '\uFF5C'
    const emitted = []
    const gate = createToolCallContentGate(tools, (text) => emitted.push(text))
    gate.push('前 ')
    gate.push(
      `<${bar}DSML${bar} calls>\n<${bar}DSML${bar} invoke name="tool-search">\n<${bar}DSML${bar} parameter name="query"`
    )
    gate.push(` string="true">文件`)
    gate.push(`读取</${bar}DSML${bar} parameter>\n</${bar}DSML${bar} invoke>\n</${bar}DSML${bar} calls>`)
    gate.push(' 后')
    gate.flush()
    expect(emitted.join('')).toBe('前  后')
  })

  it('holds direct Qwen function tags without a tool_call wrapper', () => {
    const emitted = []
    const gate = createToolCallContentGate(tools, (text) => emitted.push(text))
    gate.push('前 <function=tool-search><query>')
    gate.push('文件读取</query></function> 后')
    gate.flush()
    expect(emitted.join('')).toBe('前  后')
  })
})
