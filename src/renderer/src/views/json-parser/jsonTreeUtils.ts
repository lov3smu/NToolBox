// Pure text/tree helpers for the JSON parser page: fold markers, syntax highlighting,
// selection → JSONPath lookup and JSON → XML serialization. No Vue dependency.

export function parseFoldMarkers(text) {
  const markers: any[] = []
  const stack: any[] = []
  let line = 1

  for (let i = 0; i < text.length; i++) {
    const char = text[i]

    if (char === '\n') {
      line++
      continue
    }

    if (char === '{') {
      stack.push({ type: 'object', startLine: line, startPos: i, depth: stack.length })
    } else if (char === '[') {
      stack.push({ type: 'array', startLine: line, startPos: i, depth: stack.length })
    } else if (char === '}') {
      if (stack.length > 0 && stack[stack.length - 1].type === 'object') {
        const marker = stack.pop()
        if (marker.startLine !== line) {
          marker.endLine = line
          marker.endPos = i
          marker.id = `fold-${marker.startLine}-${marker.endLine}`
          markers.unshift(marker)
        }
      }
    } else if (char === ']') {
      if (stack.length > 0 && stack[stack.length - 1].type === 'array') {
        const marker = stack.pop()
        if (marker.startLine !== line) {
          marker.endLine = line
          marker.endPos = i
          marker.id = `fold-${marker.startLine}-${marker.endLine}`
          markers.unshift(marker)
        }
      }
    }
  }

  return markers.sort((a, b) => b.depth - a.depth)
}

// foldMarkers 为 parseFoldMarkers 的结果，collapsedIds 是已折叠的 marker id 集合，
// labels.fold / labels.expand 为折叠提示的本地化文案（主进程不做翻译）
export function highlightJsonWithFolds(text, foldMarkers, collapsedIds, labels) {
  const lines = text.split('\n')
  const lineStates = new Array(lines.length).fill('show')

  for (const marker of foldMarkers) {
    if (collapsedIds.has(marker.id)) {
      for (let i = marker.startLine; i <= marker.endLine; i++) {
        lineStates[i - 1] = marker.id
      }
    }
  }

  const startLineMarkers: any = {}
  for (const marker of foldMarkers) {
    if (!startLineMarkers[marker.startLine]) {
      startLineMarkers[marker.startLine] = marker
    } else if (marker.depth < startLineMarkers[marker.startLine].depth) {
      startLineMarkers[marker.startLine] = marker
    }
  }

  let result = ''
  const collapsedShown = new Set()

  lines.forEach((line, lineIndex) => {
    const lineNum = lineIndex + 1
    const state = lineStates[lineIndex]

    if (state === 'show') {
      const marker = startLineMarkers[lineNum]
      if (marker && !collapsedIds.has(marker.id)) {
        result += `<div class="fold-line" data-fold-id="${marker.id}">`
        result += `<span class="fold-toggle fold-open visible" data-fold-id="${marker.id}" title="${escapeHtml(
          labels.fold
        )}"></span>`
        result += highlightLine(line)
        result += '</div>'
      } else {
        result += '<div>'
        result += '<span class="fold-toggle"></span>'
        result += highlightLine(line)
        result += '</div>'
      }
    } else {
      if (!collapsedShown.has(state)) {
        collapsedShown.add(state)
        const marker = foldMarkers.find((m) => m.id === state)
        if (marker) {
          result += `<div class="fold-line collapsed" data-fold-id="${marker.id}">`
          result += `<span class="fold-toggle fold-closed visible" data-fold-id="${marker.id}" title="${escapeHtml(
            labels.expand
          )}"></span>`
          result += `<span class="hl-${marker.type === 'object' ? 'brace' : 'bracket'}">${marker.type === 'object' ? '{' : '['}</span>`
          result += '<span class="fold-ellipsis">...</span>'
          result += `<span class="hl-${marker.type === 'object' ? 'brace' : 'bracket'}">${marker.type === 'object' ? '}' : ']'}</span>`
          result += '</div>'
        }
      }
    }
  })

  return result
}

