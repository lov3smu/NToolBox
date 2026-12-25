// 附件能力与发送前校验：模型未声明 inputTypes 时按纯文本处理
const INPUT_TYPES = ['text', 'image']
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const DATA_URL_PATTERN = /^data:([^;]+);base64,(.*)$/s

export const ATTACHMENT_IMAGE_NOTE = {
  unsupported: '[图片已省略：当前模型不支持图片输入]',
  invalid: '[图片已省略：格式不受支持]',
  tooMany: '[图片已省略：图片数量超过上限]',
  tooLarge: '[图片已省略：图片体积超过上限]'
}

export function normalizeModelInputTypes(inputTypes = undefined) {
  if (!Array.isArray(inputTypes)) return ['text']
  const normalized = [...new Set(inputTypes.filter((type) => INPUT_TYPES.includes(type)))]
  return normalized.length > 0 ? normalized : ['text']
}

const IMAGE_MODEL_PATTERN =
  /(?:^|[-_/])(?:gpt-(?:4o|4\.1|5|6)|o[134](?:-|$)|gemini|claude-(?:3|sonnet|opus|haiku)|qwen.*vl|qwen3.*vision|glm-(?:4v|4\.5v|5)|kimi-(?:vl|k3)|mimo-v2\.6|doubao.*(?:vision|seed)|llava|pixtral|internvl|minicpm-v)|vision/i

export function inferModelInputTypes(modelId = undefined) {
  const id = typeof modelId === 'string' ? modelId.trim() : ''
  if (id && IMAGE_MODEL_PATTERN.test(id)) return ['text', 'image']
  return ['text']
}

export function modelSupportsImage(modelInfo) {
  return normalizeModelInputTypes(modelInfo?.inputTypes).includes('image')
}

function readImagePart(part) {
  const url = part?.image_url?.url
  if (typeof url !== 'string') return { note: ATTACHMENT_IMAGE_NOTE.invalid }
  if (/^https?:\/\//i.test(url)) return { bytes: 0 }
  const match = DATA_URL_PATTERN.exec(url)
  if (!match) return { note: ATTACHMENT_IMAGE_NOTE.invalid }
  if (!IMAGE_MIME_TYPES.has(match[1].toLowerCase())) return { note: ATTACHMENT_IMAGE_NOTE.invalid }
  return { bytes: Math.floor((match[2].length * 3) / 4) }
}

// 渲染层的附件限制可被绕过；发送前按模型能力与配置上限重新校验，图片被剔除时留下说明文本
export function sanitizeAttachmentMessages(messages, limits: any = {}) {
  const supportsImage = limits.supportsImage === true
  const maxImages = Number(limits.maxImages) > 0 ? Number(limits.maxImages) : Infinity
  const maxImageBytes = Number(limits.maxImageBytes) > 0 ? Number(limits.maxImageBytes) : Infinity

  let seenImages = 0
  let removedImages = 0
  const output: any[] = []

  for (const message of Array.isArray(messages) ? messages : []) {
    if (!message || typeof message !== 'object' || !Array.isArray(message.content)) {
      output.push(message)
      continue
    }

    const parts: any[] = []
    for (const part of message.content) {
      if (!part || part.type !== 'image_url') {
        parts.push(part)
        continue
      }

      const image = readImagePart(part)
      let note = ''
      if (!supportsImage) note = ATTACHMENT_IMAGE_NOTE.unsupported
      else if (image.note) note = image.note
      else if (seenImages >= maxImages) note = ATTACHMENT_IMAGE_NOTE.tooMany
      else if (image.bytes > maxImageBytes) note = ATTACHMENT_IMAGE_NOTE.tooLarge

      if (note) {
        removedImages += 1
        parts.push({ type: 'text', text: note })
        continue
      }

      seenImages += 1
      parts.push(part)
    }

    output.push(parts.length === 0 ? { role: message.role, content: '' } : { ...message, content: parts })
  }

  return { messages: output, removedImages }
}
