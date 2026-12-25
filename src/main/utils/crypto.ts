import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import log from './logger'
import { getConfigDir } from './path'

const ALGORITHM = 'aes-256-gcm'
const KEY_LENGTH = 32
const IV_LENGTH = 16
const AUTH_TAG_LENGTH = 16
const ENCRYPTED_PREFIX = 'enc:'

let encryptionKey = null
let decryptFailures = 0

export function getDecryptFailures() {
  return decryptFailures
}

export function resetDecryptFailures() {
  decryptFailures = 0
}

function getKeyPath() {
  return path.join(getConfigDir(), '.dbkey')
}

async function generateAndSaveKey() {
  const key = crypto.randomBytes(KEY_LENGTH)
  const keyPath = getKeyPath()
  await fs.promises.mkdir(path.dirname(keyPath), { recursive: true, mode: 0o700 })
  await fs.promises.writeFile(keyPath, key.toString('base64'), { encoding: 'utf8', mode: 0o600 })
  if (process.platform !== 'win32') {
    await fs.promises.chmod(keyPath, 0o600).catch(() => {})
  }
  return key
}

async function loadOrGenerateKey() {
  try {
    const keyPath = getKeyPath()
    const keyBase64 = await fs.promises.readFile(keyPath, 'utf8')
    const key = Buffer.from(keyBase64.trim(), 'base64')
    if (key.length !== KEY_LENGTH) {
      // 不静默覆盖损坏的密钥：保留原文件供人工恢复，再生成新密钥
      const backupPath = `${keyPath}.invalid-${Date.now()}`
      await fs.promises.rename(keyPath, backupPath).catch(() => {})
      log.error(`加密密钥长度不正确，原文件已保留为 ${backupPath}，将生成新密钥`)
      return await generateAndSaveKey()
    }
    if (process.platform !== 'win32') {
      await fs.promises.chmod(keyPath, 0o600).catch(() => {})
    }
    return key
  } catch (error) {
    if (error.code === 'ENOENT') {
      log.info('加密密钥不存在，生成新密钥')
      return await generateAndSaveKey()
    }
    log.error('加载加密密钥失败:', error)
    throw error
  }
}

export async function initCrypto() {
  if (encryptionKey) return
  encryptionKey = await loadOrGenerateKey()
  log.info('加密模块初始化完成')
}

export function isCryptoReady() {
  return Boolean(encryptionKey)
}

export function encrypt(plaintext) {
  if (!encryptionKey) {
    throw new Error('加密模块未初始化')
  }
  if (!plaintext || typeof plaintext !== 'string') {
    return ''
  }

  try {
    const iv = crypto.randomBytes(IV_LENGTH)
    const cipher = crypto.createCipheriv(ALGORITHM, encryptionKey, iv)

    let encrypted = cipher.update(plaintext, 'utf8', 'base64')
    encrypted += cipher.final('base64')

    const authTag = cipher.getAuthTag()

    const combined = Buffer.concat([iv, authTag, Buffer.from(encrypted, 'base64')])

    return ENCRYPTED_PREFIX + combined.toString('base64')
  } catch (error) {
    log.error('加密失败:', error)
    throw error
  }
}

export function decrypt(ciphertext) {
  if (!encryptionKey) {
    throw new Error('加密模块未初始化')
  }
  if (!ciphertext || typeof ciphertext !== 'string') {
    return ''
  }

  if (!ciphertext.startsWith(ENCRYPTED_PREFIX)) {
    return ciphertext
  }

  try {
    const encryptedData = ciphertext.slice(ENCRYPTED_PREFIX.length)
    const combined = Buffer.from(encryptedData, 'base64')

    const iv = combined.subarray(0, IV_LENGTH)
    const authTag = combined.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH)
    const encrypted = combined.subarray(IV_LENGTH + AUTH_TAG_LENGTH)

    const decipher = crypto.createDecipheriv(ALGORITHM, encryptionKey, iv)
    decipher.setAuthTag(authTag)

    let decrypted = decipher.update(encrypted, undefined, 'utf8')
    decrypted += decipher.final('utf8')

    return decrypted
  } catch (error) {
    decryptFailures += 1
    log.error('解密失败:', error)
    return ''
  }
}

export function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_PREFIX)
}

// 本地完整性校验（快照清单等）复用同一把 .dbkey；签名不离开本机
export function signHmacSha256(value) {
  if (!encryptionKey) {
    throw new Error('加密模块未初始化')
  }
  return crypto.createHmac('sha256', encryptionKey).update(String(value), 'utf8').digest('base64')
}

export function verifyHmacSha256(value, signature) {
  if (!encryptionKey) {
    throw new Error('加密模块未初始化')
  }
  const provided = Buffer.from(String(signature || ''), 'base64')
  if (provided.length !== 32) return false
  const expected = Buffer.from(signHmacSha256(value), 'base64')
  return crypto.timingSafeEqual(provided, expected)
}

export function encryptDbPassword(password) {
  if (!password) return ''
  if (isEncrypted(password)) return password
  return encrypt(password)
}

export function decryptDbPassword(password) {
  if (!password) return ''
  if (!isEncrypted(password)) return password
  return decrypt(password)
}
