import { describe, expect, it } from 'vitest'
import { getRunCommandAutoInstallPackage, RUN_COMMAND_AUTO_INSTALL_PACKAGES } from './runCommand'

describe('runCommand auto-install map', () => {
  it('maps whitelisted npm CLI names to npm packages and binaries', () => {
    expect(getRunCommandAutoInstallPackage('tsc')).toEqual({ package: 'typescript', bin: 'tsc' })
    expect(getRunCommandAutoInstallPackage(' ESLint ')).toEqual({ package: 'eslint', bin: 'eslint' })
    expect(Object.keys(RUN_COMMAND_AUTO_INSTALL_PACKAGES)).toEqual(['tsc', 'eslint', 'prettier', 'vitest', 'jest'])
  })

  it('returns null for unknown or prototype keys', () => {
    expect(getRunCommandAutoInstallPackage('npm')).toBeNull()
    expect(getRunCommandAutoInstallPackage('toString')).toBeNull()
    expect(getRunCommandAutoInstallPackage(null)).toBeNull()
  })
})
