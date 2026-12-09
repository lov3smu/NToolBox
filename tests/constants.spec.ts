import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  COMPONENT_ICON_SIZES,
  COMPONENT_ICON_SIZES_COMPACT,
  COMPONENT_SIZES,
  normalizeComponentSize
} from '../src/renderer/src/constants/ui'
import { APP_ID, VALID_THEME_STYLES } from '../src/shared/constants/app'

const root = path.resolve(__dirname, '..')
const componentsRoot = path.join(root, 'src/renderer/src/components')

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (full.endsWith('.vue') && !full.endsWith('.spec.ts')) out.push(full)
  }
  return out
}

describe('constants management', () => {
  it('exposes one shared component size scale', () => {
    expect(COMPONENT_SIZES).toEqual(['xl', 'lg', 'md', 'sm', 'xs'])
    expect(normalizeComponentSize('xl')).toBe('xl')
    expect(normalizeComponentSize('unknown')).toBe('md')
    expect(normalizeComponentSize(undefined)).toBe('md')
    expect(Object.keys(COMPONENT_ICON_SIZES)).toEqual([...COMPONENT_SIZES])
    expect(Object.keys(COMPONENT_ICON_SIZES_COMPACT)).toEqual([...COMPONENT_SIZES])
  })

  it('keeps app-wide constants in shared and removes the main-only constants file', () => {
    expect(APP_ID).toBe('com.ancoka.ntoolbox')
    expect(VALID_THEME_STYLES).toContain('sapphire')
    expect(fs.existsSync(path.join(root, 'src/shared/constants/app.ts'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'src/main/constants.ts'))).toBe(false)
  })

  it('forbids duplicated component size lists and icon maps', () => {
    const offenders = []
    for (const file of walk(componentsRoot)) {
      const source = fs.readFileSync(file, 'utf8')
      if (/const SIZES = \[/.test(source) || /const (AFFIX_)?ICON_SIZES = \{/.test(source)) {
        offenders.push(path.relative(root, file))
      }
    }
    expect(offenders).toEqual([])
  })
})
