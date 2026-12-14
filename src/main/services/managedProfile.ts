import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { log } from '../utils'
import { writeFileAtomic } from '../utils/atomicFile'
import { getConfigPath } from '../utils/path'
import { netFetch } from './network'
import { verifyTeamSignaturePayload } from './teamSignature'
import {
  MANAGED_PROFILE_ERROR_CODES,
  MANAGED_PROFILE_MAX_BYTES,
  MANAGED_PROFILE_SIGNATURE_ALGORITHM,
  MANAGED_PROFILE_TYPE,
  MANAGED_PROFILE_VERSION,
  buildManagedProfileSignaturePayload,
  parseManagedProfile
} from '../../shared/managedProfile'

const FETCH_TIMEOUT_MS = 20000
const MAX_SOURCE_LENGTH = 2048
const MAX_REDIRECTS = 3

let activeProfile = null

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function cloneValue(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function normalizeSource(raw) {
  if (!isPlainObject(raw)) return null
  const kind = raw.kind === 'url' || raw.kind === 'file' ? raw.kind : ''
  const value = typeof raw.value === 'string' ? raw.value.trim().slice(0, MAX_SOURCE_LENGTH) : ''
  if (!kind || !value) return null
  return { kind, value }
}

// 托管配置会覆盖 AI 服务地址等策略，只允许 HTTPS；本机回环地址保留 http 以便内网自建服务
export function isAllowedManagedSourceUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:') return true
    if (url.protocol !== 'http:') return false
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
  } catch {
    return false
  }
}

function resolveFetchedUrl(location, base) {
  try {
    const next = new URL(location, base).href
    return isAllowedManagedSourceUrl(next) ? next : ''
  } catch {
    return ''
  }
}

export function getManagedProfilePath() {
  return path.join(path.dirname(getConfigPath()), 'managed-profile.json')
}

export function getManagedProfilePublicKeyPath() {
  return path.join(path.dirname(getConfigPath()), 'managed-profile.pub')
}

function parsePublicKey(text) {
  const value = String(text || '').trim()
  if (!value) return null
  try {
    return crypto.createPublicKey(value)
  } catch {
    // 也接受 base64(DER/SPKI)，方便通过环境变量或密钥管理系统注入
    try {
      return crypto.createPublicKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'spki' })
    } catch {
      return null
    }
  }
}

function loadManagedPublicKey() {
  const fromEnv = process.env.NTOOLBOX_MANAGED_PROFILE_PUBLIC_KEY
  if (typeof fromEnv === 'string' && fromEnv.trim()) return parsePublicKey(fromEnv)
  try {
    const text = fs.readFileSync(getManagedProfilePublicKeyPath(), 'utf8')
    return parsePublicKey(text)
  } catch (error) {
    if (error.code !== 'ENOENT') log.warn('读取托管配置公钥失败:', error.message)
    return null
  }
}

// 团队资源与托管配置共用同一个团队公钥（managed-profile.pub 或 NTOOLBOX_MANAGED_PROFILE_PUBLIC_KEY）。
export function verifyManagedPayloadSignature(payload, signature) {
  const publicKey = loadManagedPublicKey()
  if (!publicKey) return { ok: false, code: MANAGED_PROFILE_ERROR_CODES.SIGNATURE_KEY }
  const valid = verifyTeamSignaturePayload(payload, signature, publicKey)
  if (!valid) log.warn('校验团队签名失败')
  if (!valid) return { ok: false, code: MANAGED_PROFILE_ERROR_CODES.SIGNATURE }
  return {
    ok: true,
    algorithm: signature?.algorithm || MANAGED_PROFILE_SIGNATURE_ALGORITHM,
    keyId: signature?.keyId || ''
  }
}

