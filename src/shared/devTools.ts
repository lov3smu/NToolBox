export const DEV_TOOL_MAX_INPUT = 200000
export const DEV_TOOL_MAX_IDENTIFIERS = 50

export const HASH_ALGORITHMS = Object.freeze([
  { id: 'sha1', label: 'SHA-1', webCrypto: 'SHA-1' },
  { id: 'sha256', label: 'SHA-256', webCrypto: 'SHA-256' },
  { id: 'sha384', label: 'SHA-384', webCrypto: 'SHA-384' },
  { id: 'sha512', label: 'SHA-512', webCrypto: 'SHA-512' }
])

export const HASH_ALGORITHM_IDS = Object.freeze(HASH_ALGORITHMS.map((item) => item.id))
export const HASH_OUTPUT_ENCODINGS = Object.freeze(['hex', 'base64'])
export const IDENTIFIER_FORMATS = Object.freeze(['uuid', 'ulid'])
export const COLOR_SCALE_STEPS = Object.freeze([50, 100, 200, 300, 400, 500, 600, 700, 800, 900])
export const CSS_SNIPPET_KINDS = Object.freeze(['gradient', 'shadow', 'glass', 'radius'])
export const DEV_TOOLBOX_TAB_IDS = Object.freeze(['jwt', 'hash', 'uuid', 'color', 'css'])

const JWT_ALGS = Object.freeze({
  HS256: 'SHA-256',
  HS384: 'SHA-384',
  HS512: 'SHA-512'
})

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB_COLOR = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*([01]?(?:\.\d+)?)\s*)?\)$/i
const HSL_COLOR =
  /^hsla?\(\s*(-?\d{1,3}(?:\.\d+)?)(?:deg)?\s*[, ]\s*(\d{1,3}(?:\.\d+)?)%\s*[, ]\s*(\d{1,3}(?:\.\d+)?)%\s*(?:[,/]\s*([01]?(?:\.\d+)?)\s*)?\)$/i
const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/
const BASE64_URL_PATTERN = /^[A-Za-z0-9_-]*$/
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export interface ColorInfo {
  ok: boolean
  error?: string
  r?: number
  g?: number
  b?: number
  a?: number
  hex?: string
  hex8?: string
  alphaHex?: string
  rgb?: string
  rgba?: string
  hsl?: string
  hsla?: string
  css?: string
  h?: number
  s?: number
  l?: number
}

export type ColorParseResult = ColorInfo

export interface CssSnippetResponse {
  ok: boolean
  error?: string
  kind?: string
  css?: string
  declaration?: string
  style?: Record<string, string>
}

function clampByte(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.min(255, Math.max(0, Math.round(number)))
}

