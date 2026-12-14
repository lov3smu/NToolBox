// 原始文本块中的空白有语义（pre/textarea/script/style 等），格式化与压缩前先整块保护。
const RAW_BLOCK_PATTERN = /<(pre|textarea|script|style|xmp)\b[^>]*>[\s\S]*?<\/\1\s*>/gi

export function protectHtmlRawBlocks(html) {
  const blocks: any[] = []
  const text = String(html ?? '').replace(RAW_BLOCK_PATTERN, (match) => {
    const token = `__NTB_RAW_${blocks.length}__`
    blocks.push({ token, match })
    return token
  })
  return { text, blocks }
}

export function restoreHtmlRawBlocks(text, blocks) {
  let result = String(text ?? '')
  for (const block of blocks || []) {
    result = result.split(block.token).join(block.match)
  }
  return result
}

const SELF_CLOSING_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr'
])

export function formatHtmlCode(html, indent) {
  const indentStr = ' '.repeat(indent)
  const protectedHtml = protectHtmlRawBlocks(html)
  const source = protectedHtml.text.replace(/\s+/g, ' ').trim()
  let result = ''
  let depth = 0
  let i = 0

  function addIndent() {
    result += indentStr.repeat(depth)
  }

  function getTagName(str, start) {
    const match = str.substring(start).match(/^([a-zA-Z][a-zA-Z0-9-]*)/)
    return match ? match[1].toLowerCase() : null
  }

  // 拆开书写，避免 Vite 依赖扫描把源码里的注释字面量当成 HTML 注释剥离
  const commentStart = '<' + '!--'
  const commentEnd = '--' + '>'

  while (i < source.length) {
    if (source[i] === '<') {
      if (source.substring(i, i + 4) === commentStart) {
        const end = source.indexOf(commentEnd, i + 4)
        if (end !== -1) {
          if (result && !result.endsWith('\n')) {
            result += '\n'
          }
          addIndent()
          result += source.substring(i, end + 3)
          i = end + 3
          continue
        }
      }

      if (source[i + 1] === '/') {
        depth = Math.max(0, depth - 1)
        if (result && !result.endsWith('\n')) {
          result += '\n'
        }
        addIndent()
        const end = source.indexOf('>', i)
        result += source.substring(i, end + 1)
        i = end + 1
      } else {
        const tagName = getTagName(source, i + 1)
        const isSelfClosingTag = SELF_CLOSING_TAGS.has(tagName)

        if (result && !result.endsWith('\n')) {
          result += '\n'
        }
        addIndent()

        const end = source.indexOf('>', i)
        const tagContent = source.substring(i, end + 1)
        const isSelfClosingSyntax = tagContent.endsWith('/>')

        result += tagContent

        if (!isSelfClosingTag && !isSelfClosingSyntax) {
          depth++
        }

        i = end + 1
      }
    } else if (source[i] === ' ') {
      if (result && !result.endsWith('\n') && !result.endsWith(' ')) {
        result += ' '
      }
      i++
    } else {
      result += source[i]
      i++
    }
  }

  return restoreHtmlRawBlocks(result.trim(), protectedHtml.blocks)
}

export function minifyHtmlCode(html) {
  const protectedHtml = protectHtmlRawBlocks(html)
  const minified = protectedHtml.text.replace(/\s+/g, ' ').replace(/\s+>/g, '>').replace(/<\s+/g, '<').trim()
  return restoreHtmlRawBlocks(minified, protectedHtml.blocks)
}
