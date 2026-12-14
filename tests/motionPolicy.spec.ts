import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const rendererRoot = path.resolve(process.cwd(), 'src/renderer/src')

function styleFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...styleFiles(fullPath))
    } else if (entry.isFile() && /\.(css|scss|vue)$/.test(entry.name)) {
      files.push(fullPath)
    }
  }
  return files
}

function styleText(filePath: string): string {
  const source = fs.readFileSync(filePath, 'utf8')
  if (!filePath.endsWith('.vue')) return source
  return [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n')
}

function stripComments(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|\s)\/\/.*$/, '$1'))
    .join('\n')
}

function splitTopLevel(value: string): string[] {
  const segments: string[] = []
  let depth = 0
  let current = ''
  for (const char of value) {
    if (char === '(') depth += 1
    else if (char === ')') depth = Math.max(0, depth - 1)
    if (char === ',' && depth === 0) {
      segments.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  if (current.trim()) segments.push(current.trim())
  return segments
}

describe('motion policy', () => {
  it('does not use all-property transitions or composite transition tokens after properties', () => {
    const violations: string[] = []
    for (const file of styleFiles(rendererRoot)) {
      const css = stripComments(styleText(file))
      for (const match of css.matchAll(/transition\s*:\s*([^;{}]+);/g)) {
        for (const segment of splitTopLevel(match[1])) {
          const tokens = segment.split(/\s+/).filter(Boolean)
          if (tokens.includes('all')) {
            violations.push(`${path.relative(rendererRoot, file)}: transition uses all (${segment})`)
          }
          const compositeIndex = tokens.findIndex((token) => /^var\(--transition-(?:fast|normal|slow)\)$/.test(token))
          if (compositeIndex > 0) {
            violations.push(
              `${path.relative(rendererRoot, file)}: composite transition token after property (${segment})`
            )
          }
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('keeps composite transition tokens free of all-property transitions', () => {
    const tokens = stripComments(fs.readFileSync(path.join(rendererRoot, 'styles/global/tokens.css'), 'utf8'))
    const violations: string[] = []
    for (const match of tokens.matchAll(/--transition-(?:fast|normal|slow)\s*:\s*([^;]+);/g)) {
      if (/\ball\b/.test(match[1])) violations.push(match[0])
    }
    expect(violations).toEqual([])
  })
})
