import { normalizeAiMaxAttachments, normalizeAiMaxImageMb, normalizeAiMaxTextKb } from '../../../shared/aiBehavior.js'

const BASE64_OVERHEAD = 1.4

export function resolveAttachmentLimits(config) {
  return {
    maxCount: normalizeAiMaxAttachments(config?.ai?.attachments?.max_count),
    maxImageChars: Math.floor(
      normalizeAiMaxImageMb(config?.ai?.attachments?.max_image_mb) * 1024 * 1024 * BASE64_OVERHEAD
    ),
    maxTextChars: normalizeAiMaxTextKb(config?.ai?.attachments?.max_text_kb) * 1024
  }
}

export function sanitizeSessionAttachments(session, config) {
  if (!session || typeof session !== 'object' || !Array.isArray(session.messages)) return session
  const limits = resolveAttachmentLimits(config)
  let sessionChanged = false
  const messages = session.messages.map((message) => {
    if (!message || typeof message !== 'object' || !Array.isArray(message.attachments) || !message.attachments.length) {
      return message
    }
    let messageChanged = message.attachments.length > limits.maxCount
    const kept = message.attachments.slice(0, limits.maxCount).map((attachment) => {
      if (!attachment || typeof attachment !== 'object') return attachment
      if (
        attachment.kind === 'image' &&
        typeof attachment.dataUrl === 'string' &&
        attachment.dataUrl.length > limits.maxImageChars
      ) {
        messageChanged = true
        return { ...attachment, dataUrl: '', omitted: true }
      }
      if (
        attachment.kind !== 'image' &&
        typeof attachment.content === 'string' &&
        attachment.content.length > limits.maxTextChars
      ) {
        messageChanged = true
        return { ...attachment, content: '', omitted: true }
      }
      return attachment
    })
    if (!messageChanged) return message
    sessionChanged = true
    return { ...message, attachments: kept }
  })
  return sessionChanged ? { ...session, messages } : session
}
