import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rendererRoot = path.join(root, 'src/renderer/src')
const VUE_GLOBALS = new Set([
  'RouterView',
  'RouterLink',
  'Transition',
  'TransitionGroup',
  'KeepAlive',
  'Teleport',
  'Suspense'
])

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.name.endsWith('.vue')) out.push(full)
  }
  return out
}

function importedNames(source) {
  const names = new Set()
  for (const match of source.matchAll(/import\s+([^'"]+?)\s+from\s+['"][^'"]+['"]/g)) {
    const clause = match[1]
    const braces = clause.match(/\{([^}]*)\}/)
    if (braces) {
      for (const item of braces[1].split(',')) {
        const name = item
          .trim()
          .split(/\s+as\s+/)
          .pop()
        if (name) names.add(name)
      }
    }
    const withoutBraces = clause
      .replace(/\{[^}]*\}/g, '')
      .replace(/,/g, ' ')
      .trim()
    for (const name of withoutBraces.split(/\s+/)) {
      if (name && name !== 'type') names.add(name)
    }
  }
  return names
}

describe('Vue templates import every PascalCase component they use', () => {
  it('has no unresolved local component tags', () => {
    const offenders = []
    for (const full of walk(rendererRoot)) {
      const source = fs.readFileSync(full, 'utf8')
      const template = source.split('<script')[0]
      const tags = new Set([...template.matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)].map((match) => match[1]))
      const selfName = path.basename(full, '.vue')
      const imported = importedNames(source)
      const missing = [...tags].filter((tag) => tag !== selfName && !VUE_GLOBALS.has(tag) && !imported.has(tag))
      if (missing.length) offenders.push(path.relative(root, full) + ': ' + missing.join(', '))
    }
    expect(offenders).toEqual([])
  })
})
