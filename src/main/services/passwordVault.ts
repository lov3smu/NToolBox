import path from 'path'
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import { app } from 'electron'
import { log } from '../utils'
import { decrypt } from '../utils/crypto'
import { writeFileAtomic, readJsonWithBackup } from '../utils/atomicFile'
import {
  PASSWORD_MASK,
  PASSWORD_VAULT_ERRORS,
  PASSWORD_VAULT_VERSION,
  MAX_GROUP_NAME_LENGTH,
  MAX_GROUP_NOTES_LENGTH,
  MAX_MASTER_PASSWORD_LENGTH,
  MIN_MASTER_PASSWORD_LENGTH,
  normalizePasswordEntry,
  normalizePasswordGroup,
  normalizePasswordVault
} from '../../shared/passwordVault'

const VAULT_FILE = 'password-vault.json'
const ENVELOPE_VERSION = 2
const VAULT_CIPHER_PREFIX = 'v2:'
const KDF_KEY_LENGTH = 64
const VAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000

let writeQueue = Promise.resolve()
let vaultUnlocked = false
// 仅在解锁期间保存在内存里的保险库文件密钥；锁定时清零
let vaultKey = null
let vaultLastAccessAt = 0
let vaultIdleTimer = null

function normalizeAuth(raw) {
  if (!raw || typeof raw !== 'object') return null
  const salt = typeof raw.salt === 'string' ? raw.salt : ''
  const hash = typeof raw.hash === 'string' ? raw.hash : ''
  return salt && hash ? { salt, hash } : null
}

function deriveMasterMaterial(password, saltBase64) {
  const derived = scryptSync(password, Buffer.from(saltBase64, 'base64'), KDF_KEY_LENGTH)
  return { key: derived.subarray(0, 32), verifier: derived.subarray(32, 64) }
}

function hashMasterPassword(password, saltBase64) {
  return scryptSync(password, Buffer.from(saltBase64, 'base64'), 32).toString('base64')
}

