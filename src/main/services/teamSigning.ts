import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { getConfigPath } from '../utils/path'
import { buildShareBundleSignaturePayload } from '../../shared/shareBundle'

const SIGNING_KEY_FILE = 'team-signing.key'

export function getTeamSigningKeyPath() {
  const override = process.env.NTOOLBOX_TEAM_SIGNING_KEY_PATH
  if (typeof override === 'string' && override.trim()) return path.resolve(override.trim())
  return path.join(path.dirname(getConfigPath()), SIGNING_KEY_FILE)
}

function publicKeyFromPrivate(privateKey) {
  const publicKey = crypto.createPublicKey(privateKey)
  return publicKey.export({ type: 'spki', format: 'pem' }).toString()
}

function keyIdFor(publicKey) {
  return crypto.createHash('sha256').update(publicKey).digest('hex').slice(0, 16)
}

function loadPrivateKey() {
  const content = fs.readFileSync(getTeamSigningKeyPath(), 'utf8')
  return crypto.createPrivateKey(content)
}

export function getTeamSigningStatus() {
  try {
    const privateKey = loadPrivateKey()
    const publicKey = publicKeyFromPrivate(privateKey)
    return { configured: true, publicKey, keyId: keyIdFor(publicKey) }
  } catch (error) {
    if (error?.code === 'ENOENT') return { configured: false, publicKey: '', keyId: '' }
    return { configured: false, publicKey: '', keyId: '', error: error?.message || '签名密钥不可用' }
  }
}

export function generateTeamSigningKey() {
  const keyPath = getTeamSigningKeyPath()
  if (fs.existsSync(keyPath)) {
    const status = getTeamSigningStatus()
    return { success: status.configured, ...status }
  }
  try {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519')
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
    fs.mkdirSync(path.dirname(keyPath), { recursive: true })
    fs.writeFileSync(keyPath, privatePem, { encoding: 'utf8', mode: 0o600 })
    return { success: true, configured: true, publicKey: publicPem, keyId: keyIdFor(publicPem) }
  } catch (error) {
    return { success: false, configured: false, publicKey: '', keyId: '', error: error?.message || '生成签名密钥失败' }
  }
}

export function signTeamShareBundle(bundle) {
  let privateKey
  try {
    privateKey = loadPrivateKey()
  } catch (error) {
    if (error?.code === 'ENOENT') return bundle
    throw error
  }
  const publicKey = publicKeyFromPrivate(privateKey)
  const payload = buildShareBundleSignaturePayload(bundle)
  const value = crypto.sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64')
  return {
    ...bundle,
    signature: { algorithm: 'ed25519', keyId: keyIdFor(publicKey), value }
  }
}
