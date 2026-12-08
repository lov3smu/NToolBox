import { t } from '@/i18n'

// js-yaml 的错误信息为英文，这里映射为中文提示；未覆盖的消息保留原文兜底
const YAML_REASON_TRANSLATIONS = {
  'duplication of %YAML directive': () => t('重复的 %YAML 指令'),
  'YAML directive accepts exactly one argument': () => t('YAML 指令只接受一个参数'),
  'ill-formed argument of the YAML directive': () => t('YAML 指令的参数格式不正确'),
  'unacceptable YAML version of the document': () => t('不支持的 YAML 版本'),
  'TAG directive accepts exactly two arguments': () => t('TAG 指令只接受两个参数'),
  'ill-formed tag handle (first argument) of the TAG directive': () => t('TAG 指令的标签句柄（第一个参数）格式不正确'),
  'ill-formed tag prefix (second argument) of the TAG directive': () => t('TAG 指令的标签前缀（第二个参数）格式不正确'),
  'expected valid JSON character': () => t('期望合法的 JSON 字符'),
  'the stream contains non-printable characters': () => t('内容包含不可打印字符'),
  'cannot merge mappings; the provided source object is unacceptable': () => t('无法合并映射：源对象不可接受'),
  'nested arrays are not supported inside keys': () => t('键中不支持嵌套数组'),
  'duplicated mapping key': () => t('映射键重复'),
  'a line break is expected': () => t('此处应换行'),
  'unexpected end of the document within a single quoted scalar': () => t('单引号字符串意外结束'),
  'unexpected end of the stream within a single quoted scalar': () => t('单引号字符串未闭合'),
  'expected hexadecimal character': () => t('期望十六进制字符'),
  'unknown escape sequence': () => t('未知的转义序列'),
  'unexpected end of the document within a double quoted scalar': () => t('双引号字符串意外结束'),
  'unexpected end of the stream within a double quoted scalar': () => t('双引号字符串未闭合'),
  'missed comma between flow collection entries': () => t('流式集合条目之间缺少逗号'),
  "expected the node content, but found ','": () => t('期望节点内容，却遇到了 “,”'),
  'unexpected end of the stream within a flow collection': () => t('流式集合未闭合'),
  'repeat of a chomping mode identifier': () => t('重复的裁剪模式标识符'),
  'bad explicit indentation width of a block scalar; it cannot be less than one': () =>
    t('块标量的显式缩进宽度无效，不能小于 1'),
  'repeat of an indentation width identifier': () => t('重复的缩进宽度标识符'),
  'tab characters must not be used in indentation': () => t('缩进中不能使用制表符'),
  'bad indentation of a sequence entry': () => t('序列条目的缩进不正确'),
  'incomplete explicit mapping pair; a key node is missed; or followed by a non-tabulated empty line': () =>
    t('映射键值对不完整：缺少键或值'),
  'a whitespace character is expected after the key-value separator within a block mapping': () =>
    t('键值分隔符后需要有空格'),
  'can not read an implicit mapping pair; a colon is missed': () => t('无法解析映射键值对：缺少冒号'),
  'can not read a block mapping entry; a multiline key may not be an implicit key': () =>
    t('无法解析映射条目：多行键不能作为隐式键'),
  'bad indentation of a mapping entry': () => t('映射条目的缩进不正确'),
  'duplication of a tag property': () => t('重复的标签属性'),
  'unexpected end of the stream within a verbatim tag': () => t('标签未闭合（!<...>）'),
  'named tag handle cannot contain such characters': () => t('命名标签句柄包含非法字符'),
  'tag suffix cannot contain exclamation marks': () => t('标签后缀不能包含感叹号'),
  'tag suffix cannot contain flow indicator characters': () => t('标签后缀不能包含流式指示字符'),
  'duplication of an anchor property': () => t('重复的锚点属性'),
  'name of an anchor node must contain at least one character': () => t('锚点名称不能为空'),
  'name of an alias node must contain at least one character': () => t('别名名称不能为空'),
  'alias node should not have any properties': () => t('别名节点不能带有属性'),
  'directive name must not be less than one character in length': () => t('指令名不能为空'),
  'directives end mark is expected': () => t('缺少指令结束标记（---）'),
  'end of the stream or a document separator is expected': () => t('期望文档结束或文档分隔符（---）'),
  'null byte is not allowed in input': () => t('内容中不允许出现空字节'),
  'expected a single document in the stream, but found more': () => t('只允许一个文档，但发现了多个文档'),
  'code point within a string may not be greater than 0xFFFFFFFF': () => t('字符串中的码点不能大于 0xFFFFFFFF')
}

const YAML_REASON_PATTERNS: Array<[RegExp, (_match: RegExpExecArray) => string]> = [
  [
    /^there is a previously declared suffix for "(.+)" tag handle$/,
    (match) => t('标签句柄 “{handle}” 已声明过后缀', { handle: match[1] })
  ],
  [/^tag prefix is malformed: (.+)$/, (match) => t('标签前缀格式不正确：{prefix}', { prefix: match[1] })],
  [/^tag name cannot contain such characters: (.+)$/, (match) => t('标签名包含非法字符：{name}', { name: match[1] })],
  [/^tag name is malformed: (.+)$/, (match) => t('标签名格式不正确：{name}', { name: match[1] })],
  [/^undeclared tag handle "(.+)"$/, (match) => t('未声明的标签句柄 “{handle}”', { handle: match[1] })],
  [/^unidentified alias "(.+)"$/, (match) => t('未定义的别名 “{alias}”', { alias: match[1] })],
  [/^unknown tag !<(.+)>$/, (match) => t('未知标签 !<{tag}>', { tag: match[1] })],
  [
    /^unacceptable node kind for !<\?> tag; it should be "(\w+)", not "(\w+)"$/,
    (match) =>
      t('标签 !<?> 的节点类型不正确（应为 {expected}，实际为 {actual}）', { expected: match[1], actual: match[2] })
  ],
  [
    /^unacceptable node kind for !<(.+)> tag; it should be "(\w+)", not "(\w+)"$/,
    (match) =>
      t('标签 !<{tag}> 的节点类型不正确（应为 {expected}，实际为 {actual}）', {
        tag: match[1],
        expected: match[2],
        actual: match[3]
      })
  ],
  [
    /^cannot resolve a node with !<(.+)> explicit tag$/,
    (match) => t('无法解析带 !<{tag}> 显式标签的节点', { tag: match[1] })
  ],
  [/^unacceptable kind of an object to dump (.+)$/, (match) => t('无法序列化该对象类型：{kind}', { kind: match[1] })]
]

export function localizeYamlReason(reason) {
  const text = typeof reason === 'string' ? reason.trim() : ''
  if (!text) return t('未知错误')
  const translate = YAML_REASON_TRANSLATIONS[text]
  if (translate) return translate()
  for (const [pattern, build] of YAML_REASON_PATTERNS) {
    const match = pattern.exec(text)
    if (match) return build(match)
  }
  return text
}

export function describeYamlError(error) {
  const reason = localizeYamlReason(error?.reason || error?.message)
  if (error?.mark) {
    return t('第 {line} 行，第 {column} 列: {reason}', {
      line: error.mark.line + 1,
      column: error.mark.column + 1,
      reason
    })
  }
  return reason
}
