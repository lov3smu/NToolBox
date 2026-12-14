import { describe, expect, it } from 'vitest'
import { buildShellEntries, parseShellsFile, pickDefaultShell } from './shells'

describe('parseShellsFile', () => {
  it('keeps unique absolute paths and skips comments', () => {
    const content = ['# /etc/shells', '/bin/sh', '/bin/bash', '', '/bin/bash', 'relative/shell', '/bin/zsh'].join('\n')
    expect(parseShellsFile(content)).toEqual(['/bin/sh', '/bin/bash', '/bin/zsh'])
  })

  it('tolerates empty input', () => {
    expect(parseShellsFile('')).toEqual([])
    expect(parseShellsFile(undefined)).toEqual([])
  })
})

describe('buildShellEntries', () => {
  it('labels shells by basename', () => {
    expect(buildShellEntries(['/bin/bash', '/usr/bin/fish'])).toEqual([
      { path: '/bin/bash', label: 'bash' },
      { path: '/usr/bin/fish', label: 'fish' }
    ])
  })

  it('tolerates non-array input', () => {
    expect(buildShellEntries(null)).toEqual([])
  })
})

describe('pickDefaultShell', () => {
  it('prefers the preferred shell when available', () => {
    expect(pickDefaultShell(['/bin/sh', '/bin/zsh'], '/bin/zsh')).toBe('/bin/zsh')
  })

  it('falls back to the first shell', () => {
    expect(pickDefaultShell(['/bin/sh', '/bin/zsh'], '/bin/bash')).toBe('/bin/sh')
    expect(pickDefaultShell([], '/bin/bash')).toBe('')
  })
})