function clampAlpha(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 1
  return Math.min(1, Math.max(0, number))
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function toHex(value) {
  return clampByte(value).toString(16).padStart(2, '0')
}

function bytesToBase64(bytes) {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return globalThis.btoa(binary)
}

function base64ToBytes(value) {
  const compact = String(value || '')
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const padded = compact + '='.repeat((4 - (compact.length % 4)) % 4)
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(padded)) return null
  let binary
  try {
    binary = globalThis.atob(padded)
  } catch {
    return null
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function base64UrlEncode(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''))
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlDecode(segment) {
  if (!BASE64_URL_PATTERN.test(segment)) return { ok: false }
  const bytes = base64ToBytes(segment)
  if (!bytes) return { ok: false }
  try {
    return { ok: true, value: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  } catch {
    return { ok: false }
  }
}

function getSubtle() {
  return globalThis.crypto?.subtle || null
}

function normalizeAlgorithm(value) {
  const key = String(value || 'sha256')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, '')
  return HASH_ALGORITHMS.find((item) => item.id === key) || null
}

export function decodeJwt(token, now = Date.now()) {
  const source = typeof token === 'string' ? token.trim() : ''
  if (!source) return { ok: false, error: '请输入 JWT Token' }
  if (source.length > 16384) return { ok: false, error: 'JWT Token 过长' }
  if (!JWT_PATTERN.test(source)) return { ok: false, error: 'JWT 格式无效，应为 header.payload.signature 三段' }
  const [headerPart, payloadPart, signaturePart = ''] = source.split('.')
  const headerText = base64UrlDecode(headerPart)
  const payloadText = base64UrlDecode(payloadPart)
  if (!headerText.ok || !payloadText.ok) return { ok: false, error: 'JWT 解码失败，存在无效的 Base64URL 片段' }
  let header
  let payload
  try {
    header = JSON.parse(headerText.value)
    payload = JSON.parse(payloadText.value)
  } catch {
    return { ok: false, error: 'JWT 内容不是有效的 JSON' }
  }
  if (!header || typeof header !== 'object' || Array.isArray(header) || typeof header.alg !== 'string') {
    return { ok: false, error: 'JWT Header 缺少 alg 字段' }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'JWT Payload 必须是 JSON 对象' }
  }

  const expiresAtMs = typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : null
  const issuedAtMs = typeof payload.iat === 'number' && Number.isFinite(payload.iat) ? payload.iat * 1000 : null
  const notBeforeMs = typeof payload.nbf === 'number' && Number.isFinite(payload.nbf) ? payload.nbf * 1000 : null
  const expired = expiresAtMs === null ? null : expiresAtMs <= now
  const notYetValid = notBeforeMs === null ? false : notBeforeMs > now
  const status =
    expired === true ? 'expired' : notYetValid ? 'not-yet-valid' : expired === false ? 'valid' : 'no-expiry'

  return {
    ok: true,
    algorithm: header.alg,
    type: typeof header.typ === 'string' ? header.typ : '',
    header,
    payload,
    expired,
    notYetValid,
    status,
    expiresAt: expiresAtMs === null ? '' : new Date(expiresAtMs).toISOString(),
    issuedAt: issuedAtMs === null ? '' : new Date(issuedAtMs).toISOString(),
    notBefore: notBeforeMs === null ? '' : new Date(notBeforeMs).toISOString(),
    unsigned: header.alg.toLowerCase() === 'none' || !signaturePart,
    claimCount: Object.keys(payload).length
  }
}