// 有签名就必须验证通过；没有签名时保留旧行为，但在日志和界面状态中提示未签名。
function verifyManagedProfile(profile) {
  const signature = profile?.signature
  if (!signature) {
    log.warn('团队托管配置未签名，已按兼容模式加载；建议团队签名后再分发')
    return { ok: true, status: 'missing', algorithm: '', keyId: '' }
  }
  const publicKey = loadManagedPublicKey()
  if (!publicKey) {
    log.warn('托管配置带有签名，但本机没有可用的 managed-profile.pub 公钥')
    return { ok: false, code: MANAGED_PROFILE_ERROR_CODES.SIGNATURE_KEY }
  }
  const payload = buildManagedProfileSignaturePayload(profile)
  let valid = false
  try {
    valid = crypto.verify(null, Buffer.from(payload, 'utf8'), publicKey, Buffer.from(signature.value, 'base64'))
  } catch (error) {
    log.warn('校验托管配置签名失败:', error.message)
  }
  if (!valid) {
    return { ok: false, code: MANAGED_PROFILE_ERROR_CODES.SIGNATURE }
  }
  return { ok: true, status: 'verified', algorithm: signature.algorithm, keyId: signature.keyId || '' }
}

export function getManagedSettings() {
  return activeProfile?.settings || null
}

export function getManagedProfileInfo() {
  if (!activeProfile) return { active: false, path: getManagedProfilePath() }
  return {
    active: true,
    path: getManagedProfilePath(),
    name: activeProfile.name,
    owner: activeProfile.owner,
    description: activeProfile.description,
    updatedAt: activeProfile.updatedAt,
    appliedAt: activeProfile.appliedAt,
    source: activeProfile.source ? { ...activeProfile.source } : null,
    paths: [...activeProfile.paths],
    signature: activeProfile.signatureStatus || 'missing'
  }
}

export function parseVerifiedManagedProfile(raw) {
  const parsed: any = parseManagedProfile(raw)
  if (!parsed.ok) return parsed
  const verification = verifyManagedProfile(parsed.profile)
  if (!verification.ok) return { ok: false, code: verification.code }
  return { ...parsed, signatureStatus: verification.status }
}

function toActiveProfile(stored) {
  const parsed: any = parseVerifiedManagedProfile(stored)
  if (!parsed.ok) return null
  return {
    ...parsed.profile,
    signatureStatus: parsed.signatureStatus,
    appliedAt: typeof stored.applied_at === 'string' ? stored.applied_at : '',
    source: normalizeSource(stored.source),
    restore: isPlainObject(stored.restore) ? cloneValue(stored.restore) : {}
  }
}

