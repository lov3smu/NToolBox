// DOM / storage helpers shared by the Wechat Formatter page.
// No Vue dependency: everything here is plain browser API usage.

import { getLocale } from '@/i18n'

const ALERT_TITLES_EN = {
  提示: 'Note',
  信息: 'Info',
  技巧: 'Tip',
  重要: 'Important',
  警告: 'Warning',
  注意: 'Caution',
  摘要: 'Abstract',
  总结: 'Summary',
  太长不看: 'TL;DR',
  待办: 'Todo',
  成功: 'Success',
  完成: 'Done',
  问题: 'Question',
  帮助: 'Help',
  常见问题: 'FAQ',
  失败: 'Failure',
  缺失: 'Missing',
  危险: 'Danger',
  错误: 'Error',
  缺陷: 'Bug',
  示例: 'Example',
  引用: 'Quote',
  定理: 'Theorem',
  引理: 'Lemma',
  推论: 'Corollary',
  命题: 'Proposition',
  定义: 'Definition',
  公理: 'Axiom',
  公设: 'Postulate',
  假设: 'Assumption',
  证明: 'Proof',
  备注: 'Remark'
}

export const DRAFT_KEY = 'ntb_wechat_draft'
export const DRAFTS_KEY = 'ntb_wechat_drafts'

// Swap the built-in alert titles / TOC empty state for the active locale
export function withLocalizedArticleHtml(html: string, labels: { tocEmpty?: string }) {
  if (!html || getLocale() !== 'en-US') return html
  const container = document.createElement('div')
  container.innerHTML = html
  const tocEmpty = container.querySelector('[data-wx-toc-empty="1"]')
  if (tocEmpty) tocEmpty.textContent = labels.tocEmpty
  for (const title of container.querySelectorAll('[data-wx-alert-title]')) {
    // Titles keep the leading icon; only the built-in label after it follows the locale
    const match = /^(\S+\s)([\s\S]*)$/.exec(title.textContent || '')
    const label = match ? match[2] : ''
    if (label && Object.hasOwn(ALERT_TITLES_EN, label)) title.textContent = `${match[1]}${ALERT_TITLES_EN[label]}`
  }
  return container.innerHTML
}

export function downloadFile(value: BlobPart, filename: string, type: string) {
  const blob = new Blob([value], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('decode failed'))
    image.src = source
  })
}

export async function compressImage(file: File): Promise<string> {
  const dataUrl = await readAsDataUrl(file)
  if (file.size <= 600 * 1024) return dataUrl

  const image = await loadImage(dataUrl)
  const max = 1600
  const scale = Math.min(1, max / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext('2d')
  if (!context) return dataUrl
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  if (file.type === 'image/png') return canvas.toDataURL('image/png')
  return canvas.toDataURL('image/jpeg', 0.86)
}

export function readLegacyDrafts() {
  try {
    const content = localStorage.getItem(DRAFT_KEY)
    const raw = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]')
    return {
      content,
      drafts: Array.isArray(raw)
        ? raw.filter((draft) => draft && typeof draft.content === 'string' && typeof draft.id === 'string')
        : []
    }
  } catch {
    return { content: null, drafts: [] }
  }
}