function highlightLine(line) {
  let result = ''
  let i = 0

  while (i < line.length) {
    const char = line[i]

    if (char === '"') {
      const start = i
      i++
      while (i < line.length) {
        if (line[i] === '\\' && i + 1 < line.length) {
          i += 2
        } else if (line[i] === '"') {
          i++
          break
        } else {
          i++
        }
      }
      const str = line.substring(start, i)

      let j = i
      while (j < line.length && /\s/.test(line[j])) j++
      if (j < line.length && line[j] === ':') {
        result += `<span class="hl-key">${escapeHtml(str)}</span>`
      } else {
        result += `<span class="hl-string">${escapeHtml(str)}</span>`
      }
    } else if ((char >= '0' && char <= '9') || (char === '-' && i + 1 < line.length && /[0-9]/.test(line[i + 1]))) {
      const start = i
      if (char === '-') i++
      while (i < line.length && /[0-9.eE+-]/.test(line[i])) i++
      result += `<span class="hl-number">${escapeHtml(line.substring(start, i))}</span>`
    } else if (line.substring(i).startsWith('true')) {
      result += '<span class="hl-boolean">true</span>'
      i += 4
    } else if (line.substring(i).startsWith('false')) {
      result += '<span class="hl-boolean">false</span>'
      i += 5
    } else if (line.substring(i).startsWith('null')) {
      result += '<span class="hl-null">null</span>'
      i += 4
    } else if (char === '{' || char === '}') {
      result += `<span class="hl-brace">${char}</span>`
      i++
    } else if (char === '[' || char === ']') {
      result += `<span class="hl-bracket">${char}</span>`
      i++
    } else if (char === ':') {
      result += `<span class="hl-colon">${char}</span>`
      i++
    } else if (char === ',') {
      result += `<span class="hl-comma">${char}</span>`
      i++
    } else {
      result += escapeHtml(char)
      i++
    }
  }

  return result
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// parsed 为当前编辑器内容的解析结果；尚未解析成功时无法定位路径
export function findJsonPathAtPosition(text, pos, parsed) {
  if (!parsed) return ''

  const pathStack: any[] = []
  let i = 0

  while (i < text.length) {
    const char = text[i]

    if (char === '{') {
      pathStack.push({ type: 'object', key: null })
      i++
    } else if (char === '[') {
      pathStack.push({ type: 'array', index: 0 })
      i++
    } else if (char === '}') {
      pathStack.pop()
      i++
    } else if (char === ']') {
      pathStack.pop()
      i++
    } else if (char === ',') {
      for (let j = pathStack.length - 1; j >= 0; j--) {
        if (pathStack[j].type === 'array') {
          pathStack[j].index++
          break
        } else if (pathStack[j].type === 'object') {
          pathStack[j].key = null
          break
        }
      }
      i++
    } else if (char === '"') {
      const start = i
      i++
      while (i < text.length) {
        if (text[i] === '\\' && i + 1 < text.length) {
          i += 2
        } else if (text[i] === '"') {
          i++
          break
        } else {
          i++
        }
      }
      const strEnd = i

      while (i < text.length && /\s/.test(text[i])) i++

      if (pos >= start && pos < strEnd) {
        const afterColon = i < text.length && text[i] === ':'
        if (afterColon) {
          const key = text.substring(start + 1, strEnd - 1)
          for (let k = pathStack.length - 1; k >= 0; k--) {
            if (pathStack[k].type === 'object') {
              pathStack[k].key = key
              break
            }
          }
        } else {
          findPrecedingKeySimple(text, strEnd, pathStack)
        }
        break
      }

      if (i < text.length && text[i] === ':') {
        const key = text.substring(start + 1, strEnd - 1)
        for (let k = pathStack.length - 1; k >= 0; k--) {
          if (pathStack[k].type === 'object') {
            pathStack[k].key = key
            break
          }
        }
        i++
      }
    } else if (/[0-9-]/.test(char)) {
      const start = i
      if (char === '-') i++
      while (i < text.length && /[0-9.eE+-]/.test(text[i])) i++
      if (pos >= start && pos < i) {
        findPrecedingKeySimple(text, i, pathStack)
        break
      }
    } else if (text.substring(i).startsWith('true')) {
      const end = i + 4
      if (pos >= i && pos < end) {
        findPrecedingKeySimple(text, end, pathStack)
        break
      }
      i += 4
    } else if (text.substring(i).startsWith('false')) {
      const end = i + 5
      if (pos >= i && pos < end) {
        findPrecedingKeySimple(text, end, pathStack)
        break
      }
      i += 5
    } else if (text.substring(i).startsWith('null')) {
      const end = i + 4
      if (pos >= i && pos < end) {
        findPrecedingKeySimple(text, end, pathStack)
        break
      }
      i += 4
    } else {
      i++
    }

    if (i >= pos && char !== '"' && char !== '{' && char !== '[') {
      break
    }
  }

  if (pathStack.length === 0) return '$'

  let path = '$'
  for (const item of pathStack) {
    if (item.type === 'object' && item.key) {
      path += '.' + item.key
    } else if (item.type === 'array') {
      path += '[' + item.index + ']'
    }
  }

  return path
}

function findPrecedingKeySimple(text, valueEnd, pathStack) {
  let i = valueEnd - 1

  while (i >= 0 && /\s/.test(text[i])) i--
  if (i < 0) return

  if (text[i] === '"') {
    i--
    while (i >= 0) {
      if (text[i] === '\\' && i > 0) {
        i -= 2
      } else if (text[i] === '"') {
        i--
        break
      } else {
        i--
      }
    }
  }

  while (i >= 0 && /\s/.test(text[i])) i--
  if (i < 0) return

  if (text[i] !== ':') return

  i--
  while (i >= 0 && /\s/.test(text[i])) i--
  if (i < 0 || text[i] !== '"') return

  const keyEnd = i
  i--
  while (i >= 0) {
    if (text[i] === '\\' && i > 0) {
      i -= 2
    } else if (text[i] === '"') {
      break
    } else {
      i--
    }
  }
  if (i < 0) return

  const key = text.substring(i + 1, keyEnd)
  for (let j = pathStack.length - 1; j >= 0; j--) {
    if (pathStack[j].type === 'object') {
      pathStack[j].key = key
      break
    }
  }
}

export function jsonToXml(obj, rootName) {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n'

  function toXml(value, tagName) {
    if (value === null) return `<${tagName} xsi:nil="true"/>`
    if (typeof value === 'boolean' || typeof value === 'number') {
      return `<${tagName}>${value}</${tagName}>`
    }
    if (typeof value === 'string') {
      const escaped = value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
      return `<${tagName}>${escaped}</${tagName}>`
    }
    if (Array.isArray(value)) {
      return value.map((item) => toXml(item, tagName)).join('\n  ')
    }
    if (typeof value === 'object') {
      let inner = ''
      for (const key of Object.keys(value)) {
        const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_')
        inner += '\n  ' + toXml(value[key], safeKey)
      }
      return `<${tagName}>${inner}\n</${tagName}>`
    }
    return `<${tagName}>${String(value)}</${tagName}>`
  }

  xml += toXml(obj, rootName)
  return xml
}