function verifyLegacyMasterPassword(password, auth) {
  const expected = Buffer.from(auth.hash, 'base64')
  const actual = Buffer.from(hashMasterPassword(password, auth.salt), 'base64')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

function verifyVaultMasterPassword(password, auth) {
  const { verifier } = deriveMasterMaterial(password, auth.salt)
  const expected = Buffer.from(auth.hash, 'base64')
  return expected.length === verifier.length && timingSafeEqual(expected, verifier)
}

function isV2Envelope(data) {
  return (
    data?.envelopeVersion === ENVELOPE_VERSION &&
    data?.kdf?.algorithm === 'scrypt' &&
    typeof data.kdf.salt === 'string' &&
    typeof data.cipher === 'string'
  )
}

function encryptVaultWithKey(plaintext, key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return VAULT_CIPHER_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
}

function decryptVaultWithKey(ciphertext, key) {
  if (typeof ciphertext !== 'string' || !ciphertext.startsWith(VAULT_CIPHER_PREFIX)) return ''
  const combined = Buffer.from(ciphertext.slice(VAULT_CIPHER_PREFIX.length), 'base64')
  if (combined.length < 28) return ''
  const iv = combined.subarray(0, 12)
  const authTag = combined.subarray(12, 28)
  const encrypted = combined.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(authTag)
  try {
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  } catch {
    return ''
  }
}

function vaultUnavailableError(cause) {
  const error = new (globalThis as any).Error(PASSWORD_VAULT_ERRORS.VAULT_UNAVAILABLE, { cause })
  ;(error as any).code = PASSWORD_VAULT_ERRORS.VAULT_UNAVAILABLE
  return error
}

function clearVaultKey() {
  if (vaultKey) vaultKey.fill(0)
  vaultKey = null
}

function clearVaultIdleTimer() {
  clearTimeout(vaultIdleTimer)
  vaultIdleTimer = null
}

function lockVaultSession() {
  vaultUnlocked = false
  vaultLastAccessAt = 0
  clearVaultIdleTimer()
  clearVaultKey()
}

function scheduleVaultIdleLock() {
  clearVaultIdleTimer()
  vaultIdleTimer = setTimeout(() => {
    vaultIdleTimer = null
    lockVaultSession()
  }, VAULT_IDLE_TIMEOUT_MS)
  vaultIdleTimer.unref?.()
}

function startVaultSession() {
  vaultUnlocked = true
  vaultLastAccessAt = Date.now()
  scheduleVaultIdleLock()
}

function touchVaultSession() {
  if (!vaultUnlocked) return
  vaultLastAccessAt = Date.now()
  scheduleVaultIdleLock()
}

function isVaultSessionActive() {
  if (!vaultUnlocked) return false
  if (Date.now() - vaultLastAccessAt > VAULT_IDLE_TIMEOUT_MS) {
    lockVaultSession()
    return false
  }
  return true
}

function validateNewMasterPassword(password) {
  if (typeof password !== 'string' || !password) return PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_REQUIRED
  if (password.length < MIN_MASTER_PASSWORD_LENGTH) return PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_TOO_SHORT
  if (password.length > MAX_MASTER_PASSWORD_LENGTH) return PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_TOO_LONG
  return null
}

function lockedState(initialized) {
  return { success: true, initialized, locked: true, groups: [], entries: [] }
}

function getVaultPath() {
  return path.join(app.getPath('userData'), VAULT_FILE)
}

function withWriteLock(task) {
  const run = writeQueue.then(task, task)
  writeQueue = run.catch(() => {})
  return run
}

function emptyVault() {
  return { version: PASSWORD_VAULT_VERSION, groups: [], entries: [] }
}

async function readVaultEnvelope() {
  try {
    const { data, recovered } = await readJsonWithBackup(getVaultPath())
    if (recovered) log.warn('密码保险库从备份文件恢复')
    return { data, recovered }
  } catch (error) {
    if ((error as any).code === 'ENOENT') return { data: null, recovered: false }
    log.error('读取密码保险库失败:', error)
    throw error
  }
}

async function loadVaultData() {
  const { data } = await readVaultEnvelope()
  const auth = normalizeAuth(data?.auth)
  if (!data) return { vault: emptyVault(), auth: null, legacy: false }

  if (isV2Envelope(data)) {
    if (!vaultKey) throw vaultUnavailableError(new (globalThis as any).Error('密码保险库尚未解锁'))
    let plaintext
    try {
      plaintext = decryptVaultWithKey(data.cipher, vaultKey)
    } catch (error) {
      throw vaultUnavailableError(error)
    }
    if (!plaintext) throw vaultUnavailableError(new (globalThis as any).Error('密码保险库解密失败'))
    try {
      return { vault: normalizePasswordVault(JSON.parse(plaintext)), auth, legacy: false }
    } catch (error) {
      throw vaultUnavailableError(error)
    }
  }

  if (typeof data.cipher === 'string') {
    const plaintext = decrypt(data.cipher)
    if (!plaintext) throw vaultUnavailableError(new (globalThis as any).Error('密码保险库解密失败'))
    try {
      return { vault: normalizePasswordVault(JSON.parse(plaintext)), auth, legacy: true }
    } catch (error) {
      throw vaultUnavailableError(error)
    }
  }

  return { vault: normalizePasswordVault(data), auth, legacy: true }
}

async function persistVault(vault, auth) {
  if (!vaultKey) throw vaultUnavailableError(new (globalThis as any).Error('密码保险库尚未解锁'))
  const envelope = {
    envelopeVersion: ENVELOPE_VERSION,
    kdf: { algorithm: 'scrypt', salt: auth.salt },
    auth,
    cipher: encryptVaultWithKey(JSON.stringify(vault), vaultKey)
  }
  await writeFileAtomic(getVaultPath(), JSON.stringify(envelope, null, 2))
}

function toPublicState(vault) {
  return {
    groups: vault.groups.map((group) => ({
      id: group.id,
      parentId: group.parentId,
      name: group.name,
      notes: group.notes,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt
    })),
    entries: vault.entries.map((entry) => ({
      id: entry.id,
      groupId: entry.groupId,
      title: entry.title,
      username: entry.username,
      password: entry.password ? PASSWORD_MASK : '',
      hasPassword: Boolean(entry.password),
      url: entry.url,
      tags: [...entry.tags],
      notes: entry.notes,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt
    }))
  }
}

export async function getPasswordVaultState() {
  const { data } = await readVaultEnvelope()
  const auth = normalizeAuth(data?.auth)
  if (!auth) return lockedState(false)
  if (!isVaultSessionActive()) return lockedState(true)
  const { vault } = await loadVaultData()
  touchVaultSession()
  return { success: true, initialized: true, locked: false, ...toPublicState(vault) }
}

export async function setPasswordVaultMasterPassword(password) {
  return withWriteLock(async () => {
    const invalid = validateNewMasterPassword(password)
    if (invalid) return { success: false, error: invalid }
    // 先检查文件中的凭据，避免对已初始化但处于锁定状态的保险库触发解密
    const { data } = await readVaultEnvelope()
    if (normalizeAuth(data?.auth)) {
      return { success: false, error: PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_ALREADY_SET }
    }
    const { vault } = await loadVaultData()

    const salt = randomBytes(16).toString('base64')
    const { key, verifier } = deriveMasterMaterial(password, salt)
    const nextAuth = { salt, hash: verifier.toString('base64') }
    clearVaultKey()
    vaultKey = Buffer.from(key)
    try {
      await persistVault(vault, nextAuth)
    } catch (error) {
      clearVaultKey()
      throw error
    }
    startVaultSession()
    return { success: true, initialized: true, locked: false, ...toPublicState(vault) }
  })
}

export async function unlockPasswordVault(password) {
  if (typeof password !== 'string' || !password) {
    return { success: false, error: PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_REQUIRED }
  }
  const { data } = await readVaultEnvelope()
  const auth = normalizeAuth(data?.auth)
  if (!auth) return { success: false, error: PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_NOT_SET }

  if (isV2Envelope(data)) {
    if (!verifyVaultMasterPassword(password, auth)) {
      return { success: false, error: PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_INCORRECT }
    }
    clearVaultKey()
    vaultKey = Buffer.from(deriveMasterMaterial(password, auth.salt).key)
    let vault
    try {
      vault = (await loadVaultData()).vault
    } catch (error) {
      clearVaultKey()
      throw error
    }
    startVaultSession()
    return { success: true, initialized: true, locked: false, ...toPublicState(vault) }
  }

  if (!verifyLegacyMasterPassword(password, auth)) {
    return { success: false, error: PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_INCORRECT }
  }
  const plaintext = typeof data.cipher === 'string' ? decrypt(data.cipher) : ''
  if (typeof data.cipher === 'string' && !plaintext) {
    throw vaultUnavailableError(new (globalThis as any).Error('密码保险库解密失败'))
  }
  let vault
  try {
    vault = normalizePasswordVault(plaintext ? JSON.parse(plaintext) : data)
  } catch (error) {
    throw vaultUnavailableError(error)
  }

  const salt = randomBytes(16).toString('base64')
  const { key, verifier } = deriveMasterMaterial(password, salt)
  clearVaultKey()
  vaultKey = Buffer.from(key)
  try {
    await persistVault(vault, { salt, hash: verifier.toString('base64') })
  } catch (error) {
    clearVaultKey()
    throw error
  }
  startVaultSession()
  return { success: true, initialized: true, locked: false, ...toPublicState(vault) }
}

export function lockPasswordVault() {
  lockVaultSession()
  return { success: true }
}

export function isPasswordVaultUnlocked() {
  return isVaultSessionActive()
}

export async function getPasswordVaultEntryIndex() {
  if (!isVaultSessionActive()) return []
  const { vault } = await loadVaultData()
  touchVaultSession()
  return vault.entries.map((entry) => ({ id: entry.id, title: entry.title, groupId: entry.groupId }))
}

export async function getPasswordVaultEntrySecret(id) {
  if (!isVaultSessionActive()) return null
  const { vault } = await loadVaultData()
  touchVaultSession()
  const entry = vault.entries.find((item) => item.id === id)
  return entry ? entry.password : null
}

export async function savePasswordGroup(input: any = {}) {
  return withWriteLock(async () => {
    if (!isVaultSessionActive()) return { success: false, error: PASSWORD_VAULT_ERRORS.VAULT_LOCKED }
    const { vault, auth } = await loadVaultData()
    const name = String(input?.name ?? '')
      .trim()
      .slice(0, MAX_GROUP_NAME_LENGTH)
    if (!name) return { success: false, error: PASSWORD_VAULT_ERRORS.GROUP_NAME_REQUIRED }
    const notes = String(input?.notes ?? '')
      .trim()
      .slice(0, MAX_GROUP_NOTES_LENGTH)

    const id = typeof input?.id === 'string' ? input.id.trim() : ''
    const duplicated = vault.groups.some((group) => group.id !== id && group.name.toLowerCase() === name.toLowerCase())
    if (duplicated) return { success: false, error: PASSWORD_VAULT_ERRORS.GROUP_NAME_DUPLICATE }

    let parentId = null
    if (input?.parentId !== undefined) {
      parentId = typeof input.parentId === 'string' && input.parentId.trim() ? input.parentId.trim() : null
      if (parentId) {
        if (!vault.groups.some((group) => group.id === parentId)) {
          return { success: false, error: PASSWORD_VAULT_ERRORS.GROUP_NOT_FOUND }
        }
        if (id) {
          const seen = new Set<any>()
          let cursor = parentId
          while (cursor && !seen.has(cursor)) {
            if (cursor === id) return { success: false, error: PASSWORD_VAULT_ERRORS.GROUP_NOT_FOUND }
            seen.add(cursor)
            cursor = vault.groups.find((group) => group.id === cursor)?.parentId || null
          }
        }
      }
    }

    const now = new Date().toISOString()
    let groupId = id
    if (id) {
      const group = vault.groups.find((item) => item.id === id)
      if (!group) return { success: false, error: PASSWORD_VAULT_ERRORS.GROUP_NOT_FOUND }
      group.name = name
      group.notes = notes
      if (input?.parentId !== undefined) group.parentId = parentId
      group.updatedAt = now
    } else {
      const group = normalizePasswordGroup({ name, notes, parentId, createdAt: now, updatedAt: now })
      groupId = group.id
      vault.groups.push(group)
    }

    await persistVault(vault, auth)
    touchVaultSession()
    return { success: true, id: groupId, ...toPublicState(vault) }
  })
}

export async function deletePasswordGroup(id) {
  return withWriteLock(async () => {
    if (!isVaultSessionActive()) return { success: false, error: PASSWORD_VAULT_ERRORS.VAULT_LOCKED }
    const { vault, auth } = await loadVaultData()
    const index = vault.groups.findIndex((group) => group.id === id)
    if (index === -1) return { success: false, error: PASSWORD_VAULT_ERRORS.GROUP_NOT_FOUND }

    const [removed] = vault.groups.splice(index, 1)
    const now = new Date().toISOString()
    for (const group of vault.groups) {
      if (group.parentId !== removed.id) continue
      group.parentId = removed.parentId || null
      group.updatedAt = now
    }
    for (const entry of vault.entries) {
      if (entry.groupId === removed.id) {
        entry.groupId = null
        entry.updatedAt = now
      }
    }

    await persistVault(vault, auth)
    touchVaultSession()
    return { success: true, ...toPublicState(vault) }
  })
}

export async function savePasswordEntry(input: any = {}) {
  return withWriteLock(async () => {
    if (!isVaultSessionActive()) return { success: false, error: PASSWORD_VAULT_ERRORS.VAULT_LOCKED }
    const { vault, auth } = await loadVaultData()
    const title = String(input?.title ?? '').trim()
    if (!title) return { success: false, error: PASSWORD_VAULT_ERRORS.ENTRY_TITLE_REQUIRED }

    const requestedGroupId = typeof input?.groupId === 'string' ? input.groupId.trim() : ''
    const groupId =
      requestedGroupId && vault.groups.some((group) => group.id === requestedGroupId) ? requestedGroupId : null
    let id = typeof input?.id === 'string' ? input.id.trim() : ''
    const now = new Date().toISOString()
    const passwordInput = typeof input?.password === 'string' ? input.password : ''

    const draft = {
      ...input,
      groupId,
      title,
      createdAt: now,
      updatedAt: now
    }

    if (id) {
      const entry = vault.entries.find((item) => item.id === id)
      if (!entry) return { success: false, error: PASSWORD_VAULT_ERRORS.ENTRY_NOT_FOUND }
      const normalized = normalizePasswordEntry({ ...draft, id, createdAt: entry.createdAt }, now)
      normalized.password = !passwordInput || passwordInput === PASSWORD_MASK ? entry.password : passwordInput
      Object.assign(entry, normalized)
    } else {
      const normalized = normalizePasswordEntry(draft, now)
      normalized.password = passwordInput
      vault.entries.push(normalized)
      id = normalized.id
    }

    await persistVault(vault, auth)
    touchVaultSession()
    return { success: true, id, ...toPublicState(vault) }
  })
}

export async function deletePasswordEntry(id) {
  return withWriteLock(async () => {
    if (!isVaultSessionActive()) return { success: false, error: PASSWORD_VAULT_ERRORS.VAULT_LOCKED }
    const { vault, auth } = await loadVaultData()
    const index = vault.entries.findIndex((entry) => entry.id === id)
    if (index === -1) return { success: false, error: PASSWORD_VAULT_ERRORS.ENTRY_NOT_FOUND }

    vault.entries.splice(index, 1)
    await persistVault(vault, auth)
    touchVaultSession()
    return { success: true, ...toPublicState(vault) }
  })
}

export async function revealPasswordEntry(id) {
  if (!isVaultSessionActive()) return { success: false, error: PASSWORD_VAULT_ERRORS.VAULT_LOCKED }
  const { vault } = await loadVaultData()
  touchVaultSession()
  const entry = vault.entries.find((item) => item.id === id)
  if (!entry) return { success: false, error: PASSWORD_VAULT_ERRORS.ENTRY_NOT_FOUND }
  return { success: true, password: entry.password }
}
