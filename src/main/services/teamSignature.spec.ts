import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildShareBundle, buildShareBundleSignaturePayload } from '../../shared/shareBundle'
import { verifyTeamSignaturePayload } from './teamSignature'

describe('teamSignature', () => {
  it('verifies Ed25519 payloads and rejects tampering', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
    const bundle = buildShareBundle({})
    const payload = buildShareBundleSignaturePayload(bundle)
    const signature = crypto.sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64')
    const signed = { algorithm: 'ed25519', keyId: 'team-a', value: signature }

    expect(verifyTeamSignaturePayload(payload, signed, publicKey)).toBe(true)
    expect(verifyTeamSignaturePayload(payload + 'x', signed, publicKey)).toBe(false)
    expect(verifyTeamSignaturePayload(payload, { ...signed, value: 'not-base64' }, publicKey)).toBe(false)
    expect(verifyTeamSignaturePayload(payload, signed, null)).toBe(false)

    const tamperedPayload = buildShareBundleSignaturePayload({ ...bundle, exportedAt: bundle.exportedAt + 1 })
    expect(verifyTeamSignaturePayload(tamperedPayload, signed, publicKey)).toBe(false)
  })
})