export async function verifyJwtHmac(token, secret) {
  const decoded = decodeJwt(token)
  if (!decoded.ok) return { ok: false, error: decoded.error }
  const keyText = typeof secret === 'string' ? secret : ''
  if (!keyText) return { ok: false, error: '请输入用于校验的密钥' }
  const algorithm = JWT_ALGS[decoded.algorithm]
  if (!algorithm) {
    return { ok: false, error: '仅支持 HS256 / HS384 / HS512 签名校验' }
  }
  const subtle = getSubtle()
  if (!subtle) return { ok: false, error: '当前环境不支持 Web Crypto' }
  const source = token.trim()
  const parts = source.split('.')
  const signature = parts[2] || ''
  if (!signature) return { ok: false, error: 'JWT 签名段为空' }
  const signatureBytes = base64ToBytes(signature)
  if (!signatureBytes) return { ok: false, error: 'JWT 签名段不是有效的 Base64URL' }
  try {
    const key = await subtle.importKey(
      'raw',
      new TextEncoder().encode(keyText),
      { name: 'HMAC', hash: algorithm },
      false,
      ['verify']
    )
    const valid = await subtle.verify('HMAC', key, signatureBytes, new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
    return { ok: true, valid: Boolean(valid), algorithm: decoded.algorithm, expired: decoded.expired }
  } catch (error) {
    return { ok: false, error: `签名校验失败：${error?.message || '未知错误'}` }
  }
}

export async function computeHash({ text = '', algorithm = 'sha256', secret = '', output = 'hex' } = {}) {
  if (typeof text !== 'string') return { ok: false, error: 'text 必须是字符串' }
  if (text.length > DEV_TOOL_MAX_INPUT) {
    return { ok: false, error: `text 超过上限（${DEV_TOOL_MAX_INPUT} 字符）` }
  }
  const normalized = normalizeAlgorithm(algorithm)
  if (!normalized) {
    return { ok: false, error: `algorithm 必须是 ${HASH_ALGORITHM_IDS.join('、')} 之一` }
  }
  const encoding = String(output || 'hex')
    .trim()
    .toLowerCase()
  if (!HASH_OUTPUT_ENCODINGS.includes(encoding)) {
    return { ok: false, error: `output 必须是 ${HASH_OUTPUT_ENCODINGS.join(' 或 ')}` }
  }
  const keyText = typeof secret === 'string' ? secret : ''
  const subtle = getSubtle()
  if (!subtle) return { ok: false, error: '当前环境不支持 Web Crypto' }
  const data = new TextEncoder().encode(text)
  try {
    let bytes
    if (keyText) {
      const key = await subtle.importKey(
        'raw',
        new TextEncoder().encode(keyText),
        { name: 'HMAC', hash: normalized.webCrypto },
        false,
        ['sign']
      )
      bytes = new Uint8Array(await subtle.sign('HMAC', key, data))
    } else {
      bytes = new Uint8Array(await subtle.digest(normalized.webCrypto, data))
    }
    const value =
      encoding === 'base64'
        ? bytesToBase64(bytes)
        : Array.from(bytes, (byte: number) => byte.toString(16).padStart(2, '0')).join('')
    return {
      ok: true,
      value,
      algorithm: normalized.id,
      algorithmLabel: normalized.label,
      mode: keyText ? 'hmac' : 'digest',
      encoding
    }
  } catch (error) {
    return { ok: false, error: `哈希计算失败：${error?.message || '未知错误'}` }
  }
}

function randomBytes(length) {
  const bytes = new Uint8Array(length)
  globalThis.crypto.getRandomValues(bytes)
  return bytes
}

function formatUuidV4(bytes: Uint8Array) {
  const hex = Array.from(bytes, (byte: number) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function formatUuidV4Upper(bytes: Uint8Array) {
  return formatUuidV4(bytes).toUpperCase()
}

function encodeUlidTime(time) {
  let remaining = Math.max(0, Math.floor(Number(time) || 0))
  const chars = new Array(10)
  for (let index = 9; index >= 0; index -= 1) {
    chars[index] = CROCKFORD[remaining % 32]
    remaining = Math.floor(remaining / 32)
  }
  return chars.join('')
}

function encodeUlidRandom(bytes) {
  let value = 0n
  for (const byte of bytes) value = (value << 8n) | BigInt(byte)
  let chars = ''
  for (let index = 0; index < 16; index += 1) {
    chars = CROCKFORD[Number(value & 31n)] + chars
    value >>= 5n
  }
  return chars
}

function incrementBytes(bytes) {
  for (let index = bytes.length - 1; index >= 0; index -= 1) {
    const next = bytes[index] + 1
    if (next <= 0xff) {
      bytes[index] = next
      return
    }
    bytes[index] = 0
  }
  return bytes
}

function buildUlidValues(count, now) {
  const timestamp = Math.max(0, Math.floor(Number.isFinite(Number(now)) ? Number(now) : Date.now()))
  const values = []
  let currentTimestamp = timestamp
  let randomPart = null
  for (let index = 0; index < count; index += 1) {
    if (randomPart === null || currentTimestamp !== timestamp) {
      currentTimestamp = timestamp + Math.floor(index / 1_000_000)
      randomPart = randomBytes(10)
    } else {
      incrementBytes(randomPart)
    }
    values.push(`${encodeUlidTime(currentTimestamp)}${encodeUlidRandom(randomPart)}`)
  }
  return values
}

export function generateUuids({ format = 'uuid', count = 1, uppercase = false, now = Date.now() } = {}) {
  const kind = String(format || 'uuid').toLowerCase()
  if (!IDENTIFIER_FORMATS.includes(kind)) {
    return { ok: false, error: `format 必须是 ${IDENTIFIER_FORMATS.join(' 或 ')}` }
  }
  const parsedCount = Number(count)
  if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > DEV_TOOL_MAX_IDENTIFIERS) {
    return { ok: false, error: `count 必须是 1-${DEV_TOOL_MAX_IDENTIFIERS} 之间的整数` }
  }
  if (kind === 'ulid') {
    return {
      ok: true,
      format: 'ulid',
      values: buildUlidValues(parsedCount, now)
    }
  }
  const values = []
  for (let index = 0; index < parsedCount; index += 1) {
    const bytes = randomBytes(16)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    values.push(uppercase ? formatUuidV4Upper(bytes) : formatUuidV4(bytes))
  }
  return { ok: true, format: 'uuid', values }
}

function rgbToHsl({ r, g, b }) {
  const red = r / 255
  const green = g / 255
  const blue = b / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const lightness = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l: Math.round(lightness * 100) }
  const delta = max - min
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  let hue
  if (max === red) hue = ((green - blue) / delta + (green < blue ? 6 : 0)) / 6
  else if (max === green) hue = ((blue - red) / delta + 2) / 6
  else hue = ((red - green) / delta + 4) / 6
  return { h: Math.round(hue * 360), s: Math.round(saturation * 100), l: Math.round(lightness * 100) }
}

function hslToRgb({ h, s, l }) {
  const hue = (((h % 360) + 360) % 360) / 360
  const saturation = Math.min(100, Math.max(0, s)) / 100
  const lightness = Math.min(100, Math.max(0, l)) / 100
  if (saturation === 0) {
    const value = Math.round(lightness * 255)
    return { r: value, g: value, b: value }
  }
  const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation
  const p = 2 * lightness - q
  const channel = (offset) => {
    let value = offset
    if (value < 0) value += 1
    if (value > 1) value -= 1
    if (value < 1 / 6) return p + (q - p) * 6 * value
    if (value < 1 / 2) return q
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6
    return p
  }
  return {
    r: Math.round(channel(hue + 1 / 3) * 255),
    g: Math.round(channel(hue) * 255),
    b: Math.round(channel(hue - 1 / 3) * 255)
  }
}

function buildColorInfo(rgbInput, alphaInput = 1): ColorInfo {
  const rgb = { r: clampByte(rgbInput.r), g: clampByte(rgbInput.g), b: clampByte(rgbInput.b) }
  const alpha = clampAlpha(alphaInput)
  const hsl = rgbToHsl(rgb)
  const baseHex = `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`
  const hex = alpha < 1 ? `${baseHex}${toHex(alpha * 255)}` : baseHex
  const rgbText = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
  const rgbaText = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.round(alpha * 1000) / 1000})`
  const hslText = `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`
  const hslaText = `hsla(${hsl.h}, ${hsl.s}%, ${hsl.l}%, ${Math.round(alpha * 1000) / 1000})`
  return {
    ok: true,
    r: rgb.r,
    g: rgb.g,
    b: rgb.b,
    a: alpha,
    hex: baseHex,
    hex8: `${baseHex}${toHex(alpha * 255)}`,
    alphaHex: hex,
    rgb: rgbText,
    rgba: rgbaText,
    hsl: hslText,
    hsla: hslaText,
    css: alpha < 1 ? rgbaText : baseHex,
    h: hsl.h,
    s: hsl.s,
    l: hsl.l
  }
}

export function parseColorValue(raw): ColorParseResult {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) return { ok: false, error: '请输入颜色值' }
  const hexMatch = text.match(HEX_COLOR)
  if (hexMatch) {
    let hex = hexMatch[1]
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split('')
        .map((char) => char + char)
        .join('')
    }
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
    return buildColorInfo({ r, g, b }, a)
  }
  const rgbMatch = text.match(RGB_COLOR)
  if (rgbMatch) {
    const channels = [rgbMatch[1], rgbMatch[2], rgbMatch[3]].map(Number)
    if (channels.some((channel) => channel > 255)) return { ok: false, error: 'RGB 通道必须在 0-255 之间' }
    const alpha = rgbMatch[4] === undefined ? 1 : clampAlpha(rgbMatch[4])
    return buildColorInfo({ r: channels[0], g: channels[1], b: channels[2] }, alpha)
  }
  const hslMatch = text.match(HSL_COLOR)
  if (hslMatch) {
    const h = Number(hslMatch[1])
    const s = Number(hslMatch[2])
    const l = Number(hslMatch[3])
    if (s > 100 || l > 100) return { ok: false, error: 'HSL 饱和度与亮度必须在 0-100 之间' }
    const rgb = hslToRgb({ h, s, l })
    const alpha = hslMatch[4] === undefined ? 1 : clampAlpha(hslMatch[4])
    return buildColorInfo(rgb, alpha)
  }
  return { ok: false, error: '无法识别颜色，请输入 HEX、RGB 或 HSL 格式' }
}

function buildPaletteRgb(h, s, lightness, alpha) {
  const lightnessPercent = clampNumber(lightness, 0, 100, 50)
  const saturationPercent = clampNumber(s, 0, 100, 0)
  return buildColorInfo(hslToRgb({ h, s: saturationPercent, l: lightnessPercent }), alpha)
}

export function buildColorPalette(input: string | ColorParseResult) {
  const parsed = typeof input === 'string' ? parseColorValue(input) : input
  if (!parsed?.ok) return { ok: false, error: parsed?.error || '无效的颜色' }
  const lightnessMap = {
    50: 96,
    100: 92,
    200: 84,
    300: 74,
    400: 62,
    500: parsed.l,
    600: Math.min(88, Math.max(0, parsed.l - 10)),
    700: Math.min(80, Math.max(0, parsed.l - 20)),
    800: Math.min(72, Math.max(0, parsed.l - 30)),
    900: Math.min(64, Math.max(0, parsed.l - 40))
  }
  const saturationScale = {
    50: 0.85,
    100: 0.85,
    200: 0.85,
    300: 0.85,
    400: 0.92,
    500: 1,
    600: 1,
    700: 1,
    800: 0.92,
    900: 0.85
  }
  const palette = COLOR_SCALE_STEPS.map((step) => {
    const lightness = lightnessMap[step]
    const saturation = Math.min(100, parsed.s * (saturationScale[step] || 1))
    const info = buildPaletteRgb(parsed.h, saturation, lightness, parsed.a)
    return { step, name: String(step), hex: info.hex, rgb: info.rgb, text: info.css }
  })
  return {
    ok: true,
    base: parsed,
    palette
  }
}

function requireCssColor(value, field, fallback): ColorParseResult {
  if (value === undefined || value === null || value === '') {
    return parseColorValue(fallback)
  }
  const parsed = parseColorValue(String(value))
  if (!parsed.ok) return { ok: false, error: `${field}: ${parsed.error}` }
  return parsed
}

function formatCssColor(color: ColorInfo, alphaOverride) {
  if (alphaOverride === undefined) return color.a < 1 ? color.rgba : color.hex
  const alpha = clampAlpha(alphaOverride)
  const base = `rgba(${color.r}, ${color.g}, ${color.b}, ${Math.round(alpha * 1000) / 1000})`
  return alpha >= 1 ? color.hex : base
}

export function buildCssSnippet(input: Record<string, unknown> = {}): CssSnippetResponse {
  const kind = String(input.kind || input.css_kind || 'gradient')
    .trim()
    .toLowerCase()
  if (!CSS_SNIPPET_KINDS.includes(kind)) {
    return { ok: false, error: `kind 必须是 ${CSS_SNIPPET_KINDS.join('、')} 之一` }
  }

  if (kind === 'gradient') {
    const from = requireCssColor(input.from, 'from', '#596bd4')
    if (!from.ok) return from
    const to = requireCssColor(input.to, 'to', '#22c55e')
    if (!to.ok) return to
    const angle = Math.round(clampNumber(input.angle, 0, 360, 135))
    const stops = [`${from.css} 0%`]
    if (input.via !== undefined && input.via !== null && input.via !== '') {
      const via = requireCssColor(input.via, 'via', from.css)
      if (!via.ok) return via
      stops.push(`${via.css} 50%`)
    }
    stops.push(`${to.css} 100%`)
    const value = `linear-gradient(${angle}deg, ${stops.join(', ')})`
    return {
      ok: true,
      kind,
      css: `background: ${value};`,
      declaration: `background: ${value};`,
      style: { background: value }
    }
  }

  if (kind === 'shadow') {
    const color = requireCssColor(input.color, 'color', 'rgba(0, 0, 0, 0.25)')
    if (!color.ok) return color
    const x = Math.round(clampNumber(input.x, -100, 100, 0))
    const y = Math.round(clampNumber(input.y, -100, 100, 8))
    const blur = Math.round(clampNumber(input.blur, 0, 200, 24))
    const spread = Math.round(clampNumber(input.spread, -100, 100, 0))
    const inset = input.inset === true || input.inset === 'true' ? 'inset ' : ''
    const value = `${inset}${x}px ${y}px ${blur}px ${spread}px ${formatCssColor(color, input.opacity === undefined ? undefined : Number(input.opacity))}`
    return {
      ok: true,
      kind,
      css: `box-shadow: ${value};`,
      declaration: `box-shadow: ${value};`,
      style: { boxShadow: value }
    }
  }

  if (kind === 'glass') {
    const color = requireCssColor(input.color, 'color', '#ffffff')
    if (!color.ok) return color
    const opacityPercent = clampNumber(input.opacity, 0, 100, 14)
    const blur = Math.round(clampNumber(input.blur, 0, 60, 16))
    const radius = Math.round(clampNumber(input.radius, 0, 200, 16))
    const borderOpacity = clampNumber(input.border_opacity ?? input.borderOpacity, 0, 1, 0.24)
    const background = formatCssColor(color, opacityPercent / 100)
    const borderColor = formatCssColor(color, borderOpacity)
    const declaration = `background: ${background};\nbackdrop-filter: blur(${blur}px);\n-webkit-backdrop-filter: blur(${blur}px);\nborder: 1px solid ${borderColor};\nborder-radius: ${radius}px;`
    return {
      ok: true,
      kind,
      css: declaration,
      declaration,
      style: {
        background,
        backdropFilter: `blur(${blur}px)`,
        WebkitBackdropFilter: `blur(${blur}px)`,
        border: `1px solid ${borderColor}`,
        borderRadius: `${radius}px`
      }
    }
  }

  const radius = Math.round(clampNumber(input.radius, 0, 200, 12))
  return {
    ok: true,
    kind: 'radius',
    css: `border-radius: ${radius}px;`,
    declaration: `border-radius: ${radius}px;`,
    style: { borderRadius: `${radius}px` }
  }
}

export function formatJwtSummary(decoded) {
  if (!decoded?.ok) return ''
  const lines = [
    `算法：${decoded.algorithm}`,
    `类型：${decoded.type || '未声明'}`,
    `状态：${decoded.status === 'expired' ? '已过期' : decoded.status === 'not-yet-valid' ? '尚未生效' : decoded.status === 'valid' ? '未过期' : '无过期时间'}`
  ]
  if (decoded.expiresAt) lines.push(`过期时间：${decoded.expiresAt}`)
  if (decoded.issuedAt) lines.push(`签发时间：${decoded.issuedAt}`)
  if (decoded.notBefore) lines.push(`生效时间：${decoded.notBefore}`)
  lines.push(
    '',
    'Header:',
    JSON.stringify(decoded.header, null, 2),
    '',
    'Payload:',
    JSON.stringify(decoded.payload, null, 2)
  )
  return lines.join('\n')
}

export function base64UrlDecodeText(segment) {
  const decoded = base64UrlDecode(segment)
  return decoded.ok ? decoded.value : ''
}

export function base64UrlEncodeText(text) {
  return base64UrlEncode(text)
}
