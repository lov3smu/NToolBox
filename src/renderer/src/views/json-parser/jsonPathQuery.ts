// Pure JSONPath evaluation for the JSON parser page. No Vue dependency:
// the invalid-expression message is supplied by the caller so it stays localized.

export function evaluateJsonPath(obj, path, invalidRootMessage) {
  if (!path.startsWith('$')) {
    throw new Error(invalidRootMessage)
  }

  path = path.substring(1)

  if (path === '' || path === '.') {
    return obj
  }

  const tokens = tokenizeJsonPath(path)
  let current = obj

  for (const token of tokens) {
    if (current === null || current === undefined) {
      return undefined
    }

    if (token.type === 'property') {
      if (typeof current !== 'object' || current === null) {
        return undefined
      }
      current = current[token.value]
    } else if (token.type === 'index') {
      if (!Array.isArray(current)) {
        return undefined
      }
      current = current[token.value]
    } else if (token.type === 'wildcard') {
      if (Array.isArray(current)) {
        return current
      } else if (typeof current === 'object' && current !== null) {
        return Object.values(current)
      }
      return undefined
    } else if (token.type === 'slice') {
      if (!Array.isArray(current)) {
        return undefined
      }
      const [start, end] = token.value
      current = current.slice(start, end)
    } else if (token.type === 'recursive') {
      const results: any[] = []
      recursiveSearch(current, token.value, results)
      return results
    }
  }

  return current
}

function tokenizeJsonPath(path) {
  const tokens: any[] = []
  let i = 0

  while (i < path.length) {
    if (path[i] === '.') {
      i++
      if (path[i] === '.') {
        i++
        let propName = ''
        while (i < path.length && path[i] !== '.' && path[i] !== '[') {
          propName += path[i]
          i++
        }
        tokens.push({ type: 'recursive', value: propName })
      } else if (path[i] === '*') {
        i++
        tokens.push({ type: 'wildcard' })
      } else {
        let propName = ''
        while (i < path.length && path[i] !== '.' && path[i] !== '[') {
          propName += path[i]
          i++
        }
        if (propName) {
          tokens.push({ type: 'property', value: propName })
        }
      }
    } else if (path[i] === '[') {
      i++
      if (path[i] === '*') {
        i++
        if (path[i] === ']') i++
        tokens.push({ type: 'wildcard' })
      } else if (path[i] === "'") {
        i++
        let propName = ''
        while (i < path.length && path[i] !== "'") {
          propName += path[i]
          i++
        }
        i++
        if (path[i] === ']') i++
        tokens.push({ type: 'property', value: propName })
      } else if (path[i] === '"') {
        i++
        let propName = ''
        while (i < path.length && path[i] !== '"') {
          propName += path[i]
          i++
        }
        i++
        if (path[i] === ']') i++
        tokens.push({ type: 'property', value: propName })
      } else {
        let numStr = ''
        while (i < path.length && /[0-9:]/.test(path[i])) {
          numStr += path[i]
          i++
        }
        if (path[i] === ']') i++

        if (numStr.includes(':')) {
          const parts = numStr.split(':')
          const start = parts[0] ? parseInt(parts[0]) : 0
          const end = parts[1] ? parseInt(parts[1]) : undefined
          tokens.push({ type: 'slice', value: [start, end] })
        } else {
          tokens.push({ type: 'index', value: parseInt(numStr) })
        }
      }
    } else {
      i++
    }
  }

  return tokens
}

function recursiveSearch(obj, propName, results) {
  if (typeof obj !== 'object' || obj === null) return

  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (propName === '' || propName === '*') {
        results.push(item)
      }
      recursiveSearch(item, propName, results)
    }
  } else {
    if (propName === '' || propName === '*') {
      results.push(...Object.values(obj))
    } else if (Object.prototype.hasOwnProperty.call(obj, propName)) {
      results.push(obj[propName])
    }
    for (const key in obj) {
      recursiveSearch(obj[key], propName, results)
    }
  }
}
