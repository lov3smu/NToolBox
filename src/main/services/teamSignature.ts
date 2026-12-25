import crypto from 'node:crypto'

// 团队资源与托管配置共用 Ed25519 签名格式；这里只做纯校验，便于独立测试。
export function verifyTeamSignaturePayload(payload, signature, publicKey) {
  try {
    return crypto.verify(
      null,
      Buffer.from(String(payload || ''), 'utf8'),
      publicKey,
      Buffer.from(signature?.value || '', 'base64')
    )
  } catch {
    return false
  }
}
