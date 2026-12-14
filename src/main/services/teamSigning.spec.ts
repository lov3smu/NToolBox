import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateTeamSigningKey, getTeamSigningKeyPath, getTeamSigningStatus, signTeamShareBundle } from './teamSigning'
import { verifyTeamSignaturePayload } from './teamSignature'
import { buildShareBundle, buildShareBundleSignaturePayload } from '../../shared/shareBundle'

let tempDir = ''

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-team-signing-'))
  process.env.NTOOLBOX_TEAM_SIGNING_KEY_PATH = path.join(tempDir, 'team-signing.key')
})

afterEach(() => {
  delete process.env.NTOOLBOX_TEAM_SIGNING_KEY_PATH
  fs.rmSync(tempDir, { recursive: true, force: true })
})

describe('team signing', () => {
  it('generates an Ed25519 key and signs team bundles verifiably', () => {
    const generated: any = generateTeamSigningKey()
    expect(generated.success).toBe(true)
    expect(fs.existsSync(getTeamSigningKeyPath())).toBe(true)
    const status = getTeamSigningStatus()
    expect(status.configured).toBe(true)

    const bundle = signTeamShareBundle(
      buildShareBundle({ recipes: [{ id: 'r1', name: '清理', steps: [{ type: 'text', operation: 'trim-lines' }] }] })
    )
    expect(bundle.signature?.value).toBeTruthy()
    expect(
      verifyTeamSignaturePayload(
        buildShareBundleSignaturePayload(bundle),
        bundle.signature,
        crypto.createPublicKey(status.publicKey)
      )
    ).toBe(true)
  })

  it('leaves bundles unsigned when no signing key exists', () => {
    const bundle = buildShareBundle({ recipes: [] })
    expect(signTeamShareBundle(bundle)).toBe(bundle)
    expect(getTeamSigningStatus().configured).toBe(false)
  })
})