export async function readManagedProfileFile() {
  const filePath = getManagedProfilePath()
  let text
  try {
    const stat = await fs.promises.stat(filePath)
    if (!stat.isFile()) return { ok: false, code: 'read' }
    if (stat.size > MANAGED_PROFILE_MAX_BYTES) return { ok: false, code: 'size' }
    text = await fs.promises.readFile(filePath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return { ok: false, code: 'missing' }
    log.warn('读取团队托管配置失败:', error.message)
    return { ok: false, code: 'read' }
  }

  try {
    const stored = JSON.parse(text)
    if (!isPlainObject(stored)) return { ok: false, code: 'format' }
    return { ok: true, stored }
  } catch {
    return { ok: false, code: 'format' }
  }
}

export async function initManagedProfile() {
  const loaded = await readManagedProfileFile()
  if (!loaded.ok) {
    if (loaded.code !== 'missing') log.warn('团队托管配置无效，已忽略:', loaded.code)
    activeProfile = null
    return null
  }
  activeProfile = toActiveProfile(loaded.stored)
  if (!activeProfile) {
    log.warn('团队托管配置解析失败，已忽略')
    return null
  }
  log.info(`已加载团队托管配置：${activeProfile.name}`)
  return getManagedProfileInfo()
}

export async function writeManagedProfileFile(stored) {
  const payload = {
    type: MANAGED_PROFILE_TYPE,
    version: MANAGED_PROFILE_VERSION,
    name: stored?.name,
    owner: stored?.owner,
    description: stored?.description,
    updated_at: stored?.updated_at,
    applied_at: typeof stored?.applied_at === 'string' ? stored.applied_at : '',
    source: normalizeSource(stored?.source),
    settings: stored?.settings,
    signature: stored?.signature,
    restore: isPlainObject(stored?.restore) ? cloneValue(stored.restore) : {}
  }
  const parsed: any = parseManagedProfile(payload)
  if (!parsed.ok) return { success: false, code: parsed.code }
  if (parsed.profile.signature) {
    const verification = verifyManagedProfile(parsed.profile)
    if (!verification.ok) return { success: false, code: verification.code }
  }
  const normalized = {
    type: MANAGED_PROFILE_TYPE,
    version: MANAGED_PROFILE_VERSION,
    name: parsed.profile.name,
    owner: parsed.profile.owner,
    description: parsed.profile.description,
    updated_at: parsed.profile.updatedAt,
    applied_at: payload.applied_at,
    source: payload.source,
    settings: parsed.profile.settings,
    signature: parsed.profile.signature,
    restore: payload.restore
  }
  try {
    await writeFileAtomic(getManagedProfilePath(), JSON.stringify(normalized, null, 2), 'utf8')
    activeProfile = toActiveProfile(normalized)
    return { success: true, info: getManagedProfileInfo() }
  } catch (error) {
    log.error('保存团队托管配置失败:', error)
    return { success: false, code: 'read' }
  }
}

export async function removeManagedProfileFile() {
  activeProfile = null
  try {
    await fs.promises.rm(getManagedProfilePath(), { force: true })
  } catch (error) {
    log.warn('删除团队托管配置失败:', error.message)
  }
}

export async function readManagedProfileFilePreview(filePath) {
  try {
    const stat = await fs.promises.stat(filePath)
    if (!stat.isFile()) return { success: false, code: 'read' }
    if (stat.size > MANAGED_PROFILE_MAX_BYTES) return { success: false, code: 'size' }
    const text = await fs.promises.readFile(filePath, 'utf8')
    const parsed: any = parseVerifiedManagedProfile(text)
    if (!parsed.ok) return { success: false, code: parsed.code }
    return {
      success: true,
      raw: text,
      profile: parsed.profile,
      signature: parsed.signatureStatus,
      source: { kind: 'file', value: filePath }
    }
  } catch (error) {
    log.warn('读取团队托管配置失败:', error.message)
    return { success: false, code: 'read' }
  }
}

export async function fetchManagedProfileText(url) {
  let target = typeof url === 'string' ? url.trim() : ''
  if (!isAllowedManagedSourceUrl(target)) return { success: false, code: 'url' }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    for (let hop = 0; ; hop += 1) {
      const response = await netFetch(target, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
        redirect: 'manual'
      })
      let finalUrl
      try {
        finalUrl = new URL(response.url).href
      } catch {
        return { success: false, code: 'network' }
      }
      if (!isAllowedManagedSourceUrl(finalUrl)) return { success: false, code: 'url' }

      const location = response.headers?.get?.('location')
      if (response.status >= 300 && response.status < 400 && location) {
        if (hop >= MAX_REDIRECTS) return { success: false, code: 'network' }
        target = resolveFetchedUrl(location, finalUrl)
        if (!target) return { success: false, code: 'url' }
        continue
      }

      if (!response.ok) return { success: false, code: 'network' }
      const declared = Number(response.headers?.get?.('content-length') || 0)
      if (declared > MANAGED_PROFILE_MAX_BYTES) return { success: false, code: 'size' }
      const text = await response.text()
      if (text.length > MANAGED_PROFILE_MAX_BYTES) return { success: false, code: 'size' }
      return { success: true, text }
    }
  } catch (error) {
    log.warn('下载团队托管配置失败:', error.message)
    return { success: false, code: 'network' }
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchManagedProfilePreview(url) {
  const target = typeof url === 'string' ? url.trim() : ''
  const fetched = await fetchManagedProfileText(target)
  if (!fetched.success) return fetched
  const parsed: any = parseVerifiedManagedProfile(fetched.text)
  if (!parsed.ok) return { success: false, code: parsed.code }
  return {
    success: true,
    raw: fetched.text,
    profile: parsed.profile,
    signature: parsed.signatureStatus,
    source: { kind: 'url', value: target.slice(0, MAX_SOURCE_LENGTH) }
  }
}
